import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import '@/lib/i18n'
import type { PageJsonContent, PageRow } from '@/lib/database.types'
import { listAnnotations, upsertAnnotation } from '@/features/pages/annotations/annDoc'
import { anchorPoint, bestAnchorSides, buildArrowPath } from '@/features/pages/annotations/geometry'
import { DEFAULT_ARROW_STYLE } from '@/features/pages/annotations/schema'
import { cullItems, MAX_LIVE_CARDS, visibleBox } from '@/features/pages/board/boardGeometry'
import {
  MAIN_CARD_ID,
  addBoardItem,
  cardFragment,
  cardJson,
  listBoardItems,
  patchBoardItems,
  type BoardItem,
} from '@/features/pages/board/boardModel'
import { buildBoardJson, touchesBoard } from '@/features/pages/board/boardSnapshot'
import { BoardUndo } from '@/features/pages/board/boardUndo'
import { hasExtraCards, toBoard, toPage } from '@/features/pages/board/changeMode'
import { getPageSchema } from '@/features/pages/editor/extensions'
import { buildPageMarkdownWithTitle, pageExportDoc } from '@/features/pages/export/pageExport'
import { importJsonPagesBackup } from '@/features/pages/export/pageImport'
import { PAGE_CONTENT_FRAGMENT, PAGE_LOCAL } from '@/features/pages/live/pageDoc'

const schema = getPageSchema()
const para = (uid: string, text: string): PageJsonContent => ({
  type: 'paragraph',
  attrs: { uid },
  content: [{ type: 'text', text }],
})
const item = (id: string, over: Partial<BoardItem> = {}): BoardItem => ({
  id,
  type: 'text',
  x: 900,
  y: 0,
  w: 300,
  h: 120,
  z: 1,
  rot: 0,
  locked: false,
  ...over,
})
const fill = (doc: Y.Doc, fragment: Y.XmlFragment, content: PageJsonContent[]) =>
  doc.transact(() => prosemirrorJSONToYXmlFragment(schema, { type: 'doc', content }, fragment), PAGE_LOCAL)
const mainText = (doc: Y.Doc) => JSON.stringify(cardJson(doc, MAIN_CARD_ID))

function board() {
  const doc = new Y.Doc()
  fill(doc, doc.getXmlFragment(PAGE_CONTENT_FRAGMENT), [para('m1', 'Main text')])
  toBoard(doc, 'a4')
  addBoardItem(doc, item('a'))
  fill(doc, cardFragment(doc, 'a'), [
    para('a1', 'Photon >> light {particle}'),
    { type: 'mathBlock', attrs: { uid: 'a2', latex: 'E = mc^{2}' } },
    {
      type: 'table',
      attrs: { uid: 'a3' },
      content: [
        {
          type: 'tableRow',
          content: [{ type: 'tableCell', content: [para('a4', 'cell')] }],
        },
      ],
    },
  ])
  upsertAnnotation(doc, {
    id: 'arrow-1',
    type: 'arrow',
    z: 1,
    locked: false,
    color: 'palette',
    size: 44,
    rotation: 0,
    width: 180,
    from: { kind: 'card', uid: MAIN_CARD_ID, side: 'right', dx: 0, dy: 0 },
    to: { kind: 'card', uid: 'a', side: 'left', dx: 0, dy: 0 },
    style: DEFAULT_ARROW_STYLE,
    createdAt: 1,
    updatedAt: 1,
  })
  return doc
}

describe('switching between board and page', () => {
  it('moves cards with equations, tables and card syntax below the text, and undo restores all', () => {
    const doc = board()
    expect(hasExtraCards(doc)).toBe(true)
    const before = JSON.stringify(buildBoardJson(doc))
    const undo = toPage(doc, schema, { rtl: false, untitled: 'Card' })
    const text = mainText(doc)
    for (const part of ['Main text', 'Photon >> light {particle}', 'E = mc^{2}', 'cell'])
      expect(text).toContain(part)
    expect(hasExtraCards(doc)).toBe(false)
    // The arrow follows the words it pointed at.
    expect(listAnnotations(doc)[0]?.to).toMatchObject({ kind: 'block' })
    undo()
    expect(JSON.stringify(buildBoardJson(doc))).toBe(before)
    expect(mainText(doc)).not.toContain('Photon')
  })

  it('leaves the text alone when a page becomes a board', () => {
    const doc = new Y.Doc()
    fill(doc, doc.getXmlFragment(PAGE_CONTENT_FRAGMENT), [para('m1', 'Main text')])
    const before = mainText(doc)
    toBoard(doc, 'a4')
    toBoard(doc, 'a4')
    expect(mainText(doc)).toBe(before)
    expect(listBoardItems(doc)).toHaveLength(1)
    expect(hasExtraCards(doc)).toBe(false)
  })
})

describe('board history and saving', () => {
  it('undoes a move and card text in one history', () => {
    const doc = board()
    const undo = new BoardUndo(doc)
    undo.begin()
    patchBoardItems(doc, new Map([['a', { x: 1000 }]]))
    patchBoardItems(doc, new Map([['a', { x: 1200 }]]))
    undo.end()
    fill(doc, cardFragment(doc, 'a'), [para('a1', 'Changed')])
    undo.undo()
    expect(JSON.stringify(cardJson(doc, 'a'))).toContain('Photon')
    expect(listBoardItems(doc).find((i) => i.id === 'a')?.x).toBe(1200)
    undo.undo()
    expect(listBoardItems(doc).find((i) => i.id === 'a')?.x).toBe(900)
    undo.destroy()
  })

  it('knows which changes belong in board_json', () => {
    const doc = board()
    let touched = false
    doc.on('afterTransaction', (tr: Y.Transaction) => {
      touched ||= touchesBoard(doc, tr)
    })
    const after = (fn: () => void) => {
      touched = false
      fn()
      return touched
    }
    expect(after(() => patchBoardItems(doc, new Map([['a', { y: 5 }]])))).toBe(true)
    expect(after(() => fill(doc, cardFragment(doc, 'a'), [para('a1', 'New')]))).toBe(true)
    expect(after(() => doc.getMap('meta').set('title', 'x'))).toBe(false)
  })
})

describe('a large board', () => {
  it('stays quick with 200 cards and 300 arrows', () => {
    const doc = new Y.Doc()
    toBoard(doc, 'a4')
    doc.transact(() => {
      for (let i = 0; i < 200; i++) {
        addBoardItem(doc, item(`c${i}`, { x: (i % 20) * 360, y: Math.floor(i / 20) * 220 + 600 }))
        prosemirrorJSONToYXmlFragment(
          schema,
          { type: 'doc', content: [para(`p${i}`, `Card ${i} >> answer ${i}`)] },
          cardFragment(doc, `c${i}`),
        )
      }
    })
    const time = (fn: () => void, runs = 20) => {
      const start = performance.now()
      for (let i = 0; i < runs; i++) fn()
      return (performance.now() - start) / runs
    }
    const items = listBoardItems(doc)
    const byId = new Map(items.map((i) => [i.id, i]))
    const view = { x: 0, y: 0, k: 0.5 }
    const cull = time(() => cullItems(items, view, 1400, 900))
    const arrows = time(() => {
      for (let i = 0; i < 300; i++) {
        const a = byId.get(`c${i % 200}`)!
        const b = byId.get(`c${(i * 7 + 3) % 200}`)!
        const ra = { x: a.x, y: a.y, w: a.w, h: a.h }
        const rb = { x: b.x, y: b.y, w: b.w, h: b.h }
        const s = bestAnchorSides(ra, rb)
        buildArrowPath(anchorPoint(ra, s.from), anchorPoint(rb, s.to), 'auto', s.from, s.to)
      }
    })
    const list = time(() => listBoardItems(doc))
    const save = time(() => buildBoardJson(doc), 5)
    if (process.env.BENCH) console.warn(
      `board 200 cards / 300 arrows: cull ${cull.toFixed(2)} ms, arrows ${arrows.toFixed(2)} ms, ` +
        `read items ${list.toFixed(2)} ms, snapshot ${save.toFixed(1)} ms`,
    )
    expect(cullItems(items, view, 1400, 900).live.size).toBeLessThanOrEqual(MAX_LIVE_CARDS)
    expect(visibleBox(view, 1400, 900).w).toBe(2800)
    // One frame is 16 ms; the limits are wide so that a slow CI machine passes.
    expect(cull + arrows).toBeLessThan(50)
    expect(save).toBeLessThan(500)
  })
})

describe('exports of a board', () => {
  const row = (doc: Y.Doc): PageRow =>
    ({
      id: 'p1',
      kind: 'page',
      title: 'Optics',
      parent_id: null,
      settings: { canvas: 'board' },
      content_json: cardJson(doc, MAIN_CARD_ID),
      board_json: buildBoardJson(doc),
    }) as unknown as PageRow

  it('lists every card under a heading in Markdown and says that positions are lost', () => {
    const { doc, board: json } = pageExportDoc(row(board()))
    const md = buildPageMarkdownWithTitle(row(board()), doc, { isBoard: Boolean(json) })
    expect(md).toContain('Main text')
    expect(md).toMatch(/## Photon/)
    expect(md).toContain('positions are not kept')
  })

  it('keeps cards in a backup file', () => {
    const page = row(board())
    const [draft] = importJsonPagesBackup(JSON.stringify({ pages: [page] }))
    expect(draft?.boardJson).toEqual(page.board_json)
    const [plain] = importJsonPagesBackup(JSON.stringify({ pages: [{ ...page, board_json: 'x' }] }))
    expect(plain?.boardJson).toBeNull()
  })
})
