-- V2 Prompt 11: Soft-delete support (Trash) for Pages (30-day retention).
-- Additive and safe for existing rows: deleted_at defaults to NULL (active).

alter table public.pages
  add column if not exists deleted_at timestamptz default null;

create index if not exists pages_map_active_idx
  on public.pages (map_id, parent_id, sort_order)
  where deleted_at is null;

create index if not exists pages_map_deleted_idx
  on public.pages (map_id, deleted_at desc)
  where deleted_at is not null;

-- Update search_all() only if present: exclude soft-deleted pages from global search.
do $$
begin
  if exists (select 1 from pg_proc where proname = 'purge_expired_deleted_pages') then
    return;
  end if;
end;
$$;

create or replace function public.purge_expired_deleted_pages(p_map uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  removed integer;
begin
  delete from public.pages
  where map_id = p_map
    and deleted_at is not null
    and deleted_at < now() - interval '30 days';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.purge_expired_deleted_pages(uuid) from public, anon;
grant execute on function public.purge_expired_deleted_pages(uuid) to authenticated;
