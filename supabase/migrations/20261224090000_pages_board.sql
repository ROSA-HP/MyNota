-- V2 Prompt 14: Board pages. `board_json` is the readable copy of a board (item list, the text of
-- each card, annotations) next to `content_json`, which keeps the main text. Additive: existing
-- pages keep null.

alter table public.pages
  add column if not exists board_json jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pages_board_json_check') then
    alter table public.pages add constraint pages_board_json_check check (
      board_json is null
      or (jsonb_typeof(board_json) = 'object' and pg_column_size(board_json) <= 3145728)
    );
  end if;
end;
$$;

-- The functions below are the current versions with two changes: they carry board_json, and they
-- leave out pages in the trash (20261223090000 added the trash but share links, copies and search
-- still returned those pages).

create or replace function public.link_open(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m public.maps := public.share_link_map(p_token);
begin
  return jsonb_build_object(
    'map', jsonb_build_object(
      'id', m.id, 'title', m.title, 'type', m.type, 'cover_color', m.cover_color,
      'languages', m.languages, 'updated_at', m.updated_at, 'created_at', m.created_at),
    'access', m.link_access,
    'owner', (select jsonb_build_object('username', p.username, 'name', p.name)
                from public.profiles p where p.id = m.owner_id),
    'role', case when auth.uid() is null then null else public.map_role(m.id) end,
    'nodes', coalesce((select jsonb_agg(to_jsonb(n) - 'search_text' - 'search_fts' order by n.sort_order)
                         from public.nodes n where n.map_id = m.id), '[]'::jsonb),
    'relations', coalesce((select jsonb_agg(to_jsonb(r))
                             from public.relations r where r.map_id = m.id and r.status = 'accepted'), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(to_jsonb(s) - 'search_text')
                           from public.sources s where s.map_id = m.id), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(to_jsonb(p) - 'search_text' - 'search_fts' order by p.sort_order, p.created_at)
                         from public.pages p where p.map_id = m.id and p.deleted_at is null), '[]'::jsonb));
end;
$$;

create or replace function public.copy_map(p_map uuid default null, p_token text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.share_actor();
  src public.maps;
  copy_id uuid := gen_random_uuid();
  copied integer;
begin
  if p_token is not null then
    src := public.share_link_map(p_token);
  else
    select * into src from public.maps where id = p_map;
    if not found or public.map_role(p_map) is null then
      perform public.share_fail('MN404', 'map not found');
    end if;
  end if;
  perform public.share_limit('map_copied', 20, interval '1 hour');

  insert into public.maps (id, owner_id, type, title, cover_color, languages)
  values (copy_id, uid, src.type, left(src.title, 200), src.cover_color, src.languages);

  with ids as materialized (
    select n.id as old_id, gen_random_uuid() as new_id from public.nodes n where n.map_id = src.id
  ),
  page_ids as materialized (
    select p.id as old_id, gen_random_uuid() as new_id from public.pages p
     where p.map_id = src.id and p.deleted_at is null
  ),
  n_ins as (
    insert into public.nodes (
      id, map_id, parent_id, sort_order, level, title, summary, type, icon, color, importance,
      details, lang, dir, branch_view, position, size, collapsed, source, ai_added,
      ai_added_reason, origin, created_by)
    select i.new_id, copy_id, p.new_id, n.sort_order, n.level, n.title, n.summary, n.type, n.icon,
           n.color, n.importance, n.details, n.lang, n.dir, n.branch_view, n.position, n.size,
           n.collapsed, n.source, n.ai_added, n.ai_added_reason, n.origin, uid
      from public.nodes n
      join ids i on i.old_id = n.id
      left join ids p on p.old_id = n.parent_id
    returning 1
  ),
  r_ins as (
    insert into public.relations (map_id, from_node, to_node, type, label, direction, status,
                                  confidence, origin, created_by)
    select copy_id, f.new_id, t.new_id, r.type, r.label, r.direction, r.status, r.confidence, r.origin, uid
      from public.relations r
      join ids f on f.old_id = r.from_node
      join ids t on t.old_id = r.to_node
     where r.map_id = src.id and r.status = 'accepted'
    returning 1
  ),
  s_ins as (
    insert into public.sources (map_id, chapter_node_id, kind, pages, paragraphs,
                                file_name, file_size, file_hash, created_by)
    select copy_id, c.new_id, s.kind, s.pages, s.paragraphs, s.file_name, s.file_size, s.file_hash, uid
      from public.sources s
      left join ids c on c.old_id = s.chapter_node_id
     where s.map_id = src.id
    returning 1
  ),
  p_ins as (
    insert into public.pages (
      id, map_id, parent_id, sort_order, kind, title, icon, settings,
      outline, body_text, content_json, board_json, word_count, created_by, updated_by)
    select pi.new_id, copy_id, pp.new_id, p.sort_order, p.kind, p.title, p.icon, p.settings,
           p.outline, p.body_text, p.content_json, p.board_json, p.word_count, uid, uid
      from public.pages p
      join page_ids pi on pi.old_id = p.id
      left join page_ids pp on pp.old_id = p.parent_id
    returning 1
  )
  select (select count(*) from n_ins)
       + (select count(*) from r_ins)
       + (select count(*) from s_ins)
       + (select count(*) from p_ins)
    into copied;

  perform public.share_log(src.id, 'map_copied');
  return copy_id;
end;
$$;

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
    where pg.kind <> 'folder' and pg.deleted_at is null and (pg.search_text like all (pats) or pg.search_fts @@ tq)
  ) r (kind, map_id, map_title, map_type, node_id, card_id, page_id, title, snippet, rank)
  order by r.rank desc, r.map_title, r.title
  limit lim;
end;
$$;
