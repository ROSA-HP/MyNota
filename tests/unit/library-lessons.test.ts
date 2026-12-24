import { describe, expect, it } from 'vitest'
import { lessonsFrom } from '@/lib/lessons'

const page = (id: string, map_id: string, extra = {}) => ({
  id,
  map_id,
  parent_id: null,
  sort_order: 0,
  kind: 'page' as const,
  title: id,
  icon: null,
  word_count: 0,
  created_by: null,
  updated_by: null,
  created_at: '2026-12-01',
  updated_at: '2026-12-02',
  ...extra,
})
const maps = [
  { id: 'optics', title: 'Optics', subject_id: 'physics' },
  { id: 'loose', title: 'Loose', subject_id: null },
]
const subjects = [{ id: 'physics', name: 'Physics' }]

describe('lessons under their subject', () => {
  it('takes the subject from the map', () => {
    const [a, b] = lessonsFrom([page('a', 'optics'), page('b', 'loose')], maps, subjects)
    expect(a).toMatchObject({ map_title: 'Optics', subject_id: 'physics', subject_name: 'Physics' })
    expect(b).toMatchObject({ map_title: 'Loose', subject_id: null, subject_name: null })
  })

  it('leaves out folders, deleted pages and pages of maps you cannot see', () => {
    const rows = [
      page('folder', 'optics', { kind: 'folder' }),
      page('trash', 'optics', { deleted_at: '2026-12-03' }),
      page('hidden', 'someone-else'),
      page('board', 'optics', { kind: 'sketch' }),
    ]
    expect(lessonsFrom(rows, maps, subjects).map((l) => l.id)).toEqual(['board'])
  })
})
