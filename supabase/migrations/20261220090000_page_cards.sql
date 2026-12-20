-- MyNota · Prompt 8 · flashcards from pages
--
-- Extends public.cards with nullable page_id and anchor columns so flashcards
-- can be generated from page lines/equations/tables and jump straight back to
-- /maps/:mapId/pages/:pageId#<anchor>.
--
-- Keeps existing RLS (cards readable by map members, writable by owner/editor)
-- and ensures page_id belongs to the same map_id via cards_guard().

alter table public.cards
  add column if not exists page_id uuid references public.pages (id) on delete cascade,
  add column if not exists anchor text;

create index if not exists cards_page_anchor_idx
  on public.cards (page_id, anchor)
  where page_id is not null;

create unique index if not exists cards_page_made_once
  on public.cards (page_id, source_key)
  where page_id is not null and source_key is not null;

alter table public.cards
  drop constraint if exists cards_anchor_length;
alter table public.cards
  add constraint cards_anchor_length check (anchor is null or char_length(anchor) <= 120);

alter table public.cards
  drop constraint if exists cards_single_owner_source;
alter table public.cards
  add constraint cards_single_owner_source check (
    not (node_id is not null and page_id is not null)
  );

-- Update cards_guard to also enforce that page_id belongs to the card's map_id.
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
  if new.page_id is not null and not exists (
    select 1 from public.pages p where p.id = new.page_id and p.map_id = new.map_id
  ) then
    raise exception 'page belongs to another map' using errcode = '23503';
  end if;
  return null;
end;
$$;
