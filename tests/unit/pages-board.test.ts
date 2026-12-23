import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import type { PageJsonContent, PageRow } from '@/lib/database.types'
import { listAnnotations, upsertAnnotation } from '@/features/pages/annotations/annDoc'
import { DEFAULT_ARROW_STYLE } from '@/features/pages/annotations/schema'
import { appendCardsAsSections, extraItems } from '@/features/pages/board/boardConvert'
import {
  a4Tiles,
  alignItems,
  boardToScreen,
  cullItems,
  distributeItems,
  fitView,
  readingOrder,
  screenToBoard,
  snapBox,
  zoomAt,
  type Placed,
  type View,
} from '@/features/pages/board/boardGeometry'
import {
  BOARD_MAP,
  MAIN_CARD_ID,
  MAX_BOARD_ITEMS,
  addBoardItem,
  boardLimit,
  cardFragment,
  cardJson,
  deleteBoardItems,
  listBoardItems,
  parseBoardItem,
  patchBoardItems,
  type BoardItem,
} from '@/features/pages/board/boardModel'
import { boardJsonCards, buildBoardJson } from '@/features/pages/board/boardSnapshot'
import { pageCardDrafts } from '@/features/pages/cards/pageCardDrafts'
import { getPageSchema } from '@/features/pages/editor/extensions'
import { seedPageDocFromRow } from '@/features/pages/live/pageDoc'
import { buildPageSnapshot, wholePageDoc } from '@/features/pages/snapshot'

const schema = getPageSchema()
const p = (text: string, uid = `u-${text}`): PageJsonContent => ({
  type: 'paragraph',
  attrs: { uid },
  content: [{ type: 'text', text }],
})
const d = (...content: PageJsonContent[]): PageJsonContent => ({ type: 'doc', content })
const item = (id: string, over: Partial<BoardItem> = {}): BoardItem => ({
  id,
  type: 'text',
  x: 0,
  y: 0,
  w: 200,
  h: 100,
  z: 1,
  rot: 0,
  locked: false,
  ...over,
})
function withText(doc: Y.Doc, it: BoardItem, text: PageJsonContent) {
  addBoardItem(doc, it)
  prosemirrorJSONToYXmlFragment(schema, text, cardFragment(doc, it.id))
}
function sync(a: Y.Doc, b: Y.Doc) {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
}

describe('board items', () => {
  it('ignores damaged items instead of failing', () => {
    const doc = new Y.Doc()
    const board = doc.getMap<unknown>(BOARD_MAP)
    board.set('bad1', 'text')
    board.set('bad2', { type: 'video', x: 0, y: 0, w: 10, h: 10 })
    board.set('bad3', { type: 'text', x: Number.NaN, y: 0, w: 10, h: 10 })
    board.set('ok', { type: 'text', x: 5, y: 6, w: 100, h: 50, bg: 'nonsense', z: 'x' })
    const items = listBoardItems(doc)
    expect(items.map((i) => i.id).sort()).toEqual([MAIN_CARD_ID, 'ok'])
    expect(items.find((i) => i.id === 'ok')).toMatchObject({ x: 5, z: 0, bg: undefined })
    expect(parseBoardItem('x', null)).toBeNull()
  })

  it('merges changes to different fields of one card and keeps both cards of two people', () => {
    const a = new Y.Doc()
    const b = new Y.Doc()
    withText(a, item('c1'), d(p('Hello')))
    sync(a, b)
    patchBoardItems(a, new Map([['c1', { x: 300 }]]))
    patchBoardItems(b, new Map([['c1', { bg: 'mint' as const }]]))
    addBoardItem(a, item('a2'))
    addBoardItem(b, item('b2'))
    sync(a, b)
    for (const doc of [a, b]) {
      const items = listBoardItems(doc)
      expect(items.find((i) => i.id === 'c1')).toMatchObject({ x: 300, bg: 'mint' })
      expect(items.map((i) => i.id).sort()).toEqual(['a2', 'b2', 'c1', MAIN_CARD_ID])
    }
  })

  it('gives every card its own text in one document, in sync', () => {
    const a = new Y.Doc()
    const b = new Y.Doc()
    withText(a, item('c1'), d(p('One')))
    withText(a, item('c2'), d(p('Two')))
    sync(a, b)
    expect(JSON.stringify(cardJson(b, 'c1'))).toContain('One')
    expect(JSON.stringify(cardJson(b, 'c2'))).toContain('Two')
    expect(cardFragment(b, MAIN_CARD_ID)).toBe(b.getXmlFragment('content'))
  })

  it('deletes a card with its text, brings both back on undo, and never deletes the main card', () => {
    const doc = new Y.Doc()
    withText(doc, item('c1'), d(p('Keep me')))
    const undo = new Y.UndoManager([doc.getMap(BOARD_MAP), cardFragment(doc, 'c1')], {
      trackedOrigins: new Set(['mynota:page:local']),
    })
    deleteBoardItems(doc, ['c1', MAIN_CARD_ID])
    expect(listBoardItems(doc).map((i) => i.id)).toEqual([MAIN_CARD_ID])
    undo.undo()
    expect(listBoardItems(doc).map((i) => i.id)).toContain('c1')
    expect(JSON.stringify(cardJson(doc, 'c1'))).toContain('Keep me')
  })

  it('stops at the item limit and warns before it', () => {
    const doc = new Y.Doc()
    for (let i = 0; i < MAX_BOARD_ITEMS; i += 1) addBoardItem(doc, item(`c${i}`))
    expect(addBoardItem(doc, item('one-more'))).toBe(false)
    expect(boardLimit(10, 1000)).toBe('ok')
    expect(boardLimit(285, 1000)).toBe('near')
    expect(boardLimit(MAX_BOARD_ITEMS, 1000)).toBe('full')
    expect(boardLimit(1, 3_000_000)).toBe('near')
  })
})

describe('board geometry', () => {
  it('converts between screen and board at several zooms and offsets', () => {
    for (const k of [0.1, 0.25, 1, 1.7, 4])
      for (const [x, y] of [[0, 0], [-340, 120], [900, -4000]] as const) {
        const v: View = { x, y, k }
        const back = screenToBoard(boardToScreen({ x: 123.5, y: -77 }, v), v)
        expect(back.x).toBeCloseTo(123.5)
        expect(back.y).toBeCloseTo(-77)
      }
  })

  it('keeps the point under the pointer when zooming, within 10–400 %', () => {
    const v: View = { x: 40, y: -20, k: 1 }
    const at = { x: 300, y: 200 }
    const before = screenToBoard(at, v)
    const next = zoomAt(v, at, 2.5)
    expect(screenToBoard(at, next).x).toBeCloseTo(before.x)
    expect(screenToBoard(at, next).y).toBeCloseTo(before.y)
    expect(zoomAt(v, at, 99).k).toBe(4)
    expect(zoomAt(v, at, 0.0001).k).toBe(0.1)
  })

  it('fits a box into the view without enlarging it', () => {
    const v = fitView({ x: -500, y: 100, w: 2000, h: 1000 }, 1000, 800)
    const tl = boardToScreen({ x: -500, y: 100 }, v)
    const br = boardToScreen({ x: 1500, y: 1100 }, v)
    expect(tl.x).toBeGreaterThanOrEqual(0)
    expect(br.x).toBeLessThanOrEqual(1000)
    expect(br.y).toBeLessThanOrEqual(800)
    expect(fitView({ x: 0, y: 0, w: 50, h: 50 }, 1000, 800).k).toBe(1)
  })

  it('draws only cards near the view, with at most the allowed number of editors', () => {
    const items: Placed[] = Array.from({ length: 200 }, (_, i) => ({
      id: `c${i}`,
      x: (i % 20) * 260,
      y: Math.floor(i / 20) * 180,
      w: 240,
      h: 160,
    }))
    const close = cullItems(items, { x: 0, y: 0, k: 1 }, 1000, 700)
    expect(close.live.size).toBeLessThanOrEqual(40)
    expect(close.live.size + close.light.size).toBeLessThan(200)
    expect(close.live.has('c0')).toBe(true)
    const far = cullItems(items, { x: 0, y: 0, k: 0.15 }, 1000, 700)
    expect(far.live.size).toBe(40)
    expect(far.live.size + far.light.size).toBe(200)
    const kept = cullItems(items, { x: 0, y: 0, k: 1 }, 1000, 700, { keep: new Set(['c199']) })
    expect(kept.live.has('c199')).toBe(true)
  })

  it('snaps to edges and centres within the tolerance only', () => {
    const other = { x: 100, y: 100, w: 200, h: 100 }
    const near = snapBox({ x: 104, y: 400, w: 80, h: 40 }, [other], 6)
    expect(near.dx).toBe(-4)
    expect(near.dy).toBe(0)
    expect(near.guides).toHaveLength(1)
    expect(near.guides[0]).toMatchObject({ axis: 'x', at: 100 })
    expect(snapBox({ x: 120, y: 400, w: 50, h: 40 }, [other], 6).dx).toBe(0)
    // Centre to centre.
    expect(snapBox({ x: 163, y: 400, w: 80, h: 40 }, [other], 6).dx).toBe(-3)
  })

  it('aligns and distributes', () => {
    const items: Placed[] = [
      { id: 'a', x: 0, y: 0, w: 100, h: 50 },
      { id: 'b', x: 130, y: 40, w: 60, h: 50 },
      { id: 'c', x: 400, y: 10, w: 100, h: 50 },
    ]
    expect(alignItems(items, 'right').get('b')).toEqual({ x: 440, y: 40 })
    expect(alignItems(items, 'middle').get('a')).toEqual({ x: 0, y: 20 })
    const spread = distributeItems(items, 'x')
    expect(spread.get('a')?.x).toBe(0)
    expect(spread.get('b')?.x).toBe(220)
    expect(spread.get('c')?.x).toBe(400)
  })

  it('reads rows top to bottom, starting from the right in RTL', () => {
    const items: Placed[] = [
      { id: 'low', x: 0, y: 500, w: 100, h: 100 },
      { id: 'right', x: 300, y: 8, w: 100, h: 100 },
      { id: 'left', x: 0, y: 0, w: 100, h: 100 },
    ]
    expect(readingOrder(items).map((i) => i.id)).toEqual(['left', 'right', 'low'])
    expect(readingOrder(items, true).map((i) => i.id)).toEqual(['right', 'left', 'low'])
  })

  it('splits a board into A4 tiles', () => {
    expect(a4Tiles({ x: 0, y: 0, w: 794, h: 1123 })).toHaveLength(1)
    expect(a4Tiles({ x: -10, y: 0, w: 800, h: 1200 })).toHaveLength(4)
  })
})

function boardDoc(): Y.Doc {
  const doc = new Y.Doc()
  prosemirrorJSONToYXmlFragment(schema, d(p('Main text')), doc.getXmlFragment('content'))
  patchBoardItems(doc, new Map([[MAIN_CARD_ID, { x: 0, y: 0 }]]))
  withText(
    doc,
    item('c1', { x: 900, y: 10 }),
    d(p('Osmosis'), p('Water >> H2O', 'q1'), {
      type: 'mathBlock',
      attrs: { uid: 'm1', latex: 'E = mc^{2}' },
    }),
  )
  withText(doc, item('c2', { x: 0, y: 700 }), d(p('Second card')))
  addBoardItem(doc, item('pic', { type: 'image', mediaId: 'media-1', x: 900, y: 700, alt: 'Cell' }))
  return doc
}

describe('board_json', () => {
  it('holds items and card text, and rebuilds a damaged page with its extra cards', () => {
    const doc = boardDoc()
    upsertAnnotation(doc, {
      id: 'arrow',
      type: 'arrow',
      z: 1,
      locked: false,
      color: 'palette',
      size: 44,
      rotation: 0,
      width: 180,
      from: { kind: 'card', uid: MAIN_CARD_ID, side: 'auto', dx: 0, dy: 0 },
      to: { kind: 'card', uid: 'c1', side: 'auto', dx: 0, dy: 0 },
      style: DEFAULT_ARROW_STYLE,
      createdAt: 1,
      updatedAt: 1,
    })
    const board = buildBoardJson(doc)
    expect(boardJsonCards(board).map((c) => c.id).sort()).toEqual(['c1', 'c2'])

    const row = {
      id: '11111111-1111-4111-8111-111111111111',
      title: 'T',
      icon: null,
      settings: { canvas: 'board' },
      content_json: d(p('Main text')),
      board_json: board,
    } as unknown as PageRow
    const rebuilt = new Y.Doc()
    seedPageDocFromRow(rebuilt, schema, row)
    expect(listBoardItems(rebuilt)).toEqual(listBoardItems(doc))
    expect(JSON.stringify(cardJson(rebuilt, 'c1'))).toContain('mc^{2}')
    expect(listAnnotations(rebuilt)).toHaveLength(1)

    // Two devices recovering at the same time must not double anything.
    const other = new Y.Doc()
    seedPageDocFromRow(other, schema, row)
    sync(rebuilt, other)
    expect(cardFragment(other, 'c1').length).toBe(3)
  })

  it('is null for a page that never was a board, and undefined leaves the stored copy alone', () => {
    expect(buildBoardJson(new Y.Doc())).toBeNull()
    const base = { id: 'x', title: 'T', contentJson: d(p('A')) }
    expect('board_json' in buildPageSnapshot(base)).toBe(false)
    expect(buildPageSnapshot({ ...base, boardJson: null }).board_json).toBeNull()
  })

  it('puts card text into search text and flashcards', () => {
    const board = buildBoardJson(boardDoc())
    const snap = buildPageSnapshot({ id: 'x', title: 'T', contentJson: d(p('Main text')), boardJson: board })
    expect(snap.body_text).toContain('Main text')
    expect(snap.body_text).toContain('Second card')
    const drafts = pageCardDrafts(d(p('Front >> Back', 'q0')), 'page', board)
    expect(drafts.map((x) => x.source_key)).toEqual(['pg:q0:bb', 'pg:q1:bb'])
    expect(pageCardDrafts(null, 'page', board)).toHaveLength(1)
    expect(pageCardDrafts(d(p('Front >> Back', 'q0')), 'page')).toHaveLength(1)
    expect(wholePageDoc(null, null)).toBeNull()
  })
})

describe('board to continuous', () => {
  it('appends every card in reading order as a titled section, losing no text', () => {
    const doc = boardDoc()
    const items = (buildBoardJson(doc)?.items ?? []) as Parameters<typeof appendCardsAsSections>[1]
    expect(extraItems(items as BoardItem[]).map((i) => i.id)).toEqual(['c1', 'c2', 'pic'])
    let n = 0
    const out = appendCardsAsSections(d(p('Main text')), items, {
      untitled: 'Card',
      newUid: () => `n${(n += 1)}`,
    })
    const json = JSON.stringify(out)
    for (const text of ['Main text', 'Osmosis', 'Water >> H2O', 'E = mc^{2}', 'Second card', 'media-1'])
      expect(json).toContain(text)
    expect(out.content?.map((b) => b.type)).toEqual([
      'paragraph',
      'heading',
      'paragraph',
      'mathBlock',
      'heading',
      'image',
    ])
    // The same line keeps its id, so its flashcard keeps its progress.
    expect(pageCardDrafts(out, 'page').map((x) => x.source_key)).toEqual(['pg:q1:bb'])
  })
})
