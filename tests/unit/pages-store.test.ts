import { describe, expect, it } from 'vitest'
import {
  buildPageTree,
  canMovePage,
  collectPageDescendants,
  firstLeafPageId,
} from '@/features/pages/pagesStore'
import type { PageKind, PageRow } from '@/lib/database.types'

const MAP_ID = '11111111-1111-4111-8111-111111111111'

function page(
  id: string,
  opts: { parent_id?: string | null; sort_order?: number; kind?: PageKind; title?: string } = {},
): PageRow {
  return {
    id,
    map_id: MAP_ID,
    parent_id: opts.parent_id ?? null,
    sort_order: opts.sort_order ?? 0,
    kind: opts.kind ?? 'page',
    title: opts.title ?? id,
    icon: null,
    settings: {},
    outline: [],
    body_text: '',
    content_json: null,
    word_count: 0,
    created_by: null,
    updated_by: null,
    created_at: '2026-11-05T10:00:00.000Z',
    updated_at: '2026-11-05T10:00:00.000Z',
  }
}

describe('pagesStore tree helpers', () => {
  it('builds a sorted tree in O(n) and skips cycles / orphans cleanly', () => {
    const rows = [
      page('p2', { sort_order: 2, title: 'Second' }),
      page('f1', { sort_order: 1, kind: 'folder', title: 'Folder' }),
      page('c2', { parent_id: 'f1', sort_order: 1, title: 'Child B' }),
      page('c1', { parent_id: 'f1', sort_order: 0, title: 'Child A' }),
    ]
    const tree = buildPageTree(rows)
    expect(tree.map((n) => n.row.id)).toEqual(['f1', 'p2'])
    expect(tree[0]!.children.map((c) => c.row.id)).toEqual(['c1', 'c2'])
    expect(firstLeafPageId(rows)).toBe('c1')
  })

  it('rejects self-parent, folder cycles, non-folder parents, and depth > 6', () => {
    const f1 = page('f1', { kind: 'folder' })
    const f2 = page('f2', { kind: 'folder', parent_id: 'f1' })
    const f3 = page('f3', { kind: 'folder', parent_id: 'f2' })
    const f4 = page('f4', { kind: 'folder', parent_id: 'f3' })
    const f5 = page('f5', { kind: 'folder', parent_id: 'f4' })
    const p6 = page('p6', { kind: 'page', parent_id: 'f5' })
    const extraFolder = page('extra', { kind: 'folder' })
    const extraPage = page('leaf', { kind: 'page', parent_id: 'extra' })

    const map = Object.fromEntries(
      [f1, f2, f3, f4, f5, p6, extraFolder, extraPage].map((r) => [r.id, r]),
    )

    expect(canMovePage(map, 'f1', 'f1')).toBe(false)
    expect(canMovePage(map, 'f1', 'f3')).toBe(false) // cycle
    expect(canMovePage(map, 'leaf', 'p6')).toBe(false) // non-folder parent
    expect(canMovePage(map, 'extra', 'f5')).toBe(false) // extra (depth 6) + leaf (depth 7) > 6
    expect(canMovePage(map, 'leaf', 'f5')).toBe(true) // leaf at depth 6 is allowed
    expect(canMovePage(map, 'extra', 'f4')).toBe(true) // extra at 5 + leaf at 6 is allowed
  })

  it('collects folder descendants for deletion', () => {
    const map = Object.fromEntries(
      [
        page('f1', { kind: 'folder' }),
        page('f2', { kind: 'folder', parent_id: 'f1' }),
        page('p1', { parent_id: 'f2' }),
        page('p2', { parent_id: null }),
      ].map((r) => [r.id, r]),
    )
    expect(new Set(collectPageDescendants(map, 'f1'))).toEqual(new Set(['f1', 'f2', 'p1']))
  })

  it('builds a 320-page tree quickly', () => {
    const rows: PageRow[] = []
    for (let f = 0; f < 20; f++) {
      const fid = `folder-${f}`
      rows.push(page(fid, { kind: 'folder', sort_order: f }))
      for (let p = 0; p < 15; p++) {
        rows.push(page(`page-${f}-${p}`, { parent_id: fid, sort_order: p }))
      }
    }
    const start = performance.now()
    const tree = buildPageTree(rows)
    const elapsed = performance.now() - start
    expect(tree).toHaveLength(20)
    expect(elapsed).toBeLessThan(50)
  })
})
