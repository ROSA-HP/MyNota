-- V2 Prompt 15 · Pictures on pages.
--
-- The files live in the private Storage bucket `page-media`; this table is the list of what is
-- there, who added it and how much space it uses. Clients never write the table: they call
-- media_reserve(), upload to the path it returns, and call media_release() if that failed.
--
-- Nothing is deleted at once, so undo works: media_gc_take() first notes that no page uses a
-- picture any more and hands it out for deletion 24 hours later. Whatever removes a row (a deleted
-- map or account too) leaves its path in media_trash until the Edge Function media-gc has removed
-- the file.
--
-- Error codes: MN400 not allowed · MN403 switched off · MN404 not found · MN413 no space left

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

alter table public.app_settings drop constraint app_settings_key_valid;
alter table public.app_settings drop constraint app_settings_value_type;
alter table public.app_settings
  add constraint app_settings_key_valid check (key ~ '^(limits|features|media)\.[a-z_]{2,40}$'),
  add constraint app_settings_value_type check (
    ((key like 'limits.%' or key like 'media.%') and jsonb_typeof(value) = 'number')
    or (key like 'features.%' and jsonb_typeof(value) = 'boolean'));

insert into public.app_settings (key, value) values
  ('features.images', 'true'),
  ('media.user_quota_bytes', '104857600'),
  ('media.map_quota_bytes', '314572800'),
  ('media.max_image_bytes', '2097152')
on conflict (key) do nothing;

create or replace function public.admin_setting_set(p_key text, p_value jsonb, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  why text;
  before jsonb;
begin
  perform public.admin_require();
  why := public.admin_reason(p_reason);
  select s.value into before from public.app_settings s where s.key = p_key;
  if before is null then raise exception 'unknown setting' using errcode = 'MN404'; end if;
  if p_key like 'limits.%' and (jsonb_typeof(p_value) <> 'number'
      or (p_value #>> '{}')::numeric not between 0 and 1000000) then
    raise exception 'limits are numbers between 0 and 1000000' using errcode = 'MN400';
  end if;
  -- The bucket itself refuses anything over 2 MB, so a higher picture limit would do nothing.
  if p_key like 'media.%' and (jsonb_typeof(p_value) <> 'number'
      or (p_value #>> '{}')::numeric not between 0 and
         case when p_key = 'media.max_image_bytes' then 2097152 else 1099511627776 end) then
    raise exception 'storage limits are numbers of bytes in the allowed range' using errcode = 'MN400';
  end if;
  if p_key like 'features.%' and jsonb_typeof(p_value) <> 'boolean' then
    raise exception 'feature switches are true or false' using errcode = 'MN400';
  end if;
  update public.app_settings s set value = p_value, updated_by = (select auth.uid()), updated_at = now()
  where s.key = p_key;
  perform public.admin_log('setting.set', 'setting', p_key, why,
                           jsonb_build_object('before', before, 'after', p_value));
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.page_media (
  id                  uuid primary key default gen_random_uuid(),
  map_id              uuid not null references public.maps (id) on delete cascade,
  -- Where it was added first. The same picture may be on several pages of the map.
  page_id             uuid references public.pages (id) on delete set null,
  path                text not null unique,
  mime                text not null,
  bytes               integer not null,
  width               integer not null,
  height              integer not null,
  sha256              text not null,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  -- Set when no page of the map uses the picture any more; cleared when one does again.
  unused_since        timestamptz,
  deleted_at          timestamptz,

  constraint page_media_once_per_map unique (map_id, sha256),
  constraint page_media_mime check (mime in ('image/webp', 'image/jpeg', 'image/png')),
  constraint page_media_bytes check (bytes between 1 and 2097152),
  constraint page_media_size check (width between 1 and 8000 and height between 1 and 8000),
  constraint page_media_sha256 check (sha256 ~ '^[0-9a-f]{64}$')
);
create index page_media_user_idx on public.page_media (created_by) where deleted_at is null;

alter table public.page_media enable row level security;
revoke all on public.page_media from anon, authenticated;
grant select on public.page_media to authenticated;
create policy "page_media: read as map member" on public.page_media
  for select to authenticated using (public.map_role(map_id) is not null);
-- No other policies: rows change only through the functions below.

-- Files that still have to be removed from Storage.
create table public.media_trash (
  path       text primary key,
  map_id     uuid,
  queued_at  timestamptz not null default now()
);
alter table public.media_trash enable row level security;
revoke all on public.media_trash from anon, authenticated;
-- No policies: only the Edge Function media-gc uses it, through the functions below.

create or replace function public.page_media_to_trash()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into public.media_trash (path, map_id) values (old.path, old.map_id)
    on conflict (path) do nothing;
  elsif new.deleted_at is not null and old.deleted_at is null then
    insert into public.media_trash (path, map_id) values (new.path, new.map_id)
    on conflict (path) do nothing;
  end if;
  return null;
end;
$$;
create trigger page_media_to_trash
  after update of deleted_at or delete on public.page_media
  for each row execute function public.page_media_to_trash();

-- ---------------------------------------------------------------------------
-- The bucket and who may use it
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('page-media', 'page-media', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The caller's role on the map a file belongs to: `{map_id}/{page_id}/{media_id}.webp`.
create or replace function public.media_path_role(p_path text)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if p_path !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f-]{36}/[0-9a-f-]{36,45}\.(webp|jpg|png)$' then
    return null;
  end if;
  return public.map_role(split_part(p_path, '/', 1)::uuid);
end;
$$;

-- True for the file the caller has just reserved; anything else cannot be uploaded, so nobody can
-- fill the bucket past the quotas.
create or replace function public.media_may_upload(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.media_path_role(p_path) in ('owner', 'editor')
     and exists (select 1 from public.page_media m
                 where m.path = p_path and m.deleted_at is null and m.created_by = (select auth.uid()));
$$;

create policy "page-media: read as map member" on storage.objects for select to authenticated
  using (bucket_id = 'page-media' and public.media_path_role(name) is not null);
create policy "page-media: upload reserved files" on storage.objects for insert to authenticated
  with check (bucket_id = 'page-media' and public.media_may_upload(name));
create policy "page-media: delete as editor" on storage.objects for delete to authenticated
  using (bucket_id = 'page-media' and public.media_path_role(name) in ('owner', 'editor'));

-- ---------------------------------------------------------------------------
-- Adding pictures
-- ---------------------------------------------------------------------------

-- Counts the stored size when it is known: a client that announces less gains nothing.
create or replace function public.media_used(p_user uuid, p_map uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest(m.bytes, coalesce((o.metadata ->> 'size')::bigint, 0))), 0)::bigint
  from public.page_media m
  left join storage.objects o on o.bucket_id = 'page-media' and o.name = m.path
  where m.deleted_at is null
    and (p_user is null or m.created_by = p_user)
    and (p_map is null or m.map_id = p_map);
$$;

-- Checks role, switch, size and space, and notes the picture. `reused`: the same picture is already
-- in this map, nothing needs uploading. All in one step, so two uploads cannot pass a limit together.
create or replace function public.media_reserve(
  p_map uuid, p_page uuid, p_bytes integer, p_width integer, p_height integer, p_sha256 text, p_mime text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  found_row public.page_media;
  user_max bigint := public.setting_number('media.user_quota_bytes', 104857600);
  map_max bigint := public.setting_number('media.map_quota_bytes', 314572800);
  one_max bigint := least(public.setting_number('media.max_image_bytes', 2097152), 2097152);
  user_now bigint;
  map_now bigint;
  new_id uuid := gen_random_uuid();
  stored boolean;
  ext text;
begin
  if uid is null or coalesce(public.map_role(p_map), '') not in ('owner', 'editor') then
    raise exception 'only editors add pictures' using errcode = '42501';
  end if;
  if not public.setting_on('features.images') then
    raise exception 'pictures are switched off' using errcode = 'MN403';
  end if;
  ext := case p_mime when 'image/webp' then 'webp' when 'image/jpeg' then 'jpg' when 'image/png' then 'png' end;
  if ext is null or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_bytes is null or p_bytes not between 1 and one_max
     or p_width is null or p_width not between 1 and 8000
     or p_height is null or p_height not between 1 and 8000 then
    raise exception 'picture not allowed' using errcode = 'MN400';
  end if;
  if not exists (select 1 from public.pages p where p.id = p_page and p.map_id = p_map) then
    raise exception 'page not found' using errcode = 'MN404';
  end if;

  -- One at a time per person and per map, always in this order.
  perform pg_advisory_xact_lock(hashtextextended('media:user:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('media:map:' || p_map::text, 0));

  select * into found_row from public.page_media m where m.map_id = p_map and m.sha256 = p_sha256;
  if found_row.id is not null and found_row.deleted_at is null then
    stored := exists (select 1 from storage.objects o
                      where o.bucket_id = 'page-media' and o.name = found_row.path);
    -- Someone reserved it but the upload never finished: whoever asks now may upload it.
    update public.page_media m
       set unused_since = null, created_by = case when stored then m.created_by else uid end
     where m.id = found_row.id;
    return jsonb_build_object('id', found_row.id, 'path', found_row.path, 'reused', stored);
  end if;

  user_now := public.media_used(uid, null);
  map_now := public.media_used(null, p_map);
  if user_now + p_bytes > user_max then
    raise exception 'your picture storage is full' using errcode = 'MN413',
      detail = jsonb_build_object('scope', 'user', 'used', user_now, 'quota', user_max)::text;
  end if;
  if map_now + p_bytes > map_max then
    raise exception 'the picture storage of this map is full' using errcode = 'MN413',
      detail = jsonb_build_object('scope', 'map', 'used', map_now, 'quota', map_max)::text;
  end if;

  if found_row.id is not null then
    -- The same picture was cleaned up before. It keeps its id (old text may still point at it) but
    -- gets a new file name, because the old one may be deleted at any moment.
    update public.page_media m
       set path = format('%s/%s/%s-%s.%s', p_map, p_page, m.id, left(replace(new_id::text, '-', ''), 8), ext),
           mime = p_mime, bytes = p_bytes, width = p_width, height = p_height, page_id = p_page,
           created_by = uid, created_at = now(), unused_since = null, deleted_at = null
     where m.id = found_row.id
    returning * into found_row;
  else
    insert into public.page_media (id, map_id, page_id, path, mime, bytes, width, height, sha256, created_by)
    values (new_id, p_map, p_page, format('%s/%s/%s.%s', p_map, p_page, new_id, ext),
            p_mime, p_bytes, p_width, p_height, p_sha256, uid)
    returning * into found_row;
  end if;
  return jsonb_build_object('id', found_row.id, 'path', found_row.path, 'reused', false);
end;
$$;

-- The upload failed: give the space back. Does nothing once the file is there.
create or replace function public.media_release(p_id uuid)
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.page_media m
  where m.id = p_id and m.created_by = (select auth.uid())
    and not exists (select 1 from storage.objects o where o.bucket_id = 'page-media' and o.name = m.path);
$$;

-- "Manage images": what this map holds, where it is used, and the space left.
create or replace function public.media_overview(p_map uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if public.map_role(p_map) is null then
    raise exception 'map not found' using errcode = 'MN404';
  end if;
  return jsonb_build_object(
    'user_used', public.media_used((select auth.uid()), null),
    'user_quota', public.setting_number('media.user_quota_bytes', 104857600),
    'map_used', public.media_used(null, p_map),
    'map_quota', public.setting_number('media.map_quota_bytes', 314572800),
    'images', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'bytes', m.bytes, 'width', m.width, 'height', m.height, 'mime', m.mime,
        'created_at', m.created_at,
        'pages', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'trashed', p.deleted_at is not null))
          from public.pages p
          where p.map_id = p_map and public.page_uses_media(p.content_json, p.board_json, m.id)), '[]'::jsonb))
        order by m.bytes desc)
      from public.page_media m where m.map_id = p_map and m.deleted_at is null), '[]'::jsonb));
end;
$$;

create or replace function public.page_uses_media(p_content jsonb, p_board jsonb, p_id uuid)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(strpos(p_content::text, p_id::text), 0) > 0 or coalesce(strpos(p_board::text, p_id::text), 0) > 0;
$$;

create or replace function public.media_delete(p_id uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare gone text;
begin
  update public.page_media m set deleted_at = now()
   where m.id = p_id and m.deleted_at is null and public.map_role(m.map_id) in ('owner', 'editor')
  returning m.path into gone;
  if gone is null then raise exception 'picture not found' using errcode = 'MN404'; end if;
  return gone;
end;
$$;

-- ---------------------------------------------------------------------------
-- Showing pictures (Edge Function media-sign)
-- ---------------------------------------------------------------------------

-- The paths of those pictures the caller may see: as a member of the map, or with its share link
-- (checked like link_open). Pictures of other maps are left out.
create or replace function public.media_paths(p_ids uuid[], p_token text default null)
returns table (id uuid, path text) language plpgsql stable security definer set search_path = '' as $$
declare
  linked uuid;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 50 then
    raise exception 'between 1 and 50 pictures' using errcode = 'MN400';
  end if;
  if p_token is not null then linked := (public.share_link_map(p_token)).id; end if;
  return query
    select m.id, m.path from public.page_media m
    where m.id = any (p_ids) and m.deleted_at is null
      and (m.map_id = linked or (linked is null and public.map_role(m.map_id) is not null));
end;
$$;

-- ---------------------------------------------------------------------------
-- Cleaning up (Edge Function media-gc, service role only)
-- ---------------------------------------------------------------------------

-- Returns files to remove. `p_map` null: everywhere.
create or replace function public.media_gc_take(p_map uuid default null, p_limit integer default 200)
returns table (path text) language plpgsql volatile security definer set search_path = '' as $$
begin
  with state as (
    select m.id, m.unused_since,
           exists (select 1 from public.pages p where p.map_id = m.map_id
                     and public.page_uses_media(p.content_json, p.board_json, m.id)) as used
    from public.page_media m
    where m.deleted_at is null and m.created_at < now() - interval '24 hours'
      and (p_map is null or m.map_id = p_map)
  )
  update public.page_media m
     set unused_since = case when s.used then null else coalesce(s.unused_since, now()) end,
         deleted_at = case when not s.used and s.unused_since < now() - interval '24 hours' then now() end
    from state s
   where s.id = m.id and (s.used = (s.unused_since is not null) or not s.used);

  return query
    select t.path from public.media_trash t
    where (p_map is null or t.map_id = p_map)
      -- A picture added again has a new path, but never remove a file that is in use.
      and not exists (select 1 from public.page_media m where m.path = t.path and m.deleted_at is null)
    order by t.queued_at limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end;
$$;

create or replace function public.media_gc_done(p_paths text[])
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.media_trash t where t.path = any (p_paths);
$$;

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------

create or replace function public.admin_media_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_require();
  return jsonb_build_object(
    'images', (select count(*) from public.page_media m where m.deleted_at is null),
    'bytes', public.media_used(null, null),
    'waiting', (select count(*) from public.media_trash));
end;
$$;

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
      from public.pages p where p.map_id = p_map), '[]'::jsonb),
    'images', jsonb_build_object(
      'count', (select count(*) from public.page_media x where x.map_id = p_map and x.deleted_at is null),
      'bytes', public.media_used(null, p_map))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on function
  public.page_media_to_trash(), public.media_path_role(text), public.media_may_upload(text),
  public.media_used(uuid, uuid), public.page_uses_media(jsonb, jsonb, uuid),
  public.media_reserve(uuid, uuid, integer, integer, integer, text, text), public.media_release(uuid),
  public.media_overview(uuid), public.media_delete(uuid), public.media_paths(uuid[], text),
  public.media_gc_take(uuid, integer), public.media_gc_done(text[]), public.admin_media_overview()
  from public, anon, authenticated;

grant execute on function
  public.media_path_role(text), public.media_may_upload(text),
  public.media_reserve(uuid, uuid, integer, integer, integer, text, text), public.media_release(uuid),
  public.media_overview(uuid), public.media_delete(uuid), public.media_paths(uuid[], text),
  public.admin_media_overview()
  to authenticated;
grant execute on function
  public.media_paths(uuid[], text), public.media_gc_take(uuid, integer), public.media_gc_done(text[])
  to service_role;
