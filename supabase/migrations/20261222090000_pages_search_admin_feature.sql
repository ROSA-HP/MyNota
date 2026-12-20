-- Prompt 10: Global search for pages, admin pages feature switch, and admin content inspection.

-- ---------------------------------------------------------------------------
-- 1. Admin feature switch: features.pages
-- ---------------------------------------------------------------------------

insert into public.app_settings (key, value)
values ('features.pages', 'true'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Extend search_all() to include non-folder Pages results (page_id added)
-- ---------------------------------------------------------------------------

drop function if exists public.search_all(text, integer);

create or replace function public.search_all(q text, max_results integer default 60)
returns table (
  kind       text,
  map_id     uuid,
  map_title  text,
  map_type   text,
  node_id    uuid,
  card_id    uuid,
  page_id    uuid,
  title      text,
  snippet    text,
  rank       real
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  nq   text := public.search_normalize(left(coalesce(q, ''), 200));
  pats text[];
  tq   tsquery;
  lim  integer := least(greatest(coalesce(max_results, 60), 1), 100);
begin
  if char_length(nq) < 2 then
    return;
  end if;
  -- Every word must appear (any order); LIKE wildcards in the query are taken literally.
  select array_agg('%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%')
    into pats
  from regexp_split_to_table(nq, ' ') w
  where w <> '';
  tq := websearch_to_tsquery('pg_catalog.english'::regconfig, q)
     || websearch_to_tsquery('pg_catalog.german'::regconfig, q);

  return query
  select * from (
    select 'map'::text, m.id, m.title, m.type, null::uuid, null::uuid, null::uuid, m.title, ''::text,
           (case when m.search_text like nq || '%' then 4 else 3 end)::real
    from public.maps m
    where m.search_text like all (pats)

    union all
    select 'node', m.id, m.title, m.type, x.id, null::uuid, null::uuid, x.title,
           left(x.summary, 200),
           ((case
              when public.search_normalize(x.title) like nq || '%' then 3
              when public.search_normalize(x.title) like all (pats) then 2
              else 1 end)
            + ts_rank(x.search_fts, tq))::real
    from public.nodes x
    join public.maps m on m.id = x.map_id
    where x.parent_id is not null and (x.search_text like all (pats) or x.search_fts @@ tq)

    union all
    select 'card', m.id, m.title, m.type, c.node_id, c.id, null::uuid, c.front, left(c.back, 200),
           (0.9 + ts_rank(c.search_fts, tq))::real
    from public.cards c
    join public.maps m on m.id = c.map_id
    where not c.suspended and (c.search_text like all (pats) or c.search_fts @@ tq)

    union all
    select 'source', m.id, m.title, m.type, s.chapter_node_id, null::uuid, null::uuid,
           coalesce(p ->> 'n', ''), left(p ->> 'text', 240), 0.5::real
    from public.sources s
    join public.maps m on m.id = s.map_id
    cross join lateral (
      select e as p
      from jsonb_array_elements(s.paragraphs) e
      where public.search_normalize(e ->> 'text') like all (pats)
      limit 1
    ) first_paragraph
    where s.search_text like all (pats)

    union all
    select 'page', m.id, m.title, m.type, null::uuid, null::uuid, pg.id,
           pg.title,
           left(
             coalesce(
               (select o ->> 'text' || ' — '
                from jsonb_array_elements(pg.outline) o
                where public.search_normalize(o ->> 'text') like all (pats)
                limit 1),
               ''
             ) || pg.body_text,
             240
           ),
           ((case
              when public.search_normalize(pg.title) like nq || '%' then 3
              when public.search_normalize(pg.title) like all (pats) then 2
              else 1 end)
            + ts_rank(pg.search_fts, tq))::real
    from public.pages pg
    join public.maps m on m.id = pg.map_id
    where pg.kind <> 'folder' and (pg.search_text like all (pats) or pg.search_fts @@ tq)
  ) r (kind, map_id, map_title, map_type, node_id, card_id, page_id, title, snippet, rank)
  order by r.rank desc, r.map_title, r.title
  limit lim;
end;
$$;

revoke all on function public.search_all(text, integer) from public, anon;
grant execute on function public.search_all(text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Extend admin_map_content() to include pages metadata/summary for moderation
-- ---------------------------------------------------------------------------

create or replace function public.admin_map_content(p_map uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  why text;
  m public.maps;
begin
  perform public.admin_require();
  why := public.admin_reason(p_reason);
  select * into m from public.maps x where x.id = p_map;
  if m.id is null then raise exception 'map not found' using errcode = 'MN404'; end if;
  perform public.admin_log('map.view_content', 'map', p_map::text, why);
  return jsonb_build_object(
    'map', jsonb_build_object('id', m.id, 'title', m.title, 'type', m.type, 'owner_id', m.owner_id,
                              'link_access', m.link_access, 'updated_at', m.updated_at),
    'nodes', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'parent_id', n.parent_id, 'level', n.level,
        'sort_order', n.sort_order, 'title', n.title, 'summary', n.summary, 'type', n.type,
        'details', n.details) order by n.sort_order)
      from public.nodes n where n.map_id = p_map), '[]'::jsonb),
    'relations', coalesce((
      select jsonb_agg(jsonb_build_object('from_node', r.from_node, 'to_node', r.to_node,
        'type', r.type, 'label', r.label, 'status', r.status))
      from public.relations r where r.map_id = p_map and r.status = 'accepted'), '[]'::jsonb),
    'pages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'parent_id', p.parent_id, 'kind', p.kind, 'sort_order', p.sort_order,
        'title', p.title, 'word_count', p.word_count, 'body_text', left(p.body_text, 1000))
        order by p.sort_order, p.created_at)
      from public.pages p where p.map_id = p_map), '[]'::jsonb)
  );
end;
$$;
