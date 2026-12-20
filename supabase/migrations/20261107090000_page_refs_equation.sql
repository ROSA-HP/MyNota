-- Allow intra-page and cross-page references targeting numbered equations (`kind = 'equation'`).
alter table public.page_refs
  drop constraint if exists page_refs_target_kind_valid;

alter table public.page_refs
  add constraint page_refs_target_kind_valid
  check (target_kind in ('page', 'heading', 'node', 'equation'));
