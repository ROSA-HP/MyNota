import { beforeEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { flattenVisibleTree } from '@/features/pages/PageTree'
import { getPageSchema } from '@/features/pages/editor/extensions'
import {
  buildPageArchivePath,
  buildPageMarkdownWithTitle,
  collectPagesForScope,
  rewriteDrawingMarkdownLinks,
} from '@/features/pages/export/pageExport'
import {
  importHtmlToPageDraft,
  importJsonPagesBackup,
  importMarkdownToPageDraft,
} from '@/features/pages/export/pageImport'
import { crc32, createZipBytes } from '@/features/pages/export/zip'
import { seedPageDocFromRow, pageDocToJson } from '@/features/pages/live/pageDoc'
import { toMarkdown } from '@/features/pages/markdown'
import { MAX_CACHED_PAGES, updatePageCacheLru } from '@/features/pages/pageCacheLru'
import { buildPageTree } from '@/features/pages/pagesStore'
import { extractBodyText } from '@/features/pages/snapshot'
import { resultHref } from '@/features/search/searchStore'
import { CURSOR_IDLE_MS, pagePeople, usePresence } from '@/features/workspace/live/presenceStore'
import type { PageJsonContent, PageRow, SearchResultRow } from '@/lib/database.types'

const MAP_ID = '11111111-1111-4111-8111-111111111111'

function makePageRow(overrides: Partial<PageRow> & { id: string }): PageRow {
  return {
    map_id: MAP_ID,
    parent_id: null,
    sort_order: 0,
    kind: 'page',
    title: 'Untitled',
    icon: null,
    settings: {},
    outline: [],
    body_text: '',
    content_json: null,
    word_count: 0,
    created_by: null,
    updated_by: null,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
    ...overrides,
  }
}

describe('Search routing & live page cursor presence', () => {
  beforeEach(() => {
    usePresence.getState().reset()
  })

  it('routes page, card, node, and map search results to exact hrefs', () => {
    const base: SearchResultRow = {
      kind: 'page',
      map_id: MAP_ID,
      map_title: 'Bio',
      map_type: 'book',
      node_id: null,
      card_id: null,
      page_id: 'page-99',
      title: 'Enzymes',
      snippet: 'Catalysts',
      rank: 1,
    }
    expect(resultHref(base)).toBe(`/maps/${MAP_ID}/pages/page-99`)
    expect(resultHref({ ...base, kind: 'card', page_id: null, card_id: 'card-7' })).toBe(
      `/maps/${MAP_ID}/deck?tab=cards&card=card-7`,
    )
    expect(resultHref({ ...base, kind: 'node', page_id: null, node_id: 'node-5' })).toBe(
      `/maps/${MAP_ID}?node=node-5`,
    )
    expect(resultHref({ ...base, kind: 'map', page_id: null, node_id: null })).toBe(`/maps/${MAP_ID}`)
  })

  it('tracks live page cursors, groups distinct page viewers, and expires idle cursors', () => {
    usePresence.getState().setHere([
      { session: 's1', userId: 'u1', editing: null, page: 'p1' },
      { session: 's2', userId: 'u1', editing: null, page: 'p1' },
      { session: 's3', userId: 'u2', editing: null, page: 'p2' },
    ])

    expect(pagePeople(usePresence.getState().here, 'p1')).toHaveLength(1)
    expect(pagePeople(usePresence.getState().here, 'p2')).toHaveLength(1)

    usePresence.getState().movePageCursor(
      { session: 's1', pageId: 'p1', anchor: 'YQ==', head: 'Yg==' },
      1000,
    )
    expect(Object.keys(usePresence.getState().pageCursors)).toEqual(['s1'])

    usePresence.getState().dropIdle(1000 + CURSOR_IDLE_MS - 1)
    expect(Object.keys(usePresence.getState().pageCursors)).toEqual(['s1'])

    usePresence.getState().dropIdle(1000 + CURSOR_IDLE_MS)
    expect(Object.keys(usePresence.getState().pageCursors)).toEqual([])
  })
})

describe('ZIP writer, Page Export & Safe Import', () => {
  it('computes standard IEEE CRC32 and emits valid PKZIP headers with sanitized UTF-8 filenames', () => {
    const vector = new TextEncoder().encode('123456789')
    expect(crc32(vector)).toBe(0xcbf43926)

    const zip = createZipBytes([
      { path: '../../folder/ملاحظات.md', data: '# مرحباً\n\nنص' },
      { path: 'drawings/sketch.svg', data: '<svg></svg>' },
    ])

    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
    expect(view.getUint32(0, true)).toBe(0x04034b50) // Local file header signature
    expect(view.getUint16(6, true)).toBe(0x0800) // UTF-8 filename flag
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50) // EOCD signature
    expect(view.getUint16(zip.length - 12, true)).toBe(2) // Total entry count

    const decoded = new TextDecoder().decode(zip)
    expect(decoded).toContain('folder/ملاحظات.md')
    expect(decoded).not.toContain('../')
  })

  it('collects pages cleanly, disambiguates duplicate names, and rewrites drawing Markdown links', () => {
    const folder = makePageRow({ id: 'f1', kind: 'folder', title: 'Unit 1', sort_order: 0 })
    const p1 = makePageRow({ id: 'p1', parent_id: 'f1', title: 'Cells', sort_order: 0 })
    const p2 = makePageRow({ id: 'p2', parent_id: 'f1', title: 'Cells', sort_order: 1 })
    const map = { f1: folder, p1, p2 }

    expect(collectPagesForScope(map, p1, 'all').map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(collectPagesForScope(map, p1, 'current').map((p) => p.id)).toEqual(['p1'])

    const used = new Set<string>()
    expect(buildPageArchivePath(p1, map, used)).toBe('Unit 1/Cells.md')
    expect(buildPageArchivePath(p2, map, used)).toBe('Unit 1/Cells (2).md')

    const rewritten = rewriteDrawingMarkdownLinks(
      'Text\n\n![cell](drawing)\n\n![mitosis](drawing)',
      ['drawings/a.svg', 'drawings/b.svg'],
    )
    expect(rewritten).toContain('![cell](drawings/a.svg)')
    expect(rewritten).toContain('![mitosis](drawings/b.svg)')

    const withTitle = buildPageMarkdownWithTitle(p1, {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body text' }] }],
    })
    expect(withTitle).toBe('# Cells\n\nBody text')
  })

  it('safely imports Markdown, HTML (blocking images & scripts), and JSON backups', () => {
    const mdDraft = importMarkdownToPageDraft(
      '# My Note\n\n![diagram](https://evil.example/a.png)\n\nInline $a^2+b^2=c^2$ test.',
      'fallback.md',
    )
    expect(mdDraft.title).toBe('My Note')
    expect(mdDraft.skippedImagesCount).toBe(1)
    expect(JSON.stringify(mdDraft.contentJson)).toContain('mathInline')

    const htmlDraft = importHtmlToPageDraft(
      '<html><head><title>Bio Notes</title></head><body><script>alert(1)</script><p>Hello <a href="javascript:alert(1)">bad</a> and <a href="https://example.com">ok</a></p><img src="https://tracker.example/x.png"/></body></html>',
      'bio.html',
    )
    expect(htmlDraft.title).toBe('Bio Notes')
    expect(htmlDraft.skippedImagesCount).toBe(1)
    const htmlJson = JSON.stringify(htmlDraft.contentJson)
    expect(htmlJson).not.toContain('alert(1)')
    expect(htmlJson).not.toContain('javascript:')
    expect(htmlJson).toContain('https://example.com')

    const jsonDrafts = importJsonPagesBackup(
      JSON.stringify({
        pages: [
          { title: 'Folder', kind: 'folder' },
          { title: 'Imported Sheet', kind: 'page', settings: { paper: 'grid' }, content_json: { type: 'doc', content: [] } },
        ],
      }),
    )
    expect(jsonDrafts).toHaveLength(1)
    expect(jsonDrafts[0]?.title).toBe('Imported Sheet')
    expect(jsonDrafts[0]?.settings.paper).toBe('grid')
  })
})

describe('Page Cache LRU & Synthetic Performance Benchmarks', () => {
  it('enforces LRU eviction with MAX_CACHED_PAGES = 50 and custom caps cleanly', () => {
    expect(MAX_CACHED_PAGES).toBe(50)
    let kept: Array<{ pageId: string; mapId: string; openedAt: number }> = []
    for (let i = 1; i <= 55; i += 1) {
      const res = updatePageCacheLru(kept, { pageId: `p-${i}`, mapId: MAP_ID, openedAt: i })
      kept = res.kept
    }
    expect(kept).toHaveLength(50)
    expect(kept[0]?.pageId).toBe('p-55')
    expect(kept.some((x) => x.pageId === 'p-1')).toBe(false)

    const capped = updatePageCacheLru(
      [
        { pageId: 'a', mapId: MAP_ID, openedAt: 10 },
        { pageId: 'b', mapId: MAP_ID, openedAt: 20 },
      ],
      { pageId: 'c', mapId: MAP_ID, openedAt: 30 },
      2,
    )
    expect(capped.kept.map((x) => x.pageId)).toEqual(['c', 'b'])
    expect(capped.evicted.map((x) => x.pageId)).toEqual(['a'])
  })

  it('benchmark: builds & flattens a 300-page nested tree in < 100 ms', () => {
    const rows: PageRow[] = []
    for (let f = 0; f < 30; f += 1) {
      const folderId = `00000000-0000-4000-8000-${String(f).padStart(12, '0')}`
      rows.push(makePageRow({ id: folderId, kind: 'folder', sort_order: f, title: `Folder ${f}` }))
      for (let p = 0; p < 9; p += 1) {
        const idx = f * 10 + p + 100
        rows.push(
          makePageRow({
            id: `00000000-0000-4000-8000-${String(idx).padStart(12, '0')}`,
            parent_id: folderId,
            sort_order: p,
            title: `Page ${f}-${p}`,
          }),
        )
      }
    }
    expect(rows).toHaveLength(300)

    const t0 = performance.now()
    const tree = buildPageTree(rows)
    const flat = flattenVisibleTree(tree, new Set())
    const elapsed = performance.now() - t0

    expect(flat).toHaveLength(300)
    expect(elapsed).toBeLessThan(100)
  })

  it('benchmark: extracts body text & Markdown for a ~20,000-word document in < 250 ms', () => {
    const sentence = 'Thermodynamics studies heat energy transfer and entropy changes across equilibrium states.'
    const paragraphs: PageJsonContent[] = Array.from({ length: 1700 }, (_, i) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: `${i + 1}. ${sentence}` }],
    }))
    const largeDoc: PageJsonContent = { type: 'doc', content: paragraphs }

    const t0 = performance.now()
    const body = extractBodyText(largeDoc)
    const md = toMarkdown(largeDoc)
    const elapsed = performance.now() - t0

    expect(body.split(/\s+/).length).toBeGreaterThan(19_000)
    expect(md.length).toBeGreaterThan(100_000)
    expect(elapsed).toBeLessThan(250)
  })

  it('benchmark: creates, seeds, reads, and destroys 20 Y.Doc instances cleanly', () => {
    const schema = getPageSchema()
    for (let i = 0; i < 20; i += 1) {
      const yDoc = new Y.Doc()
      const row = makePageRow({
        id: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`,
        title: `Doc ${i}`,
        content_json: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: `Sample paragraph ${i}` }] }],
        },
      })
      seedPageDocFromRow(yDoc, schema, row)
      const roundTrip = pageDocToJson(yDoc)
      expect(JSON.stringify(roundTrip)).toContain(`Sample paragraph ${i}`)
      yDoc.destroy()
    }
  })
})
