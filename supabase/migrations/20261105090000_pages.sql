-- Pages foundation: tree of writing pages inside every map.
-- Readable by everyone on the map; writable by owner and editors (map_role()).
-- Live co-editing stores one Y.Doc per page in existing map_docs / map_doc_updates using
-- page.id as doc_key; this table stores hierarchy, metadata, and the Postgres readable snapshot.

-- ---------------------------------------------------------------------------
-- pages table
-- ---------------------------------------------------------------------------

create table public.pages (
  id            uuid primary key default gen_random_uuid(),
  map_id        uuid not null references public.maps (id) on delete cascade,
  parent_id     uuid references public.pages (id) on delete cascade,
  sort_order    integer not null default 0,
  kind          text not null default 'page',
  title         text not null default '',
  icon          text,
  settings      jsonb not null default '{}'::jsonb,
  outline       jsonb not null default '[]'::jsonb,
  body_text     text not null default '',
  content_json  jsonb,
  word_count    integer not null default 0,
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  search_text   text generated always as
    (public.search_normalize(title || ' ' || body_text)) stored,
  search_fts    tsvector generated always as
    (public.search_fts(title || ' ' || body_text)) stored,

  constraint pages_kind_valid check (kind in ('page', 'folder', 'sketch')),
  constraint pages_title_length check (char_length(title) <= 200),
  constraint pages_icon_length check (icon is null or char_length(icon) <= 40),
  constraint pages_settings_shape check (
    jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 4096
  ),
  constraint pages_outline_shape check (
    jsonb_typeof(outline) = 'array' and pg_column_size(outline) <= 65536
  ),
  constraint pages_body_length check (char_length(body_text) <= 300000),
  constraint pages_content_size check (
    content_json is null
    or (jsonb_typeof(content_json) = 'object' and pg_column_size(content_json) <= 3145728)
  ),
  constraint pages_word_count_nonneg check (word_count >= 0),
  constraint pages_not_own_parent check (parent_id is null or parent_id <> id)
);

create index pages_map_idx on public.pages (map_id, parent_id, sort_order);
create index pages_search_trgm on public.pages using gin (search_text extensions.gin_trgm_ops);
create index pages_search_fts on public.pages using gin (search_fts);

create or replace function public.pages_set_updated_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.updated_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger pages_set_updated_by
  before insert or update on public.pages
  for each row execute function public.pages_set_updated_by();

create trigger pages_set_updated_at
  before update on public.pages
  for each row execute function public.set_updated_at();

create trigger pages_touch_map
  after insert or update or delete on public.pages
  for each row execute function public.touch_map();

-- ---------------------------------------------------------------------------
-- Tree integrity guard (AFTER statement constraint trigger)
-- ---------------------------------------------------------------------------

create or replace function public.pages_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_map   uuid;
  parent_kind  text;
  cursor_id    uuid;
  above_depth  int := 1;
  below_depth  int := 1;
begin
  if tg_op = 'UPDATE' and new.map_id is distinct from old.map_id then
    raise exception 'map_id cannot be changed' using errcode = '42501';
  end if;

  if new.parent_id is not null then
    select p.map_id, p.kind into parent_map, parent_kind
    from public.pages p
    where p.id = new.parent_id;

    if parent_map is null or parent_map <> new.map_id then
      raise exception 'parent belongs to another map' using errcode = '23503';
    end if;

    if parent_kind <> 'folder' then
      raise exception 'parent must be a folder' using errcode = '23514';
    end if;

    cursor_id := new.parent_id;
    while cursor_id is not null loop
      if cursor_id = new.id then
        raise exception 'a page cannot be moved under itself' using errcode = '23514';
      end if;
      above_depth := above_depth + 1;
      if above_depth > 6 then
        raise exception 'page tree is too deep' using errcode = '23514';
      end if;
      select p.parent_id into cursor_id from public.pages p where p.id = cursor_id;
    end loop;
  end if;

  -- When moving an existing folder, also ensure its deepest descendant stays within depth 6.
  if tg_op = 'UPDATE' and new.parent_id is distinct from old.parent_id then
    with recursive subtree as (
      select p.id, 1 as lvl
      from public.pages p
      where p.id = new.id
      union all
      select c.id, s.lvl + 1
      from public.pages c
      join subtree s on c.parent_id = s.id
      where s.lvl < 7
    )
    select coalesce(max(lvl), 1) into below_depth from subtree;

    if above_depth + below_depth - 1 > 6 then
      raise exception 'page tree is too deep' using errcode = '23514';
    end if;
  end if;

  return null;
end;
$$;

create constraint trigger pages_guard after insert or update on public.pages
  for each row execute function public.pages_guard();

revoke execute on function public.pages_set_updated_by() from public, anon, authenticated;
revoke execute on function public.pages_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Privileges and Row Level Security
-- ---------------------------------------------------------------------------

alter table public.pages enable row level security;

revoke all on public.pages from anon, authenticated;
grant select, insert, update, delete on public.pages to authenticated;

create policy "pages: everyone on the map reads" on public.pages for select to authenticated
  using (public.map_role(map_id) is not null);
create policy "pages: owner and editors add" on public.pages for insert to authenticated
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "pages: owner and editors change" on public.pages for update to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'))
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "pages: owner and editors delete" on public.pages for delete to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'));

-- ---------------------------------------------------------------------------
-- Realtime channel topic: allow map:<id>:pages (members receive, editors send)
-- ---------------------------------------------------------------------------

create or replace function public.live_topic_map(topic text)
returns uuid language sql immutable set search_path = '' as $$
  select case
    when topic ~ '^map:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(:people|:pages)?$'
      then substr(topic, 5, 36)::uuid
  end;
$$;

-- ---------------------------------------------------------------------------
-- Sharing RPC updates: include pages in link_open and copy_map
-- ---------------------------------------------------------------------------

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
                         from public.pages p where p.map_id = m.id), '[]'::jsonb));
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
    select p.id as old_id, gen_random_uuid() as new_id from public.pages p where p.map_id = src.id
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
      outline, body_text, content_json, word_count, created_by, updated_by)
    select pi.new_id, copy_id, pp.new_id, p.sort_order, p.kind, p.title, p.icon, p.settings,
           p.outline, p.body_text, p.content_json, p.word_count, uid, uid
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
