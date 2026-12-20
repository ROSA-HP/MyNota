-- Prompt 9: Page <-> Map bridge links and custom page templates.
-- Note: NEVER alters public.nodes (Prompt 9 rule: separate page_node_links table).

-- ---------------------------------------------------------------------------
-- page_node_links (links a page or a block/heading uid on a page to a map node)
-- ---------------------------------------------------------------------------

create table public.page_node_links (
  map_id      uuid not null references public.maps (id) on delete cascade,
  page_id     uuid not null references public.pages (id) on delete cascade,
  page_uid    text not null default '',
  node_id     uuid not null references public.nodes (id) on delete cascade,
  created_at  timestamptz not null default now(),

  primary key (page_id, page_uid, node_id),
  constraint page_node_links_uid_len check (char_length(page_uid) <= 64)
);

create index page_node_links_node_idx on public.page_node_links (map_id, node_id);
create index page_node_links_map_page_idx on public.page_node_links (map_id, page_id);

alter table public.page_node_links enable row level security;

revoke all on public.page_node_links from anon, authenticated;
grant select, insert, update, delete on public.page_node_links to authenticated;

create policy "page_node_links: members read"
  on public.page_node_links for select to authenticated
  using (public.map_role(map_id) is not null);

create policy "page_node_links: editors insert"
  on public.page_node_links for insert to authenticated
  with check (public.map_role(map_id) in ('owner', 'editor'));

create policy "page_node_links: editors update"
  on public.page_node_links for update to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'))
  with check (public.map_role(map_id) in ('owner', 'editor'));

create policy "page_node_links: editors delete"
  on public.page_node_links for delete to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'));

-- ---------------------------------------------------------------------------
-- page_templates (personal saved templates owned by one user)
-- ---------------------------------------------------------------------------

create table public.page_templates (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title        text not null,
  category     text not null default 'custom',
  settings     jsonb not null default '{}'::jsonb,
  content_json jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  constraint page_templates_title_len check (char_length(btrim(title)) between 1 and 120),
  constraint page_templates_cat_len check (char_length(btrim(category)) between 1 and 40),
  constraint page_templates_settings_shape check (
    jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 4096
  ),
  constraint page_templates_content_shape check (
    jsonb_typeof(content_json) = 'object' and pg_column_size(content_json) <= 1048576
  )
);

create index page_templates_owner_idx on public.page_templates (owner_id, updated_at desc);

create trigger page_templates_set_updated_at
  before update on public.page_templates
  for each row execute function public.set_updated_at();

alter table public.page_templates enable row level security;

revoke all on public.page_templates from anon, authenticated;
grant select, insert, update, delete on public.page_templates to authenticated;

create policy "page_templates: owner reads"
  on public.page_templates for select to authenticated
  using (owner_id = (select auth.uid()) and public.is_active_user());

create policy "page_templates: owner adds"
  on public.page_templates for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.is_active_user());

create policy "page_templates: owner changes"
  on public.page_templates for update to authenticated
  using (owner_id = (select auth.uid()) and public.is_active_user())
  with check (owner_id = (select auth.uid()) and public.is_active_user());

create policy "page_templates: owner deletes"
  on public.page_templates for delete to authenticated
  using (owner_id = (select auth.uid()) and public.is_active_user());
