import type { LessonRow, MapRow, SubjectRow } from '@/lib/database.types'
import { lessonsFrom } from '@/lib/lessons'
import { supabase } from '@/lib/supabase'

const LESSON_COLUMNS =
  'id, map_id, map_title, subject_id, subject_name, parent_id, kind, title, icon, word_count, sort_order, created_at, updated_at'
const PAGE_LIST_COLUMNS =
  'id, map_id, parent_id, sort_order, kind, title, icon, word_count, created_by, updated_by, created_at, updated_at'
const MAX_LESSONS = 1000

/**
 * Every lesson (written page or board) the student can open, newest first. Reads the view
 * `lessons`; a database without it yet (migration not applied) gets the same list from `pages`.
 */
export async function fetchLessons(maps: MapRow[], subjects: SubjectRow[]): Promise<LessonRow[]> {
  const view = await supabase
    .from('lessons')
    .select(LESSON_COLUMNS)
    .order('updated_at', { ascending: false })
    .limit(MAX_LESSONS)
  if (!view.error) return view.data as unknown as LessonRow[]
  for (const columns of [`${PAGE_LIST_COLUMNS}, deleted_at`, PAGE_LIST_COLUMNS]) {
    const pages = await supabase
      .from('pages')
      .select(columns)
      .order('updated_at', { ascending: false })
      .limit(MAX_LESSONS)
    if (!pages.error)
      return lessonsFrom(pages.data as unknown as Parameters<typeof lessonsFrom>[0], maps, subjects)
  }
  return []
}

/** Opens a map's pages and starts a new one with this title there. */
export const newLessonPath = (mapId: string, title: string) =>
  `/maps/${mapId}/pages?new=${encodeURIComponent(title)}`
