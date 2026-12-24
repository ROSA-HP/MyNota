-- MyNota: which migrations are applied in this database?
-- Paste into Supabase › SQL Editor and press Run. Read only: it changes nothing.
-- Every row should say "applied". Apply the missing ones in order (see docs/migrations.md).
select step, file, case when applied then 'applied' else 'MISSING' end as status
from (values
  (1,  '20261030120000_profiles.sql',              to_regclass('public.profiles') is not null),
  (2,  '20261030120100_subjects.sql',              to_regclass('public.subjects') is not null),
  (3,  '20261030120200_maps.sql',                  to_regclass('public.maps') is not null),
  (4,  '20261030130000_map_content.sql',           to_regclass('public.nodes') is not null),
  (5,  '20261030140000_sources_files.sql',         exists (select 1 from information_schema.columns
                                                     where table_schema = 'public' and table_name = 'sources'
                                                       and column_name = 'file_hash')),
  (6,  '20261031100000_suggestions_and_stats.sql', to_regprocedure('public.map_stats(uuid[])') is not null),
  (7,  '20261031120000_flashcards.sql',            to_regclass('public.cards') is not null),
  (8,  '20261031130000_review_undo.sql',           exists (select 1 from pg_policies
                                                     where tablename = 'review_logs'
                                                       and policyname = 'review_logs: undo own recent')),
  (9,  '20261031150000_search.sql',                to_regprocedure('public.search_all(text, integer)') is not null),
  (10, '20261031170000_sharing.sql',               to_regclass('public.map_invites') is not null),
  (11, '20261031190000_live_docs.sql',             to_regclass('public.map_docs') is not null),
  (12, '20261101090000_admin.sql',                 to_regclass('public.audit_log') is not null),
  (13, '20261101100000_limits_and_logins.sql',     to_regclass('public.rate_limits') is not null),
  (14, '20261101110000_client_errors.sql',         to_regclass('public.client_errors') is not null),
  (15, '20261104090000_admin_import_map.sql',      to_regprocedure('public.admin_import_map(uuid, text, text, text[], jsonb, jsonb, jsonb, jsonb)') is not null),
  (16, '20261105090000_pages.sql',                   to_regclass('public.pages') is not null),
  (17, '20261106090000_page_refs.sql',               to_regclass('public.page_refs') is not null),
  (18, '20261107090000_page_refs_equation.sql',      exists (select 1 from pg_constraint
                                                     where conname = 'page_refs_target_kind_valid'
                                                       and pg_get_constraintdef(oid) like '%equation%')),
  (19, '20261220090000_page_cards.sql',              exists (select 1 from information_schema.columns
                                                     where table_schema = 'public' and table_name = 'cards'
                                                       and column_name = 'page_id')),
  (20, '20261221090000_pages_bridge_templates.sql',  to_regclass('public.page_node_links') is not null),
  (21, '20261222090000_pages_search_admin_feature.sql', exists (select 1 from pg_proc
                                                     where proname = 'search_all' and prosrc like '%pages%')),
  (22, '20261223090000_pages_soft_delete.sql',       exists (select 1 from information_schema.columns
                                                     where table_schema = 'public' and table_name = 'pages'
                                                       and column_name = 'deleted_at')),
  (23, '20261224090000_pages_board.sql',             exists (select 1 from information_schema.columns
                                                     where table_schema = 'public' and table_name = 'pages'
                                                       and column_name = 'board_json')),
  (24, '20261224100000_page_media.sql',              to_regclass('public.page_media') is not null),
  (25, '20261224120000_lessons.sql',                 to_regclass('public.lessons') is not null)
) as m (step, file, applied)
order by step;
