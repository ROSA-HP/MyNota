-- Page references & backlinks for Pages editor core (Prompt 2).
-- Readable by everyone on the map; writable by owner and editors (map_role()).

create table public.page_refs (
  map_id      uuid not null references public.maps (id) on delete cascade,
  page_id     uuid not null references public.pages (id) on delete cascade,
  target_kind text not null,
  target_id   uuid not null,
  target_uid  text not null default '',

  constraint page_refs_target_kind_valid check (target_kind in ('page', 'heading', 'node')),
  constraint page_refs_target_uid_length check (char_length(target_uid) <= 120),
  constraint page_refs_pkey primary key (map_id, page_id, target_kind, target_id, target_uid)
);

create index page_refs_target_idx
  on public.page_refs (map_id, target_kind, target_id, target_uid);
create index page_refs_page_idx
  on public.page_refs (page_id);

-- ---------------------------------------------------------------------------
-- Privileges and Row Level Security (same rules as public.pages)
-- ---------------------------------------------------------------------------

alter table public.page_refs enable row level security;

revoke all on public.page_refs from anon, authenticated;
grant select, insert, update, delete on public.page_refs to authenticated;

create policy "page_refs: everyone on the map reads" on public.page_refs for select to authenticated
  using (public.map_role(map_id) is not null);
create policy "page_refs: owner and editors add" on public.page_refs for insert to authenticated
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "page_refs: owner and editors change" on public.page_refs for update to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'))
  with check (public.map_role(map_id) in ('owner', 'editor'));
create policy "page_refs: owner and editors delete" on public.page_refs for delete to authenticated
  using (public.map_role(map_id) in ('owner', 'editor'));

-- ---------------------------------------------------------------------------
-- Backlinks RPC (SECURITY INVOKER — respects RLS on page_refs & pages)
-- ---------------------------------------------------------------------------

create or replace function public.page_backlinks(
  p_map  uuid,
  p_kind text,
  p_id   uuid,
  p_uid  text default ''
)
returns table (
  page_id    uuid,
  page_title text,
  page_icon  text,
  snippet    text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    p.id as page_id,
    p.title as page_title,
    p.icon as page_icon,
    coalesce(
      (
        select left(line, 240)
        from unnest(string_to_array(p.body_text, E'\n')) as line
        where char_length(trim(line)) > 0
        limit 1
      ),
      ''
    ) as snippet
  from public.page_refs r
  join public.pages p on p.id = r.page_id and p.map_id = r.map_id
  where r.map_id = p_map
    and r.target_kind = p_kind
    and r.target_id = p_id
    and (coalesce(p_uid, '') = '' or r.target_uid = p_uid)
  order by p.updated_at desc, p.id;
$$;

grant execute on function public.page_backlinks(uuid, text, uuid, text) to authenticated;
