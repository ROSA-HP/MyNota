-- MyNota: ALL migrations (1-14) in order, for a NEW, EMPTY Supabase project only.
-- Run it once: Supabase > SQL Editor > New query > paste everything > Run.
-- If check_migrations.sql shows any step as "applied", do NOT use this file; apply the missing files one by one instead.
-- Generated from supabase/migrations on this computer; not committed (the migration files are the source).

-- =====================================================================
-- Step 1 of 14: 20261030120000_profiles.sql
-- =====================================================================
-- MyNota · Phase 1 · profiles
-- One row per auth user, created automatically on sign-up.
-- Users may edit only their own name, avatar, username, language and theme.
-- role / status / two_factor_enabled are changed only server-side (service role / admin functions).

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  username           text not null,
  name               text not null default '',
  avatar_url         text,
  role               text not null default 'student',
  status             text not null default 'active',
  two_factor_enabled boolean not null default false,
  ui_language        text not null default 'en',
  theme              text not null default 'system',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint profiles_username_format
    check (username ~ '^[a-z][a-z0-9_]{2,23}$'),
  constraint profiles_name_length check (char_length(name) <= 80),
  constraint profiles_avatar_url_https
    check (avatar_url is null or (avatar_url ~ '^https://' and char_length(avatar_url) <= 2048)),
  constraint profiles_role_valid check (role in ('student', 'admin')),
  constraint profiles_status_valid check (status in ('active', 'suspended')),
  constraint profiles_ui_language_valid check (ui_language in ('en', 'ar', 'de')),
  constraint profiles_theme_valid check (theme in ('light', 'dark', 'system'))
);

-- Usernames are stored lowercase (enforced by the format check), so a plain unique index is case-insensitive.
create unique index profiles_username_key on public.profiles (username);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Role helpers (security definer so policies never recurse into profiles RLS)
-- ---------------------------------------------------------------------------

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'active'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin' and p.status = 'active'
  );
$$;

-- ---------------------------------------------------------------------------
-- Username availability (used by sign-up and settings before submitting)
-- ---------------------------------------------------------------------------

create or replace function public.username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select candidate ~ '^[a-z][a-z0-9_]{2,23}$'
     and not exists (select 1 from public.profiles p where p.username = candidate);
$$;

-- ---------------------------------------------------------------------------
-- Create a profile for every new auth user
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta        jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  wanted      text  := lower(coalesce(meta ->> 'username', ''));
  base        text;
  final_name  text;
  final_user  text;
  final_lang  text;
  final_theme text;
  avatar      text;
  attempt     int := 0;
begin
  final_name := left(trim(coalesce(meta ->> 'name', meta ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1))), 80);

  final_lang := coalesce(meta ->> 'ui_language', 'en');
  if final_lang not in ('en', 'ar', 'de') then final_lang := 'en'; end if;

  final_theme := coalesce(meta ->> 'theme', 'system');
  if final_theme not in ('light', 'dark', 'system') then final_theme := 'system'; end if;

  avatar := coalesce(meta ->> 'avatar_url', meta ->> 'picture');
  if avatar is not null and (avatar !~ '^https://' or char_length(avatar) > 2048) then avatar := null; end if;

  if public.username_available(wanted) then
    final_user := wanted;
  elsif wanted <> '' and meta ? 'username' then
    -- An explicitly chosen username that is invalid or taken (lost a race): fail the sign-up
    -- so the user can pick another, instead of silently giving them a different name.
    raise exception 'username_unavailable' using errcode = '23505';
  else
    -- OAuth sign-ups have no username: derive one from the email and add a suffix if needed.
    base := regexp_replace(lower(split_part(coalesce(new.email, ''), '@', 1)), '[^a-z0-9_]', '', 'g');
    if base !~ '^[a-z]' then base := 'user' || base; end if;
    base := left(base, 18);
    if char_length(base) < 3 then base := rpad(base, 3, '0'); end if;
    final_user := base;
    while not public.username_available(final_user) loop
      attempt := attempt + 1;
      final_user := base || '_' || substr(md5(random()::text || clock_timestamp()::text), 1, 4 + least(attempt / 5, 1));
      if attempt > 50 then raise exception 'could not generate username'; end if;
    end loop;
  end if;

  insert into public.profiles (id, username, name, avatar_url, ui_language, theme)
  values (new.id, final_user, final_name, avatar, final_lang, final_theme);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Privileges and Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
-- Column-level grant: role, status and two_factor_enabled can never be written by users.
grant update (username, name, avatar_url, ui_language, theme) on public.profiles to authenticated;

create policy "profiles: read own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles: admins read all"
  on public.profiles for select to authenticated
  using ((select public.is_admin()));

create policy "profiles: update own while active"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select public.is_active_user()))
  with check (id = (select auth.uid()));

-- Functions: lock down then grant only what the client needs.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_active_user() from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.username_available(text) from public;
grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.username_available(text) to anon, authenticated;


-- =====================================================================
-- Step 2 of 14: 20261030120100_subjects.sql
-- =====================================================================
-- MyNota · Phase 1 · subjects
-- Private folders that group a user's maps. Only the owner can see or change them.
-- Note: the brief's "order" column is named sort_order ("order" is a reserved word in SQL).

create table public.subjects (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name        text not null,
  color       text not null default 'yellow',
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint subjects_name_length check (char_length(trim(name)) between 1 and 80),
  constraint subjects_color_valid
    check (color in ('yellow', 'coral', 'sky', 'mint', 'lavender', 'pink', 'orange', 'lime'))
);

create index subjects_owner_idx on public.subjects (owner_id, sort_order);

create trigger subjects_set_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

-- owner_id can never be reassigned.
create or replace function public.subjects_guard_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'owner_id cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger subjects_guard_owner
  before update on public.subjects
  for each row execute function public.subjects_guard_owner();

alter table public.subjects enable row level security;

revoke all on public.subjects from anon, authenticated;
grant select, insert, update, delete on public.subjects to authenticated;

create policy "subjects: owner reads"
  on public.subjects for select to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_active_user()));

create policy "subjects: owner inserts"
  on public.subjects for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select public.is_active_user()));

create policy "subjects: owner updates"
  on public.subjects for update to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_active_user()))
  with check (owner_id = (select auth.uid()));

create policy "subjects: owner deletes"
  on public.subjects for delete to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_active_user()));

revoke execute on function public.subjects_guard_owner() from public, anon, authenticated;


-- =====================================================================
-- Step 3 of 14: 20261030120200_maps.sql
-- =====================================================================
-- MyNota · Phase 1 · maps and map_members
-- Access model: owner (maps.owner_id), editor / viewer (map_members).
-- Share-link fields (link_token, link_access, link_expires_at) are written only by
-- server-side functions (Phase 5). link_token is readable by nobody through the API;
-- the owner will fetch it through a dedicated function.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.maps (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_id       uuid references public.subjects (id) on delete set null,
  type             text not null,
  title            text not null,
  cover_color      text not null default 'yellow',
  languages        text[] not null default '{}',
  link_token       text,
  link_access      text not null default 'off',
  link_expires_at  timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint maps_type_valid check (type in ('book', 'notes', 'blank')),
  constraint maps_title_length check (char_length(trim(title)) between 1 and 200),
  constraint maps_cover_color_valid
    check (cover_color in ('yellow', 'coral', 'sky', 'mint', 'lavender', 'pink', 'orange', 'lime')),
  constraint maps_languages_count check (cardinality(languages) <= 10),
  constraint maps_link_access_valid check (link_access in ('off', 'view', 'edit')),
  -- >= 32 random bytes, base64url without padding = 43+ chars.
  constraint maps_link_token_format check (link_token is null or link_token ~ '^[A-Za-z0-9_-]{43,}$'),
  constraint maps_link_needs_token check (link_access = 'off' or link_token is not null)
);

create index maps_owner_idx on public.maps (owner_id, updated_at desc);
create index maps_subject_idx on public.maps (subject_id);
create unique index maps_link_token_key on public.maps (link_token) where link_token is not null;

create table public.map_members (
  map_id      uuid not null references public.maps (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        text not null,
  invited_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  added_at    timestamptz not null default now(),

  primary key (map_id, user_id),
  constraint map_members_role_valid check (role in ('editor', 'viewer'))
);

create index map_members_user_idx on public.map_members (user_id);

create trigger maps_set_updated_at
  before update on public.maps
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------

-- 'owner' | 'editor' | 'viewer' | null for the current user. Suspended users get null.
create or replace function public.map_role(target_map uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not public.is_active_user() then null
    when exists (select 1 from public.maps m where m.id = target_map and m.owner_id = (select auth.uid()))
      then 'owner'
    else (
      select mm.role from public.map_members mm
      where mm.map_id = target_map and mm.user_id = (select auth.uid())
    )
  end;
$$;

-- True when the current user and `other` are both on at least one map (owner or member).
create or replace function public.shares_map_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select m.id from public.maps m where m.owner_id = (select auth.uid())
    union
    select mm.map_id from public.map_members mm where mm.user_id = (select auth.uid())
  )
  select exists (
    select 1 from mine
    where exists (select 1 from public.maps m where m.id = mine.id and m.owner_id = other)
       or exists (select 1 from public.map_members mm where mm.map_id = mine.id and mm.user_id = other)
  );
$$;

-- ---------------------------------------------------------------------------
-- Integrity guards
-- ---------------------------------------------------------------------------

create or replace function public.maps_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id then
      raise exception 'owner_id cannot be changed' using errcode = '42501';
    end if;
    -- Only the owner may file the map into one of their subjects.
    if new.subject_id is distinct from old.subject_id and old.owner_id <> (select auth.uid()) then
      raise exception 'only the owner can change the subject' using errcode = '42501';
    end if;
  end if;

  if new.subject_id is not null and not exists (
    select 1 from public.subjects s where s.id = new.subject_id and s.owner_id = new.owner_id
  ) then
    raise exception 'subject does not belong to the map owner' using errcode = '23503';
  end if;

  return new;
end;
$$;

create trigger maps_guard
  before insert or update on public.maps
  for each row execute function public.maps_guard();

create or replace function public.map_members_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.map_id <> old.map_id or new.user_id <> old.user_id) then
    raise exception 'membership keys cannot be changed' using errcode = '42501';
  end if;
  if exists (select 1 from public.maps m where m.id = new.map_id and m.owner_id = new.user_id) then
    raise exception 'the owner cannot also be a member' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger map_members_guard
  before insert or update on public.map_members
  for each row execute function public.map_members_guard();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

alter table public.maps enable row level security;
alter table public.map_members enable row level security;

revoke all on public.maps from anon, authenticated;
revoke all on public.map_members from anon, authenticated;

-- Every column except link_token is readable (clients must list columns explicitly).
grant select (id, owner_id, subject_id, type, title, cover_color, languages,
              link_access, link_expires_at, created_at, updated_at)
  on public.maps to authenticated;
grant insert (id, owner_id, subject_id, type, title, cover_color, languages)
  on public.maps to authenticated;
grant update (subject_id, type, title, cover_color, languages)
  on public.maps to authenticated;
grant delete on public.maps to authenticated;

grant select on public.map_members to authenticated;
grant insert (map_id, user_id, role, invited_by) on public.map_members to authenticated;
grant update (role) on public.map_members to authenticated;
grant delete on public.map_members to authenticated;

-- ---------------------------------------------------------------------------
-- Policies: maps
-- ---------------------------------------------------------------------------

-- The direct owner_id check lets "insert ... returning" work: map_role() is STABLE and
-- cannot see a row inserted by the same statement.
create policy "maps: members read"
  on public.maps for select to authenticated
  using (
    (owner_id = (select auth.uid()) and (select public.is_active_user()))
    or public.map_role(id) is not null
  );

create policy "maps: active users create their own"
  on public.maps for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select public.is_active_user()));

create policy "maps: owner and editors update"
  on public.maps for update to authenticated
  using (public.map_role(id) in ('owner', 'editor'))
  with check (public.map_role(id) in ('owner', 'editor'));

create policy "maps: owner deletes"
  on public.maps for delete to authenticated
  using (public.map_role(id) = 'owner');

-- ---------------------------------------------------------------------------
-- Policies: map_members
-- ---------------------------------------------------------------------------

create policy "map_members: everyone on the map reads"
  on public.map_members for select to authenticated
  using (public.map_role(map_id) is not null);

create policy "map_members: owner adds"
  on public.map_members for insert to authenticated
  with check (
    public.map_role(map_id) = 'owner'
    and invited_by = (select auth.uid())
  );

create policy "map_members: owner changes roles"
  on public.map_members for update to authenticated
  using (public.map_role(map_id) = 'owner')
  with check (public.map_role(map_id) = 'owner');

create policy "map_members: owner removes, members leave"
  on public.map_members for delete to authenticated
  using (
    public.map_role(map_id) = 'owner'
    or (user_id = (select auth.uid()) and (select public.is_active_user()))
  );

-- ---------------------------------------------------------------------------
-- Policies: collaborators can see each other's profile
-- ---------------------------------------------------------------------------

create policy "profiles: read map collaborators"
  on public.profiles for select to authenticated
  using ((select public.is_active_user()) and public.shares_map_with(id));

revoke execute on function public.map_role(uuid) from public, anon;
revoke execute on function public.shares_map_with(uuid) from public, anon;
revoke execute on function public.maps_guard() from public, anon, authenticated;
revoke execute on function public.map_members_guard() from public, anon, authenticated;
grant execute on function public.map_role(uuid) to authenticated;
grant execute on function public.shares_map_with(uuid) to authenticated;


-- =====================================================================
-- Step 4 of 14: 20261030130000_map_content.sql
-- =====================================================================
-- MyNota · Phase 2 · map content: nodes, relations, sources, ai_jobs
-- Readable by everyone on the map; writable by the owner and editors (map_role()).
-- IDs may be generated by the client so the same ids work in IndexedDB and, later, Yjs.

-- ---------------------------------------------------------------------------
-- nodes: one flexible table; `level` says what a node is (book / chapter / section / block)
-- ---------------------------------------------------------------------------

create table public.nodes (
  id               uuid primary key default gen_random_uuid(),
  map_id           uuid not null references public.maps (id) on delete cascade,
  parent_id        uuid references public.nodes (id) on delete cascade,
  sort_order       integer not null default 0,
  level            text not null,
  title            text not null,
  summary          text not null default '',
  type             text,
  icon             text,
  color            text,
  importance       text not null default 'supporting',
  details          jsonb not null default '[]'::jsonb,
  lang             text,
  dir              text not null default 'ltr',
  branch_view      text not null default 'tree',
  position         jsonb,
  size             jsonb,
  collapsed        boolean not null default false,
  source           jsonb not null default '{"paragraphs": []}'::jsonb,
  ai_added         boolean not null default false,
  ai_added_reason  text,
  origin           text not null default 'user',
  created_by       uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint nodes_level_valid check (level in ('book', 'chapter', 'section', 'block')),
  constraint nodes_title_length check (char_length(title) between 1 and 200),
  constraint nodes_summary_length check (char_length(summary) <= 500),
  constraint nodes_type_valid check (type is null or type in (
    'definition', 'concept', 'process_step', 'event', 'person', 'formula',
    'example', 'comparison', 'key_fact', 'warning', 'vocabulary')),
  constraint nodes_icon_length check (icon is null or char_length(icon) <= 40),
  constraint nodes_color_valid check (color is null or color in (
    'yellow', 'coral', 'sky', 'mint', 'lavender', 'pink', 'orange', 'lime')),
  constraint nodes_importance_valid check (importance in ('core', 'supporting', 'extra')),
  constraint nodes_details_array check (jsonb_typeof(details) = 'array'),
  constraint nodes_details_size check (pg_column_size(details) <= 65536),
  constraint nodes_lang_format check (lang is null or lang ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
  constraint nodes_dir_valid check (dir in ('ltr', 'rtl')),
  constraint nodes_branch_view_valid check (branch_view in ('tree', 'process', 'timeline', 'comparison', 'cause_effect')),
  constraint nodes_position_shape check (position is null or (jsonb_typeof(position) = 'object'
    and jsonb_typeof(position -> 'x') = 'number' and jsonb_typeof(position -> 'y') = 'number')),
  constraint nodes_size_shape check (size is null or (jsonb_typeof(size) = 'object'
    and jsonb_typeof(size -> 'w') = 'number' and jsonb_typeof(size -> 'h') = 'number')),
  constraint nodes_source_shape check (jsonb_typeof(source) = 'object'
    and jsonb_typeof(source -> 'paragraphs') = 'array' and pg_column_size(source) <= 8192),
  constraint nodes_ai_added_reason_length check (ai_added_reason is null or char_length(ai_added_reason) <= 500),
  constraint nodes_origin_valid check (origin in ('user', 'ai')),
  constraint nodes_not_own_parent check (parent_id is null or parent_id <> id)
);

create index nodes_map_idx on public.nodes (map_id);
create index nodes_parent_idx on public.nodes (parent_id, sort_order);

create trigger nodes_set_updated_at
  before update on public.nodes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- relations: labeled links between two nodes of the same map
-- ---------------------------------------------------------------------------

create table public.relations (
  id          uuid primary key default gen_random_uuid(),
  map_id      uuid not null references public.maps (id) on delete cascade,
  from_node   uuid not null references public.nodes (id) on delete cascade,
  to_node     uuid not null references public.nodes (id) on delete cascade,
  type        text not null default 'related',
  label       text not null default '',
  direction   text not null default 'forward',
  status      text not null default 'accepted',
  origin      text not null default 'user',
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint relations_type_valid check (type in (
    'causes', 'leads_to', 'part_of', 'example_of', 'contrasts_with',
    'prerequisite', 'analogy', 'derived_from', 'related')),
  constraint relations_label_length check (char_length(label) <= 40),
  constraint relations_direction_valid check (direction in ('forward', 'backward', 'both')),
  constraint relations_status_valid check (status in ('suggested', 'accepted')),
  constraint relations_origin_valid check (origin in ('user', 'ai')),
  constraint relations_not_self check (from_node <> to_node)
);

create index relations_map_idx on public.relations (map_id);
create index relations_from_idx on public.relations (from_node);
create index relations_to_idx on public.relations (to_node);

create trigger relations_set_updated_at
  before update on public.relations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- sources: the numbered paragraphs (P1..Pn) that blocks cite
-- ---------------------------------------------------------------------------

create table public.sources (
  id               uuid primary key default gen_random_uuid(),
  map_id           uuid not null references public.maps (id) on delete cascade,
  chapter_node_id  uuid references public.nodes (id) on delete set null,
  kind             text not null default 'text',
  storage_path     text,
  pages            integer,
  paragraphs       jsonb not null default '[]'::jsonb,
  created_by       uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),

  constraint sources_kind_valid check (kind in ('pdf', 'images', 'text')),
  constraint sources_storage_path_length check (storage_path is null or char_length(storage_path) <= 512),
  constraint sources_pages_range check (pages is null or pages between 1 and 5000),
  constraint sources_paragraphs_array check (jsonb_typeof(paragraphs) = 'array'),
  -- Roughly 2 MB of text per source; a whole book is split into one source per chapter.
  constraint sources_paragraphs_size check (pg_column_size(paragraphs) <= 2097152)
);

create index sources_map_idx on public.sources (map_id);

-- ---------------------------------------------------------------------------
-- ai_jobs: one row per AI request. NEVER stores the API key.
-- ---------------------------------------------------------------------------

create table public.ai_jobs (
  id               uuid primary key default gen_random_uuid(),
  map_id           uuid not null references public.maps (id) on delete cascade,
  chapter_node_id  uuid references public.nodes (id) on delete set null,
  node_id          uuid references public.nodes (id) on delete set null,
  pass             text not null,
  provider         text not null,
  model            text not null,
  prompt_version   text not null,
  status           text not null default 'queued',
  tokens_in        integer,
  tokens_out       integer,
  duration_ms      integer,
  error            text,
  created_by       uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint ai_jobs_pass_valid check (pass in ('outline', 'details', 'links', 'tool')),
  constraint ai_jobs_provider_valid check (provider in ('gemini', 'anthropic', 'openai_compatible')),
  constraint ai_jobs_model_length check (char_length(model) between 1 and 100),
  constraint ai_jobs_prompt_version_length check (char_length(prompt_version) between 1 and 40),
  constraint ai_jobs_status_valid check (status in ('queued', 'running', 'done', 'failed')),
  constraint ai_jobs_numbers_positive check (
    coalesce(tokens_in, 0) >= 0 and coalesce(tokens_out, 0) >= 0 and coalesce(duration_ms, 0) >= 0),
  constraint ai_jobs_error_length check (error is null or char_length(error) <= 1000),
  -- Defense in depth: refuse anything that looks like a provider key in the error text.
  constraint ai_jobs_error_no_keys check (error is null or (
    error !~ 'AIza[0-9A-Za-z_-]{20,}' and error !~ 'sk-[A-Za-z0-9_-]{16,}'))
);

create index ai_jobs_map_idx on public.ai_jobs (map_id, created_at desc);

create trigger ai_jobs_set_updated_at
  before update on public.ai_jobs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Integrity guards
-- ---------------------------------------------------------------------------

-- map_id never moves; parents, relation ends and chapter links stay inside the same map;
-- a node can never become its own ancestor.
create or replace function public.map_content_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  depth int := 0;
  cursor_id uuid;
begin
  if tg_op = 'UPDATE' and new.map_id is distinct from old.map_id then
    raise exception 'map_id cannot be changed' using errcode = '42501';
  end if;

  if tg_table_name = 'nodes' then
    if new.parent_id is not null then
      if not exists (select 1 from public.nodes p where p.id = new.parent_id and p.map_id = new.map_id) then
        raise exception 'parent belongs to another map' using errcode = '23503';
      end if;
      if tg_op = 'UPDATE' and new.parent_id is distinct from old.parent_id then
        cursor_id := new.parent_id;
        while cursor_id is not null loop
          if cursor_id = new.id then
            raise exception 'a node cannot be moved under itself' using errcode = '23514';
          end if;
          depth := depth + 1;
          if depth > 64 then raise exception 'map is too deep' using errcode = '23514'; end if;
          select p.parent_id into cursor_id from public.nodes p where p.id = cursor_id;
        end loop;
      end if;
    end if;
  elsif tg_table_name = 'relations' then
    if (select count(*) from public.nodes n
        where n.id in (new.from_node, new.to_node) and n.map_id = new.map_id) <> 2 then
      raise exception 'both ends of a relation must be in the same map' using errcode = '23503';
    end if;
  elsif tg_table_name in ('sources', 'ai_jobs') then
    if new.chapter_node_id is not null and not exists (
      select 1 from public.nodes n where n.id = new.chapter_node_id and n.map_id = new.map_id
    ) then
      raise exception 'chapter belongs to another map' using errcode = '23503';
    end if;
  end if;

  return null;
end;
$$;

-- Constraint (AFTER) triggers run at the end of the statement, so a whole map saved in one
-- multi-row insert (parents and children together) is checked with all its rows visible.
create constraint trigger nodes_guard after insert or update on public.nodes
  for each row execute function public.map_content_guard();
create constraint trigger relations_guard after insert or update on public.relations
  for each row execute function public.map_content_guard();
create constraint trigger sources_guard after insert or update on public.sources
  for each row execute function public.map_content_guard();
create constraint trigger ai_jobs_guard after insert or update on public.ai_jobs
  for each row execute function public.map_content_guard();

-- Editing a map's content bumps maps.updated_at (at most every few seconds) so the
-- library can sort by "recently edited".
create or replace function public.touch_map()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := case when tg_op = 'DELETE' then old.map_id else new.map_id end;
begin
  update public.maps set updated_at = now()
  where id = target and updated_at < now() - interval '5 seconds';
  return null;
end;
$$;

create trigger nodes_touch_map after insert or update or delete on public.nodes
  for each row execute function public.touch_map();
create trigger relations_touch_map after insert or update or delete on public.relations
  for each row execute function public.touch_map();

-- ---------------------------------------------------------------------------
-- Privileges and Row Level Security
-- ---------------------------------------------------------------------------

alter table public.nodes enable row level security;
alter table public.relations enable row level security;
alter table public.sources enable row level security;
alter table public.ai_jobs enable row level security;

revoke all on public.nodes, public.relations, public.sources, public.ai_jobs from anon, authenticated;

grant select, insert, update, delete on public.nodes to authenticated;
grant select, insert, update, delete on public.relations to authenticated;
grant select, insert, delete on public.sources to authenticated;
grant select, insert on public.ai_jobs to authenticated;
grant update (status, tokens_in, tokens_out, duration_ms, error) on public.ai_jobs to authenticated;

-- nodes
create policy "nodes: everyone on the map reads" on public.nodes for select to authenticated
  using (public.map_role(map_id) is not null);
create policy "nodes: owner and editors add" on public.nodes for insert to authenticated
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "nodes: owner and editors change" on public.nodes for update to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'))
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "nodes: owner and editors delete" on public.nodes for delete to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'));

-- relations
create policy "relations: everyone on the map reads" on public.relations for select to authenticated
  using (public.map_role(map_id) is not null);
create policy "relations: owner and editors add" on public.relations for insert to authenticated
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "relations: owner and editors change" on public.relations for update to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'))
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "relations: owner and editors delete" on public.relations for delete to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'));

-- sources (immutable once written; replaced by delete + insert)
create policy "sources: everyone on the map reads" on public.sources for select to authenticated
  using (public.map_role(map_id) is not null);
create policy "sources: owner and editors add" on public.sources for insert to authenticated
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "sources: owner and editors delete" on public.sources for delete to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'));

-- ai_jobs: owner and editors see the map's jobs; each person updates only their own.
create policy "ai_jobs: owner and editors read" on public.ai_jobs for select to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'));
create policy "ai_jobs: owner and editors record their own" on public.ai_jobs for insert to authenticated
  with check (created_by = (select auth.uid()) and public.map_role(map_id) in ('owner', 'editor'));
create policy "ai_jobs: author updates status" on public.ai_jobs for update to authenticated
  using (created_by = (select auth.uid()) and public.map_role(map_id) in ('owner', 'editor'))
  with check (created_by = (select auth.uid()));

revoke execute on function public.map_content_guard() from public, anon, authenticated;
revoke execute on function public.touch_map() from public, anon, authenticated;


-- =====================================================================
-- Step 5 of 14: 20261030140000_sources_files.sql
-- =====================================================================
-- MyNota · Phase 3 · book uploads
-- PDFs and photos stay on the student's device (IndexedDB). Postgres keeps only the extracted
-- paragraphs (with page numbers, inside `paragraphs`) and enough about the file to find the
-- device copy again for page previews: its name, size and SHA-256.

alter table public.sources
  add column file_name text,
  add column file_size bigint,
  add column file_hash text,
  add constraint sources_file_name_length
    check (file_name is null or char_length(file_name) between 1 and 255),
  -- Upload limit: 50 MB per book (decided 2026-10-30).
  add constraint sources_file_size_range
    check (file_size is null or file_size between 0 and 52428800),
  add constraint sources_file_hash_format
    check (file_hash is null or file_hash ~ '^[0-9a-f]{64}$');

comment on column public.sources.file_hash is
  'SHA-256 of the original file. The file itself is never uploaded; it stays on the device.';


-- =====================================================================
-- Step 6 of 14: 20261031100000_suggestions_and_stats.sql
-- =====================================================================
-- MyNota · Phase 3 · link suggestions and library stats
--
-- 1. Suggested links (the cross-links pass) carry the model's confidence, and a dismissed
--    suggestion is kept as status 'dismissed' so the same link is never suggested again.
--    Dismissed rows are hidden everywhere in the app.
-- 2. ai_jobs records the merge pass ("Add notes") as its own kind.
-- 3. map_stats(): block and chapter counts for library cards. SECURITY INVOKER, so Row Level
--    Security decides which maps and nodes are counted, exactly as for a direct read.

alter table public.relations
  drop constraint relations_status_valid,
  add constraint relations_status_valid check (status in ('suggested', 'accepted', 'dismissed')),
  add column confidence text,
  add constraint relations_confidence_valid
    check (confidence is null or confidence in ('high', 'medium'));

comment on column public.relations.confidence is
  'AI suggestions only: how sure the cross-links pass was (high or medium).';

alter table public.ai_jobs
  drop constraint ai_jobs_pass_valid,
  add constraint ai_jobs_pass_valid check (pass in ('outline', 'details', 'links', 'merge', 'tool'));

create or replace function public.map_stats(map_ids uuid[])
returns table (
  map_id uuid,
  blocks integer,
  chapters integer,
  chapters_built integer,
  chapter_colors text[]
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    m.id,
    (select count(*) from public.nodes n where n.map_id = m.id and n.level = 'block')::integer,
    (select count(*) from public.nodes c
      where c.map_id = m.id and c.level = 'chapter' and c.parent_id is not null)::integer,
    (select count(*) from public.nodes c
      where c.map_id = m.id and c.level = 'chapter' and c.parent_id is not null
        and exists (select 1 from public.nodes s where s.parent_id = c.id))::integer,
    coalesce(
      (select array_agg(coalesce(c.color, 'yellow') order by c.sort_order)
        from public.nodes c
        where c.map_id = m.id and c.level = 'chapter' and c.parent_id is not null),
      '{}'::text[])
  from public.maps m
  where m.id = any (map_ids[1:200])
$$;

revoke all on function public.map_stats(uuid[]) from public, anon;
grant execute on function public.map_stats(uuid[]) to authenticated;


-- =====================================================================
-- Step 7 of 14: 20261031120000_flashcards.sql
-- =====================================================================
-- MyNota · Phase 4 · flashcards
--
-- cards:         one deck per map; every card can link back to its block (node_id).
-- card_progress: FSRS state per card and per user (progress is personal, also on shared maps).
-- review_logs:   one row per answer, for stats, streaks and future FSRS optimisation.
-- profiles:      daily limits for new cards and reviews (decided 2026-10-31: 10 new / 100).
--
-- Cards are readable by everyone on the map and written by the owner and editors (like nodes).
-- Progress and logs are only ever readable and writable by the student themself.

-- ---------------------------------------------------------------------------
-- cards
-- ---------------------------------------------------------------------------
create table public.cards (
  id          uuid primary key default gen_random_uuid(),
  map_id      uuid not null references public.maps (id) on delete cascade,
  node_id     uuid references public.nodes (id) on delete cascade,
  type        text not null default 'basic',
  front       text not null,
  back        text not null default '',
  languages   text[] not null default '{}',
  -- auto: made from a block's type; ai: the AI's card ideas or "make cards"; manual: by hand.
  origin      text not null default 'manual',
  -- For made cards: which rule made it ('type' or 'q:<n>'), so a sync never adds it twice.
  source_key  text,
  -- A made card the student removed: kept (hidden) so a later sync does not make it again.
  suspended   boolean not null default false,
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint cards_type_valid check (type in ('basic', 'reversed', 'vocab', 'cloze')),
  constraint cards_origin_valid check (origin in ('auto', 'ai', 'manual')),
  constraint cards_front_length check (char_length(front) between 1 and 1000),
  constraint cards_back_length check (char_length(back) <= 2000),
  constraint cards_source_key_length check (source_key is null or char_length(source_key) <= 80)
);

create index cards_map_idx on public.cards (map_id);
create index cards_node_idx on public.cards (node_id);
create unique index cards_made_once on public.cards (node_id, source_key)
  where source_key is not null;

create trigger cards_set_updated_at
  before update on public.cards
  for each row execute function public.set_updated_at();

-- A card's block must be in the card's map; map_id never moves.
create or replace function public.cards_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.map_id is distinct from old.map_id then
    raise exception 'map_id cannot be changed' using errcode = '42501';
  end if;
  if new.node_id is not null and not exists (
    select 1 from public.nodes n where n.id = new.node_id and n.map_id = new.map_id
  ) then
    raise exception 'block belongs to another map' using errcode = '23503';
  end if;
  return null;
end;
$$;

create constraint trigger cards_guard after insert or update on public.cards
  for each row execute function public.cards_guard();

-- ---------------------------------------------------------------------------
-- card_progress (FSRS, per user)
-- ---------------------------------------------------------------------------
create table public.card_progress (
  card_id         uuid not null references public.cards (id) on delete cascade,
  user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  map_id          uuid not null references public.maps (id) on delete cascade,
  due             timestamptz not null,
  stability       double precision not null default 0,
  difficulty      double precision not null default 0,
  elapsed_days    integer not null default 0,
  scheduled_days  integer not null default 0,
  learning_steps  integer not null default 0,
  reps            integer not null default 0,
  lapses          integer not null default 0,
  -- FSRS state: 0 new, 1 learning, 2 review, 3 relearning
  state           smallint not null default 0,
  last_review     timestamptz,
  updated_at      timestamptz not null default now(),
  primary key (card_id, user_id),

  constraint card_progress_state_valid check (state between 0 and 3),
  constraint card_progress_numbers check (
    stability >= 0 and difficulty >= 0 and reps >= 0 and lapses >= 0
    and elapsed_days >= 0 and scheduled_days >= 0 and learning_steps >= 0)
);

create index card_progress_user_due_idx on public.card_progress (user_id, due);
create index card_progress_user_map_idx on public.card_progress (user_id, map_id);

create trigger card_progress_set_updated_at
  before update on public.card_progress
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- review_logs (per user)
-- ---------------------------------------------------------------------------
create table public.review_logs (
  id              uuid primary key default gen_random_uuid(),
  card_id         uuid not null references public.cards (id) on delete cascade,
  user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  map_id          uuid not null references public.maps (id) on delete cascade,
  rating          smallint not null,
  -- The card's state before this answer (0 new … 3 relearning).
  state           smallint not null,
  elapsed_days    integer not null default 0,
  scheduled_days  integer not null default 0,
  duration_ms     integer,
  reviewed_at     timestamptz not null default now(),

  constraint review_logs_rating_valid check (rating between 1 and 4),
  constraint review_logs_state_valid check (state between 0 and 3),
  constraint review_logs_duration check (duration_ms is null or duration_ms between 0 and 3600000)
);

create index review_logs_user_time_idx on public.review_logs (user_id, reviewed_at desc);

-- Progress and logs must point at a card of the same map the row names.
create or replace function public.study_rows_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.cards c where c.id = new.card_id and c.map_id = new.map_id) then
    raise exception 'card belongs to another map' using errcode = '23503';
  end if;
  if tg_op = 'UPDATE' and (new.user_id is distinct from old.user_id or new.card_id is distinct from old.card_id) then
    raise exception 'progress cannot move to another user or card' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger card_progress_guard before insert or update on public.card_progress
  for each row execute function public.study_rows_guard();
create trigger review_logs_guard before insert on public.review_logs
  for each row execute function public.study_rows_guard();

-- ---------------------------------------------------------------------------
-- Daily limits on the profile
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column daily_new_limit integer not null default 10,
  add column daily_review_limit integer not null default 100,
  add constraint profiles_daily_new_limit check (daily_new_limit between 0 and 500),
  add constraint profiles_daily_review_limit check (daily_review_limit between 0 and 5000);

grant update (daily_new_limit, daily_review_limit) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Privileges and Row Level Security
-- ---------------------------------------------------------------------------
alter table public.cards enable row level security;
alter table public.card_progress enable row level security;
alter table public.review_logs enable row level security;

revoke all on public.cards, public.card_progress, public.review_logs from anon, authenticated;
grant select, insert, update, delete on public.cards to authenticated;
grant select, insert, update, delete on public.card_progress to authenticated;
grant select, insert on public.review_logs to authenticated;

create policy "cards: everyone on the map reads" on public.cards for select to authenticated
  using (public.map_role(map_id) is not null);
create policy "cards: owner and editors add" on public.cards for insert to authenticated
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "cards: owner and editors change" on public.cards for update to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'))
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "cards: owner and editors delete" on public.cards for delete to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'));

-- Progress: only your own rows, and only for maps you can open.
create policy "card_progress: own rows" on public.card_progress for select to authenticated
  using (user_id = (select auth.uid()) and public.map_role(map_id) is not null);
create policy "card_progress: add own" on public.card_progress for insert to authenticated
  with check (user_id = (select auth.uid()) and public.map_role(map_id) is not null);
create policy "card_progress: change own" on public.card_progress for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.map_role(map_id) is not null);
create policy "card_progress: delete own" on public.card_progress for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "review_logs: own rows" on public.review_logs for select to authenticated
  using (user_id = (select auth.uid()));
create policy "review_logs: add own" on public.review_logs for insert to authenticated
  with check (user_id = (select auth.uid()) and public.map_role(map_id) is not null);

-- ---------------------------------------------------------------------------
-- Study numbers for Home and the deck list (SECURITY INVOKER: RLS applies)
-- ---------------------------------------------------------------------------
-- Per map: total cards, new (never studied), due now, learning, mastered (review state with a
-- stability of at least 21 days).
create or replace function public.deck_stats(map_ids uuid[] default null)
returns table (
  map_id uuid,
  total integer,
  new_cards integer,
  due integer,
  learning integer,
  mastered integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.map_id,
    count(*)::integer,
    count(*) filter (where p.card_id is null)::integer,
    count(*) filter (where p.card_id is not null and p.due <= now())::integer,
    count(*) filter (where p.card_id is not null and not (p.state = 2 and p.stability >= 21))::integer,
    count(*) filter (where p.state = 2 and p.stability >= 21)::integer
  from public.cards c
  left join public.card_progress p on p.card_id = c.id and p.user_id = (select auth.uid())
  where map_ids is null or c.map_id = any (map_ids)
  group by c.map_id
$$;

-- Reviews per day (in the student's time zone) for the last `days` days: streak and week chart.
create or replace function public.study_activity(days integer default 120, tz text default 'UTC')
returns table (day date, reviews integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select (r.reviewed_at at time zone tz)::date as day, count(*)::integer
  from public.review_logs r
  where r.user_id = (select auth.uid())
    and r.reviewed_at > now() - make_interval(days => least(greatest(days, 1), 400))
  group by 1
  order by 1
$$;

revoke all on function public.deck_stats(uuid[]) from public, anon;
revoke all on function public.study_activity(integer, text) from public, anon;
grant execute on function public.deck_stats(uuid[]) to authenticated;
grant execute on function public.study_activity(integer, text) to authenticated;


-- =====================================================================
-- Step 8 of 14: 20261031130000_review_undo.sql
-- =====================================================================
-- Phase 4.2: undo in a study session.
-- A student may take back their own answer shortly after giving it (the "Z" key). Older review
-- logs stay as written, so the history used for statistics cannot be rewritten later.

grant delete on public.review_logs to authenticated;

create policy "review_logs: undo own recent" on public.review_logs for delete to authenticated
  using (user_id = (select auth.uid()) and reviewed_at > now() - interval '1 hour');


-- =====================================================================
-- Step 9 of 14: 20261031150000_search.sql
-- =====================================================================
-- Phase 4.5: search across every map the student can open (docs/features.md › Search).
--
-- Each searchable row gets a normalized text (lower case, Latin accents and Arabic diacritics,
-- hamza seats, tatweel, taa marbuta and alef maqsura unified) for substring matching with a
-- trigram index, and an English + German stemmed tsvector for word forms. search_all() runs as
-- the caller, so RLS decides which maps, blocks, cards and sources can be found.

create extension if not exists pg_trgm with schema extensions;

-- Same rules as src/lib/searchText.ts normalizeForSearch().
create or replace function public.search_normalize(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(regexp_replace(
    replace(lower(translate(
      regexp_replace(
        normalize(coalesce(t, ''), NFKD),
        -- combining marks: Latin accents, Arabic tashkeel and Quranic marks, superscript alef; tatweel
        '[̀-ͯؐ-ًؚ-ٰٟۖ-ۭـ]', '', 'g'),
      -- ٱ ى ة → ا ي ه (أ إ آ ؤ ئ lose their hamza or madda above in NFKD)
      'ٱىة', 'ايه')), 'ß', 'ss'),
    '\s+', ' ', 'g'))
$$;

-- The text inside a node's details (every string field except "kind").
create or replace function public.detail_text(d jsonb)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(string_agg(kv.value, ' '), '')
  from jsonb_array_elements(case when jsonb_typeof(d) = 'array' then d else '[]'::jsonb end) e,
       lateral jsonb_each_text(case when jsonb_typeof(e) = 'object' then e else '{}'::jsonb end) kv
  where kv.key <> 'kind'
$$;

create or replace function public.paragraph_text(p jsonb)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(string_agg(e ->> 'text', ' '), '')
  from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) e
$$;

create or replace function public.search_fts(t text)
returns tsvector
language sql
immutable
parallel safe
set search_path = ''
as $$
  select to_tsvector('pg_catalog.english'::regconfig, coalesce(t, ''))
      || to_tsvector('pg_catalog.german'::regconfig, coalesce(t, ''))
$$;

alter table public.maps
  add column search_text text generated always as (public.search_normalize(title)) stored;

alter table public.nodes
  add column search_text text generated always as
    (public.search_normalize(title || ' ' || summary || ' ' || public.detail_text(details))) stored,
  add column search_fts tsvector generated always as
    (public.search_fts(title || ' ' || summary || ' ' || public.detail_text(details))) stored;

alter table public.cards
  add column search_text text generated always as (public.search_normalize(front || ' ' || back)) stored,
  add column search_fts tsvector generated always as (public.search_fts(front || ' ' || back)) stored;

alter table public.sources
  add column search_text text generated always as
    (public.search_normalize(public.paragraph_text(paragraphs))) stored;

-- maps uses column grants (the share token stays hidden): the search column is readable too.
grant select (search_text) on public.maps to authenticated;

create index maps_search_trgm on public.maps using gin (search_text extensions.gin_trgm_ops);
create index nodes_search_trgm on public.nodes using gin (search_text extensions.gin_trgm_ops);
create index nodes_search_fts on public.nodes using gin (search_fts);
create index cards_search_trgm on public.cards using gin (search_text extensions.gin_trgm_ops);
create index cards_search_fts on public.cards using gin (search_fts);
create index sources_search_trgm on public.sources using gin (search_text extensions.gin_trgm_ops);

-- Results for one query, best first. kind: map | node | card | source.
create or replace function public.search_all(q text, max_results integer default 60)
returns table (
  kind       text,
  map_id     uuid,
  map_title  text,
  map_type   text,
  node_id    uuid,
  card_id    uuid,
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
    select 'map'::text, m.id, m.title, m.type, null::uuid, null::uuid, m.title, ''::text,
           (case when m.search_text like nq || '%' then 4 else 3 end)::real
    from public.maps m
    where m.search_text like all (pats)

    union all
    select 'node', m.id, m.title, m.type, x.id, null::uuid, x.title,
           left(x.summary, 200),
           ((case
              when public.search_normalize(x.title) like nq || '%' then 3
              when public.search_normalize(x.title) like all (pats) then 2
              else 1 end)
            + ts_rank(x.search_fts, tq))::real
    from public.nodes x
    join public.maps m on m.id = x.map_id
    -- the map's title node repeats the map itself
    where x.parent_id is not null and (x.search_text like all (pats) or x.search_fts @@ tq)

    union all
    select 'card', m.id, m.title, m.type, c.node_id, c.id, c.front, left(c.back, 200),
           (0.9 + ts_rank(c.search_fts, tq))::real
    from public.cards c
    join public.maps m on m.id = c.map_id
    where not c.suspended and (c.search_text like all (pats) or c.search_fts @@ tq)

    union all
    select 'source', m.id, m.title, m.type, s.chapter_node_id, null::uuid,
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
  ) r (kind, map_id, map_title, map_type, node_id, card_id, title, snippet, rank)
  order by r.rank desc, r.map_title, r.title
  limit lim;
end;
$$;

revoke all on function public.search_all(text, integer) from public, anon;
grant execute on function public.search_all(text, integer) to authenticated;
grant execute on function public.search_normalize(text) to authenticated;


-- =====================================================================
-- Step 10 of 14: 20261031170000_sharing.sql
-- =====================================================================
-- Phase 5 · sharing (docs/features.md › Sharing, docs/security.md).
--
-- Decided 2026-10-31: sharing runs in SECURITY DEFINER Postgres functions (no Edge Functions);
-- an invite waits until the invitee accepts it; invites go to existing accounts only (username
-- or the email of an account), email invites to new people come later.
--
-- Memberships are no longer written directly by clients: they come from invite_respond() or
-- link_join(), and change through member_set_role() / member_remove(), so every change is
-- logged in share_events and rate limited.
--
-- Error codes raised here (PostgREST passes them through as `code`):
--   MN400 invalid input · MN404 not found (map, user, invite, link) · MN409 already done
--   MN410 link turned off or expired · MN429 too many actions, try later · 42501 not allowed

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.map_invites (
  id            uuid primary key default gen_random_uuid(),
  map_id        uuid not null references public.maps (id) on delete cascade,
  invitee_id    uuid not null references public.profiles (id) on delete cascade,
  role          text not null,
  invited_by    uuid references public.profiles (id) on delete set null,
  status        text not null default 'pending',
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,

  constraint map_invites_role_valid check (role in ('editor', 'viewer')),
  constraint map_invites_status_valid check (status in ('pending', 'accepted', 'declined', 'cancelled'))
);

create unique index map_invites_one_pending on public.map_invites (map_id, invitee_id)
  where status = 'pending';
create index map_invites_invitee_idx on public.map_invites (invitee_id, status);

create table public.share_events (
  id              uuid primary key default gen_random_uuid(),
  map_id          uuid references public.maps (id) on delete cascade,
  actor_id        uuid references public.profiles (id) on delete set null,
  action          text not null,
  target_user_id  uuid references public.profiles (id) on delete set null,
  at              timestamptz not null default now(),

  constraint share_events_action_valid check (action in (
    'link_created', 'link_changed', 'link_reset', 'link_joined',
    'invite_sent', 'invite_cancelled', 'invite_accepted', 'invite_declined',
    'member_removed', 'member_left', 'role_changed', 'map_copied', 'map_reported'))
);

create index share_events_map_idx on public.share_events (map_id, at desc);
create index share_events_actor_idx on public.share_events (actor_id, action, at desc);

create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  map_id       uuid not null references public.maps (id) on delete cascade,
  reporter_id  uuid not null references public.profiles (id) on delete cascade,
  reason       text not null,
  details      text not null default '',
  status       text not null default 'open',
  outcome      text,
  handled_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz,

  constraint reports_reason_valid
    check (reason in ('spam', 'inappropriate', 'copyright', 'harmful', 'other')),
  constraint reports_details_length check (char_length(details) <= 1000),
  constraint reports_status_valid check (status in ('open', 'resolved')),
  constraint reports_outcome_length check (outcome is null or char_length(outcome) <= 1000)
);

create unique index reports_one_open on public.reports (map_id, reporter_id) where status = 'open';

alter table public.map_invites enable row level security;
alter table public.share_events enable row level security;
alter table public.reports enable row level security;

revoke all on public.map_invites, public.share_events, public.reports from anon, authenticated;
grant select on public.map_invites, public.share_events, public.reports to authenticated;

create policy "map_invites: owner and invitee read" on public.map_invites for select to authenticated
  using (invitee_id = (select auth.uid()) or public.map_role(map_id) = 'owner');
create policy "share_events: owner and actor read" on public.share_events for select to authenticated
  using (actor_id = (select auth.uid()) or public.map_role(map_id) = 'owner');
create policy "reports: reporter reads own" on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));

-- Memberships change only through the functions below.
drop policy "map_members: owner adds" on public.map_members;
drop policy "map_members: owner changes roles" on public.map_members;
drop policy "map_members: owner removes, members leave" on public.map_members;
revoke insert, update, delete on public.map_members from authenticated;

-- ---------------------------------------------------------------------------
-- Helpers (internal: not callable through the API)
-- ---------------------------------------------------------------------------

create or replace function public.share_fail(code text, msg text)
returns void language plpgsql volatile set search_path = '' as $$
begin
  raise exception '%', msg using errcode = code;
end;
$$;

-- The caller, who must be a signed-in, active user.
create or replace function public.share_actor()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not public.is_active_user() then
    perform public.share_fail('42501', 'sign in to do this');
  end if;
  return uid;
end;
$$;

-- Raises MN429 when the caller already did `act` `max_count` times within `win`.
create or replace function public.share_limit(act text, max_count integer, win interval)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.share_events e
      where e.actor_id = auth.uid() and e.action = act and e.at > now() - win) >= max_count then
    perform public.share_fail('MN429', 'too many, try again later');
  end if;
end;
$$;

create or replace function public.share_log(p_map uuid, act text, target uuid default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.share_events (map_id, actor_id, action, target_user_id)
  values (p_map, auth.uid(), act, target);
$$;

create or replace function public.share_new_token()
returns text language sql volatile set search_path = '' as $$
  select translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
$$;

create or replace function public.share_require_owner(p_map uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.share_actor();
  if public.map_role(p_map) is distinct from 'owner' then
    perform public.share_fail('42501', 'only the owner can do this');
  end if;
end;
$$;

-- A map reached through a share link: valid, switched on, not expired, owner not suspended.
create or replace function public.share_link_map(p_token text)
returns public.maps language plpgsql stable security definer set search_path = '' as $$
declare m public.maps;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43,}$' then
    perform public.share_fail('MN404', 'link not found');
  end if;
  select * into m from public.maps where link_token = p_token;
  if not found or not exists (select 1 from public.profiles p where p.id = m.owner_id and p.status = 'active') then
    perform public.share_fail('MN404', 'link not found');
  end if;
  if m.link_access = 'off' or (m.link_expires_at is not null and m.link_expires_at <= now()) then
    perform public.share_fail('MN410', 'link is off or expired');
  end if;
  return m;
end;
$$;

-- ---------------------------------------------------------------------------
-- Share link (owner)
-- ---------------------------------------------------------------------------

create or replace function public.share_settings(p_map uuid)
returns table (link_access text, link_token text, link_expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.share_require_owner(p_map);
  return query select m.link_access, m.link_token, m.link_expires_at from public.maps m where m.id = p_map;
end;
$$;

create or replace function public.share_link_set(p_map uuid, p_access text, p_expires_at timestamptz default null)
returns table (link_access text, link_token text, link_expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare had_token boolean;
begin
  perform public.share_require_owner(p_map);
  if p_access not in ('off', 'view', 'edit') then
    perform public.share_fail('MN400', 'access must be off, view or edit');
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    perform public.share_fail('MN400', 'the expiry date must be in the future');
  end if;
  select m.link_token is not null into had_token from public.maps m where m.id = p_map;
  if p_access <> 'off' and not had_token then
    perform public.share_limit('link_created', 20, interval '1 hour');
  end if;
  update public.maps m
     set link_access = p_access,
         link_expires_at = p_expires_at,
         link_token = case when p_access <> 'off' and m.link_token is null
                           then public.share_new_token() else m.link_token end
   where m.id = p_map;
  perform public.share_log(p_map, case when p_access <> 'off' and not had_token
                                       then 'link_created' else 'link_changed' end);
  return query select m.link_access, m.link_token, m.link_expires_at from public.maps m where m.id = p_map;
end;
$$;

-- A new secret: the old link stops working at once.
create or replace function public.share_link_reset(p_map uuid)
returns table (link_access text, link_token text, link_expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.share_require_owner(p_map);
  perform public.share_limit('link_reset', 10, interval '1 hour');
  update public.maps m set link_token = public.share_new_token() where m.id = p_map;
  perform public.share_log(p_map, 'link_reset');
  return query select m.link_access, m.link_token, m.link_expires_at from public.maps m where m.id = p_map;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invites and members
-- ---------------------------------------------------------------------------

-- Invite by username (with or without @) or by the email of an existing account.
create or replace function public.invite_member(p_map uuid, p_who text, p_role text)
returns table (invite_id uuid, invitee_id uuid, username text, name text)
language plpgsql security definer set search_path = '' as $$
declare
  who text := lower(btrim(coalesce(p_who, '')));
  target public.profiles;
  inv uuid;
begin
  perform public.share_require_owner(p_map);
  if p_role not in ('editor', 'viewer') then
    perform public.share_fail('MN400', 'role must be editor or viewer');
  end if;
  perform public.share_limit('invite_sent', 30, interval '1 hour');
  if position('@' in who) > 1 then
    select p.* into target from public.profiles p join auth.users u on u.id = p.id
     where lower(u.email) = who;
  else
    select p.* into target from public.profiles p where p.username = ltrim(who, '@');
  end if;
  if target.id is null or target.status <> 'active' then
    perform public.share_fail('MN404', 'no MyNota account with that username or email');
  end if;
  if target.id = auth.uid() then
    perform public.share_fail('MN400', 'you own this map');
  end if;
  if exists (select 1 from public.map_members mm where mm.map_id = p_map and mm.user_id = target.id) then
    perform public.share_fail('MN409', 'already on this map');
  end if;
  -- A second invite to the same person updates the role of the pending one.
  update public.map_invites i set role = p_role
   where i.map_id = p_map and i.invitee_id = target.id and i.status = 'pending'
   returning i.id into inv;
  if inv is null then
    insert into public.map_invites (map_id, invitee_id, role, invited_by)
    values (p_map, target.id, p_role, auth.uid()) returning id into inv;
  end if;
  perform public.share_log(p_map, 'invite_sent', target.id);
  return query select inv, target.id, target.username, target.name;
end;
$$;

create or replace function public.invite_cancel(p_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.map_invites;
begin
  select * into i from public.map_invites where id = p_invite;
  if not found then perform public.share_fail('MN404', 'invite not found'); end if;
  perform public.share_require_owner(i.map_id);
  if i.status <> 'pending' then perform public.share_fail('MN409', 'invite already answered'); end if;
  update public.map_invites set status = 'cancelled', responded_at = now() where id = p_invite;
  perform public.share_log(i.map_id, 'invite_cancelled', i.invitee_id);
end;
$$;

-- The invitee answers; accepting adds them to the map with the invited role.
create or replace function public.invite_respond(p_invite uuid, p_accept boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.share_actor();
  i public.map_invites;
begin
  select * into i from public.map_invites where id = p_invite and invitee_id = uid;
  if not found then perform public.share_fail('MN404', 'invite not found'); end if;
  if i.status <> 'pending' then perform public.share_fail('MN409', 'invite already answered'); end if;
  update public.map_invites
     set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
   where id = p_invite;
  if p_accept then
    insert into public.map_members (map_id, user_id, role, invited_by)
    values (i.map_id, uid, i.role, i.invited_by)
    on conflict (map_id, user_id) do update set role = excluded.role;
  end if;
  perform public.share_log(i.map_id, case when p_accept then 'invite_accepted' else 'invite_declined' end, uid);
  return i.map_id;
end;
$$;

create or replace function public.member_set_role(p_map uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.share_require_owner(p_map);
  if p_role not in ('editor', 'viewer') then
    perform public.share_fail('MN400', 'role must be editor or viewer');
  end if;
  update public.map_members set role = p_role where map_id = p_map and user_id = p_user;
  if not found then perform public.share_fail('MN404', 'not a member'); end if;
  perform public.share_log(p_map, 'role_changed', p_user);
end;
$$;

-- The owner removes someone, or a member leaves (p_user = themselves).
create or replace function public.member_remove(p_map uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.share_actor();
begin
  if p_user <> uid and public.map_role(p_map) is distinct from 'owner' then
    perform public.share_fail('42501', 'only the owner can remove others');
  end if;
  delete from public.map_members where map_id = p_map and user_id = p_user;
  if not found then perform public.share_fail('MN404', 'not a member'); end if;
  perform public.share_log(p_map, case when p_user = uid then 'member_left' else 'member_removed' end, p_user);
end;
$$;

-- Everyone on a map (owner first), and for the owner also the pending invites.
create or replace function public.map_people(p_map uuid)
returns table (
  kind text, user_id uuid, username text, name text, avatar_url text,
  role text, invite_id uuid, since timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me text;
begin
  perform public.share_actor();
  me := public.map_role(p_map);
  if me is null then perform public.share_fail('42501', 'not on this map'); end if;
  return query
    select 'owner'::text, p.id, p.username, p.name, p.avatar_url, 'owner'::text, null::uuid, m.created_at
      from public.maps m join public.profiles p on p.id = m.owner_id where m.id = p_map
    union all
    select 'member', p.id, p.username, p.name, p.avatar_url, mm.role, null::uuid, mm.added_at
      from public.map_members mm join public.profiles p on p.id = mm.user_id where mm.map_id = p_map
    union all
    select 'invite', p.id, p.username, p.name, p.avatar_url, i.role, i.id, i.created_at
      from public.map_invites i join public.profiles p on p.id = i.invitee_id
     where me = 'owner' and i.map_id = p_map and i.status = 'pending';
end;
$$;

-- Invites waiting for the caller's answer.
create or replace function public.my_invites()
returns table (
  invite_id uuid, map_id uuid, map_title text, map_type text, cover_color text, role text,
  inviter_username text, inviter_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := public.share_actor();
begin
  return query
    select i.id, m.id, m.title, m.type, m.cover_color, i.role, p.username, p.name, i.created_at
      from public.map_invites i
      join public.maps m on m.id = i.map_id
      left join public.profiles p on p.id = i.invited_by
     where i.invitee_id = uid and i.status = 'pending'
     order by i.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Share links: open (anyone), join (signed in, edit links)
-- ---------------------------------------------------------------------------

-- The map behind a link, read only: its blocks, accepted links and source text.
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
                           from public.sources s where s.map_id = m.id), '[]'::jsonb));
end;
$$;

-- Signed in on an edit link: become an editor (viewers on the map are upgraded).
create or replace function public.link_join(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.share_actor();
  m public.maps := public.share_link_map(p_token);
begin
  if m.link_access <> 'edit' then
    perform public.share_fail('42501', 'this link is view only');
  end if;
  if m.owner_id <> uid then
    insert into public.map_members (map_id, user_id, role, invited_by)
    values (m.id, uid, 'editor', m.owner_id)
    on conflict (map_id, user_id) do update set role = 'editor';
    update public.map_invites set status = 'accepted', responded_at = now()
     where map_id = m.id and invitee_id = uid and status = 'pending';
    perform public.share_log(m.id, 'link_joined', uid);
  end if;
  return m.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Copy to my library, report
-- ---------------------------------------------------------------------------

-- A full copy (blocks, accepted links, source text) owned by the caller. Cards are made again
-- by the app from the copied blocks; study progress is never copied.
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
  )
  select (select count(*) from n_ins) + (select count(*) from r_ins) + (select count(*) from s_ins)
    into copied;

  perform public.share_log(src.id, 'map_copied');
  return copy_id;
end;
$$;

create or replace function public.report_map(
  p_reason text, p_details text default '', p_map uuid default null, p_token text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.share_actor();
  target uuid;
  rid uuid;
begin
  if p_token is not null then
    target := (public.share_link_map(p_token)).id;
  else
    if public.map_role(p_map) is null then perform public.share_fail('MN404', 'map not found'); end if;
    target := p_map;
  end if;
  if public.map_role(target) = 'owner' then
    perform public.share_fail('MN400', 'you cannot report your own map');
  end if;
  if p_reason not in ('spam', 'inappropriate', 'copyright', 'harmful', 'other') then
    perform public.share_fail('MN400', 'unknown reason');
  end if;
  perform public.share_limit('map_reported', 5, interval '1 day');
  if exists (select 1 from public.reports r where r.map_id = target and r.reporter_id = uid and r.status = 'open') then
    perform public.share_fail('MN409', 'already reported');
  end if;
  insert into public.reports (map_id, reporter_id, reason, details)
  values (target, uid, p_reason, left(coalesce(p_details, ''), 1000)) returning id into rid;
  perform public.share_log(target, 'map_reported');
  return rid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke all on function
  public.share_fail(text, text), public.share_actor(), public.share_limit(text, integer, interval),
  public.share_log(uuid, text, uuid), public.share_new_token(), public.share_require_owner(uuid),
  public.share_link_map(text)
  from public, anon, authenticated;

revoke all on function
  public.share_settings(uuid), public.share_link_set(uuid, text, timestamptz),
  public.share_link_reset(uuid), public.invite_member(uuid, text, text), public.invite_cancel(uuid),
  public.invite_respond(uuid, boolean), public.member_set_role(uuid, uuid, text),
  public.member_remove(uuid, uuid), public.map_people(uuid), public.my_invites(),
  public.link_open(text), public.link_join(text), public.copy_map(uuid, text),
  public.report_map(text, text, uuid, text)
  from public, anon;

grant execute on function
  public.share_settings(uuid), public.share_link_set(uuid, text, timestamptz),
  public.share_link_reset(uuid), public.invite_member(uuid, text, text), public.invite_cancel(uuid),
  public.invite_respond(uuid, boolean), public.member_set_role(uuid, uuid, text),
  public.member_remove(uuid, uuid), public.map_people(uuid), public.my_invites(),
  public.link_open(text), public.link_join(text), public.copy_map(uuid, text),
  public.report_map(text, text, uuid, text)
  to authenticated;

-- Opening a link works without an account.
grant execute on function public.link_open(text) to anon;


-- =====================================================================
-- Step 11 of 14: 20261031190000_live_docs.sql
-- =====================================================================
-- Phase 6 · real-time co-editing (docs/features.md › Real-time co-editing, docs/data-model.md).
--
-- Decided 2026-10-31: live edits travel over Supabase Realtime (private Broadcast channels, no
-- separate sync server). Each map has Yjs documents: one per chapter (its sections, blocks and
-- the links inside it) and one book-level document `book` (the book and chapter nodes and links
-- between chapters). Every change is saved here as a Yjs update, so nothing depends on another
-- person being online; an editor's device now and then merges the saved updates into one state
-- (doc_compact). `nodes` / `relations` stay the readable copy for search, flashcards and export.
--
-- Realtime channels (topics), checked by the policies on realtime.messages below:
--   map:<map id>          document changes: everyone on the map receives, owner and editors send
--   map:<map id>:people   presence and cursors: everyone on the map
-- Link visitors who have not joined see a snapshot (decided 2026-10-31: refresh to update).
--
-- After applying: Supabase dashboard › Realtime › Settings › turn OFF "Allow public access",
-- so only private (checked) channels can be joined.
--
-- Error codes: MN400 invalid input · 42501 not allowed

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- The merged state of one document (all updates up to `upto`).
create table public.map_docs (
  map_id      uuid not null references public.maps (id) on delete cascade,
  doc_key     text not null,
  state       bytea not null,
  upto        bigint not null default 0,
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now(),

  primary key (map_id, doc_key),
  constraint map_docs_key_valid check (
    doc_key = 'book' or doc_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  constraint map_docs_state_size check (octet_length(state) <= 20 * 1024 * 1024)
);

-- Changes saved since the last merge, in order.
create table public.map_doc_updates (
  id          bigint generated always as identity primary key,
  map_id      uuid not null references public.maps (id) on delete cascade,
  doc_key     text not null,
  data        bytea not null,
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),

  constraint map_doc_updates_key_valid check (
    doc_key = 'book' or doc_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  constraint map_doc_updates_size check (octet_length(data) between 1 and 4 * 1024 * 1024)
);

create index map_doc_updates_doc_idx on public.map_doc_updates (map_id, doc_key, id);

alter table public.map_docs enable row level security;
alter table public.map_doc_updates enable row level security;

revoke all on public.map_docs, public.map_doc_updates from anon, authenticated;
grant select on public.map_docs, public.map_doc_updates to authenticated;
grant insert (map_id, doc_key, data) on public.map_doc_updates to authenticated;

create policy "map_docs: everyone on the map reads" on public.map_docs for select to authenticated
  using (public.map_role(map_id) is not null);
create policy "map_doc_updates: everyone on the map reads" on public.map_doc_updates
  for select to authenticated
  using (public.map_role(map_id) is not null);
create policy "map_doc_updates: owner and editors save changes" on public.map_doc_updates
  for insert to authenticated
  with check (public.map_role(map_id) in ('owner', 'editor') and created_by = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Functions (base64 in and out, so the app does not deal with bytea encoding)
-- ---------------------------------------------------------------------------

-- The saved state and the changes after it, for each requested document that has any.
-- SECURITY INVOKER: the read policies above apply.
create or replace function public.doc_load(p_map uuid, p_keys text[])
returns table (doc_key text, state text, updates text[], upto bigint)
language sql stable security invoker set search_path = '' as $$
  with keys as (select distinct unnest(p_keys) as k)
  select
    keys.k,
    encode(d.state, 'base64'),
    coalesce(
      (select array_agg(encode(u.data, 'base64') order by u.id)
       from public.map_doc_updates u
       where u.map_id = p_map and u.doc_key = keys.k and u.id > coalesce(d.upto, 0)),
      '{}'),
    greatest(
      coalesce(d.upto, 0),
      coalesce((select max(u.id) from public.map_doc_updates u
                where u.map_id = p_map and u.doc_key = keys.k), 0))
  from keys
  left join public.map_docs d on d.map_id = p_map and d.doc_key = keys.k
  where d.map_id is not null
     or exists (select 1 from public.map_doc_updates u where u.map_id = p_map and u.doc_key = keys.k);
$$;

-- Saves one change; returns its number. SECURITY INVOKER: only owner and editors may insert.
create or replace function public.doc_push(p_map uuid, p_key text, p_update text)
returns bigint
language plpgsql volatile security invoker set search_path = '' as $$
declare
  bytes bytea;
  new_id bigint;
begin
  begin
    bytes := decode(p_update, 'base64');
  exception when others then
    raise exception 'update is not base64' using errcode = 'MN400';
  end;
  insert into public.map_doc_updates (map_id, doc_key, data)
  values (p_map, p_key, bytes)
  returning id into new_id;
  return new_id;
end;
$$;

-- Replaces the saved state with a merged one that includes every change up to `p_upto`, and
-- drops those changes. Returns false when someone already merged further (nothing changes).
-- SECURITY DEFINER: clients cannot write map_docs or delete updates directly.
create or replace function public.doc_compact(p_map uuid, p_key text, p_state text, p_upto bigint)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  bytes bytea;
  cur bigint;
begin
  if auth.uid() is null or coalesce(public.map_role(p_map), '') not in ('owner', 'editor') then
    raise exception 'only the owner and editors can do this' using errcode = '42501';
  end if;
  if p_upto is null or p_upto < 0 then
    raise exception 'invalid upto' using errcode = 'MN400';
  end if;
  begin
    bytes := decode(p_state, 'base64');
  exception when others then
    raise exception 'state is not base64' using errcode = 'MN400';
  end;
  if bytes is null or octet_length(bytes) = 0 then
    raise exception 'empty state' using errcode = 'MN400';
  end if;
  -- One merge at a time per document.
  perform pg_advisory_xact_lock(hashtextextended(p_map::text || '/' || p_key, 0));
  select d.upto into cur from public.map_docs d where d.map_id = p_map and d.doc_key = p_key;
  if cur is not null and cur >= p_upto then
    return false;
  end if;
  insert into public.map_docs (map_id, doc_key, state, upto, updated_by, updated_at)
  values (p_map, p_key, bytes, p_upto, auth.uid(), now())
  on conflict (map_id, doc_key) do update
    set state = excluded.state, upto = excluded.upto,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  delete from public.map_doc_updates u
  where u.map_id = p_map and u.doc_key = p_key and u.id <= p_upto;
  return true;
end;
$$;

revoke all on function
  public.doc_load(uuid, text[]), public.doc_push(uuid, text, text),
  public.doc_compact(uuid, text, text, bigint)
  from public, anon;
grant execute on function
  public.doc_load(uuid, text[]), public.doc_push(uuid, text, text),
  public.doc_compact(uuid, text, text, bigint)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime channels
-- ---------------------------------------------------------------------------

-- The map id in a MyNota channel topic (`map:<id>` or `map:<id>:people`), else null.
create or replace function public.live_topic_map(topic text)
returns uuid language sql immutable set search_path = '' as $$
  select case
    when topic ~ '^map:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(:people)?$'
      then substr(topic, 5, 36)::uuid
  end;
$$;

grant execute on function public.live_topic_map(text) to authenticated;

-- Supabase checks these when someone joins a private channel (and caches the answer for the
-- connection). RLS on realtime.messages is already on; do not alter that table here.
create policy "mynota live: people on the map receive" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and public.map_role(public.live_topic_map((select realtime.topic()))) is not null
  );

create policy "mynota live: send changes, presence and cursors" on realtime.messages
  for insert to authenticated
  with check (
    case
      -- presence and cursors: everyone on the map
      when (select realtime.topic()) like '%:people' then
        realtime.messages.extension in ('broadcast', 'presence')
        and public.map_role(public.live_topic_map((select realtime.topic()))) is not null
      -- document changes: owner and editors only
      else
        realtime.messages.extension = 'broadcast'
        and public.map_role(public.live_topic_map((select realtime.topic()))) in ('owner', 'editor')
    end
  );


-- =====================================================================
-- Step 12 of 14: 20261101090000_admin.sql
-- =====================================================================
-- Phase 7.1 · admin (docs/features.md › Admin dashboard, docs/security.md, docs/data-model.md).
--
-- Admins work only through the SECURITY DEFINER functions below. Each one checks, in the
-- database, that the caller is an active admin AND signed in with a second factor (the JWT's
-- `aal` claim is `aal2`); a hidden page is never the only protection. Every admin action, and
-- every admin view of map content, is written to `audit_log`.
--
-- Error codes: MN400 invalid input · MN404 not found · 42501 not allowed

-- ---------------------------------------------------------------------------
-- Who is an admin right now
-- ---------------------------------------------------------------------------

-- An active admin whose session passed two-factor sign-in.
create or replace function public.admin_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

create or replace function public.admin_require()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.admin_ok() then
    raise exception 'admins only (with two-factor sign-in)' using errcode = '42501';
  end if;
end;
$$;

-- Reading every profile now also needs the second factor.
drop policy "profiles: admins read all" on public.profiles;
create policy "profiles: admins read all" on public.profiles for select to authenticated
  using ((select public.admin_ok()));

-- Banned: like suspended, but meant to be permanent (sign-in is also blocked by the
-- admin-users Edge Function). `is_active_user()` already treats both as inactive.
alter table public.profiles drop constraint profiles_status_valid;
alter table public.profiles add constraint profiles_status_valid
  check (status in ('active', 'suspended', 'banned'));

-- profiles.two_factor_enabled follows the account's verified authenticator apps (Supabase MFA).
-- Called by the app after turning two-factor sign-in on or off; it only reads auth.mfa_factors,
-- so nobody can mark themselves as protected without a verified factor.
create or replace function public.two_factor_sync()
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  enabled boolean;
begin
  if me is null then raise exception 'sign in first' using errcode = '42501'; end if;
  select exists (select 1 from auth.mfa_factors f where f.user_id = me and f.status::text = 'verified')
    into enabled;
  update public.profiles p set two_factor_enabled = enabled
  where p.id = me and p.two_factor_enabled is distinct from enabled;
  return enabled;
end;
$$;

revoke all on function public.two_factor_sync() from public, anon;
grant execute on function public.two_factor_sync() to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.audit_log (
  id           bigint generated always as identity primary key,
  actor_id     uuid references public.profiles (id) on delete set null,
  action       text not null,
  target_type  text not null,
  target_id    text,
  reason       text not null default '',
  details      jsonb not null default '{}'::jsonb,
  at           timestamptz not null default now(),

  constraint audit_log_action_length check (char_length(action) between 1 and 60),
  constraint audit_log_target_type_valid
    check (target_type in ('user', 'map', 'report', 'setting', 'share')),
  constraint audit_log_reason_length check (char_length(reason) <= 500)
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_target_idx on public.audit_log (target_type, target_id, at desc);

-- Sign-in attempts. Written by the auth-events Edge Function (service role); the IP address is
-- never stored, only a salted hash, and the country is approximate.
create table public.login_events (
  id        bigint generated always as identity primary key,
  user_id   uuid references public.profiles (id) on delete cascade,
  at        timestamptz not null default now(),
  success   boolean not null,
  method    text not null default 'password',
  device    text not null default '',
  country   text,
  ip_hash   text,

  constraint login_events_method_valid check (method in ('password', 'google', 'mfa', 'magic_link')),
  constraint login_events_device_length check (char_length(device) <= 200),
  constraint login_events_country_valid check (country is null or country ~ '^[A-Z]{2}$'),
  constraint login_events_ip_hash_length check (ip_hash is null or char_length(ip_hash) <= 128)
);
create index login_events_user_idx on public.login_events (user_id, at desc);
create index login_events_at_idx on public.login_events (at desc);

-- Accounts an admin marked for a closer look (from Login activity).
create table public.user_flags (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  reason      text not null default '',
  flagged_by  uuid references public.profiles (id) on delete set null,
  at          timestamptz not null default now(),

  constraint user_flags_reason_length check (char_length(reason) <= 500)
);

-- Limits and feature switches, edited on the admin System page. Everyone signed in may read
-- them (the app needs them); only admin_setting_set() writes.
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now(),

  constraint app_settings_key_valid check (key ~ '^(limits|features)\.[a-z_]{2,40}$'),
  constraint app_settings_value_type check (
    (key like 'limits.%' and jsonb_typeof(value) = 'number')
    or (key like 'features.%' and jsonb_typeof(value) = 'boolean'))
);

insert into public.app_settings (key, value) values
  ('limits.maps_per_day', '30'),
  ('limits.blocks_per_map', '5000'),
  ('limits.uploads_per_day', '20'),
  ('features.signups', 'true'),
  ('features.ai_cards', 'true'),
  ('features.public_links', 'true');

alter table public.audit_log enable row level security;
alter table public.login_events enable row level security;
alter table public.user_flags enable row level security;
alter table public.app_settings enable row level security;

revoke all on public.audit_log, public.login_events, public.user_flags, public.app_settings
  from anon, authenticated;
grant select on public.login_events, public.app_settings to authenticated;

-- People see their own sign-ins (Settings › Security); admins use admin_login_events().
create policy "login_events: read own" on public.login_events for select to authenticated
  using (user_id = (select auth.uid()));
create policy "app_settings: everyone signed in reads" on public.app_settings
  for select to authenticated using (true);
-- audit_log and user_flags: no policies; read only through admin functions.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.admin_log(
  p_action text, p_type text, p_target text, p_reason text, p_details jsonb default '{}'::jsonb)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, action, target_type, target_id, reason, details)
  values ((select auth.uid()), p_action, p_type, p_target, left(coalesce(p_reason, ''), 500),
          coalesce(p_details, '{}'::jsonb));
$$;

-- Actions on someone else need a reason the audit log can show.
create or replace function public.admin_reason(p_reason text)
returns text language plpgsql immutable set search_path = '' as $$
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'a reason is required' using errcode = 'MN400';
  end if;
  return left(btrim(p_reason), 500);
end;
$$;

-- ---------------------------------------------------------------------------
-- Overview
-- ---------------------------------------------------------------------------

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_require();
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'active_7d', (select count(distinct l.user_id) from public.login_events l
                  where l.success and l.at > now() - interval '7 days'),
    'studying_7d', (select count(distinct r.user_id) from public.review_logs r
                    where r.reviewed_at > now() - interval '7 days'),
    'suspended', (select count(*) from public.profiles p where p.status <> 'active'),
    'maps', (select count(*) from public.maps),
    'maps_7d', (select count(*) from public.maps m where m.created_at > now() - interval '7 days'),
    'blocks', (select count(*) from public.nodes n where n.level = 'block'),
    'reviews_7d', (select count(*) from public.review_logs r
                   where r.reviewed_at > now() - interval '7 days'),
    'public_links', (select count(*) from public.maps m where m.link_access <> 'off'),
    'open_reports', (select count(*) from public.reports r where r.status = 'open'),
    'source_bytes', (select coalesce(sum(pg_column_size(s.paragraphs)), 0) from public.sources s),
    'signups', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'count', d.n) order by d.day)
      from (select p.created_at::date as day, count(*) as n from public.profiles p
            where p.created_at > now() - interval '30 days' group by 1) d), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------

create or replace function public.admin_users(
  p_query text default '', p_status text default null, p_limit int default 50, p_offset int default 0)
returns table (
  id uuid, username text, name text, email text, role text, status text,
  two_factor_enabled boolean, flagged boolean, created_at timestamptz,
  last_login timestamptz, map_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  q text := lower(btrim(coalesce(p_query, '')));
begin
  perform public.admin_require();
  return query
    select p.id, p.username, p.name, u.email::text, p.role, p.status, p.two_factor_enabled,
           exists (select 1 from public.user_flags f where f.user_id = p.id),
           p.created_at,
           (select max(l.at) from public.login_events l where l.user_id = p.id and l.success),
           (select count(*) from public.maps m where m.owner_id = p.id)
    from public.profiles p
    left join auth.users u on u.id = p.id
    where (q = '' or p.username like '%' || q || '%' or lower(p.name) like '%' || q || '%'
           or lower(coalesce(u.email::text, '')) like '%' || q || '%')
      and (p_status is null or p.status = p_status)
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.admin_user_detail(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  prof public.profiles;
begin
  perform public.admin_require();
  select * into prof from public.profiles p where p.id = p_user;
  if prof.id is null then raise exception 'user not found' using errcode = 'MN404'; end if;
  return jsonb_build_object(
    'profile', jsonb_build_object(
      'id', prof.id, 'username', prof.username, 'name', prof.name, 'role', prof.role,
      'status', prof.status, 'two_factor_enabled', prof.two_factor_enabled,
      'created_at', prof.created_at,
      'email', (select u.email::text from auth.users u where u.id = prof.id),
      'flag', (select jsonb_build_object('reason', f.reason, 'at', f.at)
               from public.user_flags f where f.user_id = prof.id)),
    'maps', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title, 'type', m.type,
        'link_access', m.link_access, 'created_at', m.created_at, 'updated_at', m.updated_at)
        order by m.updated_at desc)
      from public.maps m where m.owner_id = prof.id), '[]'::jsonb),
    'logins', coalesce((
      select jsonb_agg(jsonb_build_object('at', l.at, 'success', l.success, 'method', l.method,
        'device', l.device, 'country', l.country) order by l.at desc)
      from (select * from public.login_events l where l.user_id = prof.id
            order by l.at desc limit 20) l), '[]'::jsonb),
    'shares', coalesce((
      select jsonb_agg(jsonb_build_object('map_id', e.map_id, 'action', e.action, 'at', e.at)
        order by e.at desc)
      from (select * from public.share_events e where e.actor_id = prof.id
            order by e.at desc limit 20) e), '[]'::jsonb),
    'reports_made', (select count(*) from public.reports r where r.reporter_id = prof.id),
    'reports_against', (select count(*) from public.reports r
                        join public.maps m on m.id = r.map_id where m.owner_id = prof.id)
  );
end;
$$;

-- active / suspended / banned. Never one's own account; reactivating also clears a flag.
create or replace function public.admin_set_user_status(p_user uuid, p_status text, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  why text;
  before text;
begin
  perform public.admin_require();
  why := public.admin_reason(p_reason);
  if p_status not in ('active', 'suspended', 'banned') then
    raise exception 'status must be active, suspended or banned' using errcode = 'MN400';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'admins cannot change their own status' using errcode = '42501';
  end if;
  select p.status into before from public.profiles p where p.id = p_user;
  if before is null then raise exception 'user not found' using errcode = 'MN404'; end if;
  update public.profiles p set status = p_status where p.id = p_user;
  if p_status = 'active' then delete from public.user_flags f where f.user_id = p_user; end if;
  perform public.admin_log('user.' || p_status, 'user', p_user::text, why,
                           jsonb_build_object('before', before));
end;
$$;

create or replace function public.admin_flag_user(p_user uuid, p_reason text, p_flag boolean default true)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  why text;
begin
  perform public.admin_require();
  why := public.admin_reason(p_reason);
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'user not found' using errcode = 'MN404';
  end if;
  if p_flag then
    insert into public.user_flags (user_id, reason, flagged_by) values (p_user, why, (select auth.uid()))
    on conflict (user_id) do update set reason = excluded.reason, flagged_by = excluded.flagged_by, at = now();
  else
    delete from public.user_flags f where f.user_id = p_user;
  end if;
  perform public.admin_log(case when p_flag then 'user.flag' else 'user.unflag' end,
                           'user', p_user::text, why);
end;
$$;

-- ---------------------------------------------------------------------------
-- Maps and sharing
-- ---------------------------------------------------------------------------

create or replace function public.admin_maps(
  p_query text default '', p_shared_only boolean default false, p_limit int default 50, p_offset int default 0)
returns table (
  id uuid, title text, type text, owner_id uuid, owner_username text, blocks bigint,
  members bigint, pending_invites bigint, link_access text, link_expires_at timestamptz,
  open_reports bigint, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  q text := lower(btrim(coalesce(p_query, '')));
begin
  perform public.admin_require();
  return query
    select m.id, m.title, m.type, m.owner_id, p.username,
           (select count(*) from public.nodes n where n.map_id = m.id and n.level = 'block'),
           (select count(*) from public.map_members mm where mm.map_id = m.id),
           (select count(*) from public.map_invites i where i.map_id = m.id and i.status = 'pending'),
           m.link_access, m.link_expires_at,
           (select count(*) from public.reports r where r.map_id = m.id and r.status = 'open'),
           m.created_at, m.updated_at
    from public.maps m
    join public.profiles p on p.id = m.owner_id
    where (q = '' or lower(m.title) like '%' || q || '%' or p.username like '%' || q || '%')
      and (not coalesce(p_shared_only, false) or m.link_access <> 'off'
           or exists (select 1 from public.map_members mm where mm.map_id = m.id))
    order by m.updated_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Map content for moderation. Always written to the audit log, with the reason given.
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
      from public.relations r where r.map_id = p_map and r.status = 'accepted'), '[]'::jsonb)
  );
end;
$$;

-- Turns the share link off and makes the old address stop working.
create or replace function public.admin_link_takedown(p_map uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  why text;
  before text;
begin
  perform public.admin_require();
  why := public.admin_reason(p_reason);
  select m.link_access into before from public.maps m where m.id = p_map;
  if before is null then raise exception 'map not found' using errcode = 'MN404'; end if;
  update public.maps m set link_access = 'off', link_token = public.share_new_token()
  where m.id = p_map;
  perform public.admin_log('map.link_takedown', 'map', p_map::text, why,
                           jsonb_build_object('before', before));
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------

create or replace function public.admin_reports(p_status text default 'open', p_limit int default 100)
returns table (
  id uuid, map_id uuid, map_title text, owner_id uuid, owner_username text,
  reporter_username text, reason text, details text, status text, outcome text,
  handled_by_username text, created_at timestamptz, resolved_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_require();
  return query
    select r.id, r.map_id, m.title, m.owner_id, o.username, rp.username, r.reason, r.details,
           r.status, r.outcome, h.username, r.created_at, r.resolved_at
    from public.reports r
    join public.maps m on m.id = r.map_id
    join public.profiles o on o.id = m.owner_id
    join public.profiles rp on rp.id = r.reporter_id
    left join public.profiles h on h.id = r.handled_by
    where p_status is null or r.status = p_status
    order by r.created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

-- Resolves a report: nothing else, take the link down, or also suspend the map's owner.
create or replace function public.admin_report_resolve(p_report uuid, p_action text, p_outcome text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  why text;
  rep public.reports;
  owner uuid;
begin
  perform public.admin_require();
  why := public.admin_reason(p_outcome);
  if p_action not in ('none', 'takedown', 'suspend') then
    raise exception 'action must be none, takedown or suspend' using errcode = 'MN400';
  end if;
  select * into rep from public.reports r where r.id = p_report;
  if rep.id is null then raise exception 'report not found' using errcode = 'MN404'; end if;
  if rep.status <> 'open' then raise exception 'report already resolved' using errcode = 'MN400'; end if;
  update public.reports r set status = 'resolved', outcome = why, handled_by = (select auth.uid()),
                              resolved_at = now()
  where r.id = p_report;
  perform public.admin_log('report.resolve', 'report', p_report::text, why,
                           jsonb_build_object('action', p_action, 'map_id', rep.map_id));
  if p_action in ('takedown', 'suspend') then
    perform public.admin_link_takedown(rep.map_id, why);
  end if;
  if p_action = 'suspend' then
    select m.owner_id into owner from public.maps m where m.id = rep.map_id;
    if owner <> (select auth.uid()) then
      perform public.admin_set_user_status(owner, 'suspended', why);
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Login activity, AI jobs, audit log, settings
-- ---------------------------------------------------------------------------

create or replace function public.admin_login_events(
  p_user uuid default null, p_failed_only boolean default false, p_limit int default 100,
  p_before bigint default null)
returns table (
  id bigint, user_id uuid, username text, at timestamptz, success boolean, method text,
  device text, country text, flagged boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_require();
  return query
    select l.id, l.user_id, p.username, l.at, l.success, l.method, l.device, l.country,
           exists (select 1 from public.user_flags f where f.user_id = l.user_id)
    from public.login_events l
    left join public.profiles p on p.id = l.user_id
    where (p_user is null or l.user_id = p_user)
      and (not coalesce(p_failed_only, false) or not l.success)
      and (p_before is null or l.id < p_before)
    order by l.id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

-- Success and failure by provider, model and prompt version (never keys or content).
create or replace function public.admin_ai_jobs(p_days int default 30)
returns table (
  provider text, model text, prompt_version text, pass text, total bigint, done bigint,
  failed bigint, avg_ms integer, tokens_in bigint, tokens_out bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_require();
  return query
    select j.provider, j.model, j.prompt_version, j.pass, count(*),
           count(*) filter (where j.status = 'done'), count(*) filter (where j.status = 'failed'),
           avg(j.duration_ms)::integer, coalesce(sum(j.tokens_in), 0)::bigint,
           coalesce(sum(j.tokens_out), 0)::bigint
    from public.ai_jobs j
    where j.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 400))
    group by 1, 2, 3, 4
    order by count(*) desc;
end;
$$;

create or replace function public.admin_audit(p_limit int default 100, p_before bigint default null)
returns table (
  id bigint, at timestamptz, actor_id uuid, actor_username text, action text,
  target_type text, target_id text, reason text, details jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_require();
  return query
    select a.id, a.at, a.actor_id, p.username, a.action, a.target_type, a.target_id, a.reason, a.details
    from public.audit_log a
    left join public.profiles p on p.id = a.actor_id
    where p_before is null or a.id < p_before
    order by a.id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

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
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on function
  public.admin_ok(), public.admin_require(), public.admin_log(text, text, text, text, jsonb),
  public.admin_reason(text), public.admin_overview(), public.admin_users(text, text, int, int),
  public.admin_user_detail(uuid), public.admin_set_user_status(uuid, text, text),
  public.admin_flag_user(uuid, text, boolean), public.admin_maps(text, boolean, int, int),
  public.admin_map_content(uuid, text), public.admin_link_takedown(uuid, text),
  public.admin_reports(text, int), public.admin_report_resolve(uuid, text, text),
  public.admin_login_events(uuid, boolean, int, bigint), public.admin_ai_jobs(int),
  public.admin_audit(int, bigint), public.admin_setting_set(text, jsonb, text)
  from public, anon, authenticated;

grant execute on function
  public.admin_ok(), public.admin_overview(), public.admin_users(text, text, int, int),
  public.admin_user_detail(uuid), public.admin_set_user_status(uuid, text, text),
  public.admin_flag_user(uuid, text, boolean), public.admin_maps(text, boolean, int, int),
  public.admin_map_content(uuid, text), public.admin_link_takedown(uuid, text),
  public.admin_reports(text, int), public.admin_report_resolve(uuid, text, text),
  public.admin_login_events(uuid, boolean, int, bigint), public.admin_ai_jobs(int),
  public.admin_audit(int, bigint), public.admin_setting_set(text, jsonb, text)
  to authenticated;


-- =====================================================================
-- Step 13 of 14: 20261101100000_limits_and_logins.sql
-- =====================================================================
-- Phase 7.4 · limits and sign-in records (docs/security.md › Rate limiting, Authentication).
--
-- Limits come from app_settings (migration 12), so admins change them on the System page
-- without a deploy. They are enforced here, in the database, whatever the app does.
--
-- After applying (docs/migrations.md #13):
--   Supabase › Authentication › Hooks › "Password verification attempt" → Postgres function
--   public.hook_password_attempt  (records failed password sign-ins in login_events)
--   and deploy the log-signin Edge Function (successful sign-ins, with device and country).
--
-- Error codes: MN429 limit reached · MN403 switched off by an admin

-- ---------------------------------------------------------------------------
-- Reading settings
-- ---------------------------------------------------------------------------

create or replace function public.setting_number(p_key text, p_default numeric)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::numeric from public.app_settings s
                   where s.key = p_key and jsonb_typeof(s.value) = 'number'), p_default);
$$;

create or replace function public.setting_on(p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::boolean from public.app_settings s
                   where s.key = p_key and jsonb_typeof(s.value) = 'boolean'), true);
$$;

-- ---------------------------------------------------------------------------
-- Limits on maps, blocks and uploads
-- ---------------------------------------------------------------------------

-- New maps per person per day (copies count too).
create or replace function public.limit_maps()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cap numeric := public.setting_number('limits.maps_per_day', 30);
begin
  if (select count(*) from public.maps m
      where m.owner_id = new.owner_id and m.created_at > now() - interval '1 day') >= cap then
    raise exception 'daily map limit reached' using errcode = 'MN429';
  end if;
  return new;
end;
$$;

create trigger maps_limit before insert on public.maps
  for each row execute function public.limit_maps();

-- Nodes per map. Saving re-sends existing rows (upsert), so only new rows count.
create or replace function public.limit_nodes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cap numeric := public.setting_number('limits.blocks_per_map', 5000);
begin
  if exists (select 1 from public.nodes n where n.id = new.id) then return new; end if;
  if (select count(*) from public.nodes n where n.map_id = new.map_id) >= cap then
    raise exception 'block limit for this map reached' using errcode = 'MN429';
  end if;
  return new;
end;
$$;

create trigger nodes_limit before insert on public.nodes
  for each row execute function public.limit_nodes();

-- Uploaded books and photo sets per person per day: one upload is one file (its hash), however
-- many chapters it has.
create or replace function public.limit_uploads()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cap numeric := public.setting_number('limits.uploads_per_day', 20);
begin
  if new.kind not in ('pdf', 'images') or new.file_hash is null then return new; end if;
  if exists (select 1 from public.sources s
             where s.created_by = new.created_by and s.file_hash = new.file_hash
               and s.created_at > now() - interval '1 day') then
    return new; -- another chapter of the same upload
  end if;
  if (select count(distinct s.file_hash) from public.sources s
      where s.created_by = new.created_by and s.kind in ('pdf', 'images')
        and s.created_at > now() - interval '1 day') >= cap then
    raise exception 'daily upload limit reached' using errcode = 'MN429';
  end if;
  return new;
end;
$$;

create trigger sources_limit before insert on public.sources
  for each row execute function public.limit_uploads();

-- ---------------------------------------------------------------------------
-- Feature switches
-- ---------------------------------------------------------------------------

-- New share links can be switched off (existing ones keep working; admins take those down).
create or replace function public.switch_public_links()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.link_access <> 'off' and old.link_access = 'off' and not public.setting_on('features.public_links') then
    raise exception 'new share links are switched off' using errcode = 'MN403';
  end if;
  return new;
end;
$$;

create trigger maps_public_links before update of link_access on public.maps
  for each row execute function public.switch_public_links();

-- Sign-ups can be closed (existing accounts still sign in).
create or replace function public.switch_signups()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.setting_on('features.signups') then
    raise exception 'sign-ups are closed' using errcode = 'MN403';
  end if;
  return new;
end;
$$;

create trigger before_auth_user_created before insert on auth.users
  for each row execute function public.switch_signups();

-- ---------------------------------------------------------------------------
-- Rate counters (for Edge Functions; docs/security.md)
-- ---------------------------------------------------------------------------

create table public.rate_limits (
  key           text not null,
  window_start  timestamptz not null,
  count         integer not null default 0,

  primary key (key, window_start),
  constraint rate_limits_key_length check (char_length(key) between 1 and 200)
);

alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;
-- No policies: only the service role (Edge Functions) uses it, through rate_hit().

-- Counts one hit for `key` in the current window; false when the limit is already reached.
create or replace function public.rate_hit(p_key text, p_max integer, p_window interval)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / extract(epoch from p_window))
                                * extract(epoch from p_window));
  n integer;
begin
  insert into public.rate_limits (key, window_start, count) values (p_key, w, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into n;
  delete from public.rate_limits r where r.window_start < now() - interval '2 days';
  return n <= p_max;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sign-in records
-- ---------------------------------------------------------------------------

-- Supabase Auth hook "Password verification attempt": records failed attempts. Successful
-- sign-ins (password and Google) are recorded by the log-signin Edge Function, which also knows
-- the device and the country. Never blocks a sign-in (Supabase's own limits do that).
create or replace function public.hook_password_attempt(event jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid;
begin
  -- Inside the block, so a malformed event is caught below instead of failing the sign-in.
  uid := nullif(event ->> 'user_id', '')::uuid;
  if coalesce((event ->> 'valid')::boolean, false) = false
     and exists (select 1 from public.profiles p where p.id = uid) then
    insert into public.login_events (user_id, success, method) values (uid, false, 'password');
  end if;
  return jsonb_build_object('decision', 'continue');
exception when others then
  return jsonb_build_object('decision', 'continue');
end;
$$;

-- Records a successful sign-in for the caller's own account (the log-signin Edge Function calls
-- it with the user's token; device, country and IP hash come from the request there).
create or replace function public.log_signin(
  p_method text, p_device text, p_country text, p_ip_hash text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then raise exception 'sign in first' using errcode = '42501'; end if;
  -- At most one record per account per minute (a reload is not a new sign-in).
  if exists (select 1 from public.login_events l
             where l.user_id = me and l.success and l.at > now() - interval '1 minute') then
    return;
  end if;
  insert into public.login_events (user_id, success, method, device, country, ip_hash)
  values (me,
          true,
          case when p_method in ('password', 'google', 'mfa', 'magic_link') then p_method else 'password' end,
          left(coalesce(p_device, ''), 200),
          case when upper(p_country) ~ '^[A-Z]{2}$' then upper(p_country) end,
          left(p_ip_hash, 128));
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on function
  public.setting_number(text, numeric), public.setting_on(text), public.limit_maps(),
  public.limit_nodes(), public.limit_uploads(), public.switch_public_links(),
  public.switch_signups(), public.rate_hit(text, integer, interval),
  public.hook_password_attempt(jsonb), public.log_signin(text, text, text, text)
  from public, anon, authenticated;

grant execute on function public.setting_on(text) to authenticated;
grant execute on function public.log_signin(text, text, text, text) to authenticated;
grant execute on function public.rate_hit(text, integer, interval) to service_role;

-- The Auth server calls the hook as supabase_auth_admin (SECURITY DEFINER does the writing).
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_password_attempt(jsonb) to supabase_auth_admin;


-- =====================================================================
-- Step 14 of 14: 20261101110000_client_errors.sql
-- =====================================================================
-- Phase 7.6 · error monitoring (decided 2026-10-31: MyNota's own table, no third-party service).
--
-- The app scrubs every report in the browser first (src/lib/errors/scrub.ts: no AI keys, no
-- tokens, no map content, no emails); this table only ever receives the scrubbed text. Reports
-- are kept 30 days and read only by admins (Admin › Errors).
--
-- Error codes: MN400 invalid input

create table public.client_errors (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  user_id      uuid references public.profiles (id) on delete set null,
  kind         text not null,
  message      text not null,
  stack        text not null default '',
  route        text not null default '',
  app_version  text not null default '',
  browser      text not null default '',

  constraint client_errors_kind_valid check (kind in ('error', 'rejection', 'render')),
  constraint client_errors_message_length check (char_length(message) between 1 and 300),
  constraint client_errors_stack_length check (char_length(stack) <= 2000),
  constraint client_errors_route_length check (char_length(route) <= 200),
  constraint client_errors_version_length check (char_length(app_version) <= 40),
  constraint client_errors_browser_length check (char_length(browser) <= 60)
);
create index client_errors_at_idx on public.client_errors (at desc);

alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;
-- No policies: written by report_client_error(), read by admin_client_errors().

-- Saves one scrubbed report. Signed-in people: 30 an hour each; visitors (share-link pages):
-- 300 an hour together. Old reports are removed as new ones arrive.
create or replace function public.report_client_error(
  p_kind text, p_message text, p_stack text, p_route text, p_version text, p_browser text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if p_kind not in ('error', 'rejection', 'render') or char_length(coalesce(p_message, '')) not between 1 and 300 then
    raise exception 'invalid report' using errcode = 'MN400';
  end if;
  if not public.rate_hit(coalesce('errors:' || me::text, 'errors:anon'),
                         case when me is null then 300 else 30 end, interval '1 hour') then
    return; -- quietly dropped: a loop must not fill the table
  end if;
  insert into public.client_errors (user_id, kind, message, stack, route, app_version, browser)
  values (me, p_kind, p_message, left(coalesce(p_stack, ''), 2000), left(coalesce(p_route, ''), 200),
          left(coalesce(p_version, ''), 40), left(coalesce(p_browser, ''), 60));
  if random() < 0.02 then
    delete from public.client_errors e where e.at < now() - interval '30 days';
  end if;
end;
$$;

-- Admin › Errors: reports grouped by message, newest first.
create or replace function public.admin_client_errors(p_days int default 7)
returns table (
  message text, kind text, count bigint, people bigint, first_at timestamptz,
  last_at timestamptz, route text, stack text, browser text, app_version text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_require();
  return query
    select e.message, min(e.kind), count(*), count(distinct e.user_id), min(e.at), max(e.at),
           (array_agg(e.route order by e.at desc))[1],
           (array_agg(e.stack order by e.at desc))[1],
           (array_agg(e.browser order by e.at desc))[1],
           (array_agg(e.app_version order by e.at desc))[1]
    from public.client_errors e
    where e.at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 30))
    group by e.message
    order by max(e.at) desc
    limit 200;
end;
$$;

revoke all on function public.report_client_error(text, text, text, text, text, text),
  public.admin_client_errors(int) from public, anon, authenticated;
grant execute on function public.report_client_error(text, text, text, text, text, text)
  to anon, authenticated;
grant execute on function public.admin_client_errors(int) to authenticated;

