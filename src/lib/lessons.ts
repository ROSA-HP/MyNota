import type { LessonRow, MapRow, PageRow, SubjectRow } from '@/lib/database.types'

/** The same rows as the database view `lessons`: written pages under their map and subject. */
export function lessonsFrom(
  pages: Array<Omit<PageRow, 'settings' | 'outline' | 'body_text' | 'content_json'>>,
  maps: Array<Pick<MapRow, 'id' | 'title' | 'subject_id'>>,
  subjects: Array<Pick<SubjectRow, 'id' | 'name'>>,
): LessonRow[] {
  const mapById = new Map(maps.map((m) => [m.id, m]))
  const nameById = new Map(subjects.map((s) => [s.id, s.name]))
  return pages.flatMap((p) => {
    const map = mapById.get(p.map_id)
    if (!map || p.kind === 'folder' || p.deleted_at) return []
    return [
      {
        id: p.id,
        map_id: p.map_id,
        map_title: map.title,
        subject_id: map.subject_id,
        subject_name: (map.subject_id && nameById.get(map.subject_id)) || null,
        parent_id: p.parent_id,
        kind: p.kind,
        title: p.title,
        icon: p.icon,
        word_count: p.word_count,
        sort_order: p.sort_order,
        created_at: p.created_at,
        updated_at: p.updated_at,
      },
    ]
  })
}
