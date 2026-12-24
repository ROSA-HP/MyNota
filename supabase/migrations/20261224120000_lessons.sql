-- Library: subject > lessons and mind maps.
--
-- A page always belonged to a map, and only the map knew its subject. `lessons` puts every written
-- page directly under its subject, with the subject's and the map's name. It is a view, not a
-- copied column: moving a map to another subject, renaming either one or deleting a subject moves
-- its lessons at once, and nothing can get out of step.
--
-- security_invoker: the reader's own row level security on pages, maps and subjects applies.
-- People a map is shared with see its lessons, but not the owner's subject name.

create view public.lessons with (security_invoker = true) as
  select p.id,
         p.map_id,
         m.title as map_title,
         m.subject_id,
         s.name as subject_name,
         p.parent_id,
         p.kind,
         p.title,
         p.icon,
         p.word_count,
         p.sort_order,
         p.created_at,
         p.updated_at
    from public.pages p
    join public.maps m on m.id = p.map_id
    left join public.subjects s on s.id = m.subject_id
   where p.deleted_at is null
     and p.kind <> 'folder';

comment on view public.lessons is 'Written pages and boards under their subject (through the map they belong to).';

revoke all on public.lessons from anon, authenticated;
grant select on public.lessons to authenticated;

-- "The latest lessons" is what the library asks for.
create index pages_lessons_idx on public.pages (updated_at desc)
  where deleted_at is null and kind <> 'folder';
