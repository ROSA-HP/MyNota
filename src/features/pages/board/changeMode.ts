import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap'
import type { Schema } from '@tiptap/pm/model'
import * as Y from 'yjs'
import { getAnnMap, listAnnotations } from '../annotations/annDoc'
import type { AnnotationAnchor, StrokeRecord } from '../annotations/schema'
import { getSketchStrokesArray, readSketchStrokes } from '../ink/inkDoc'
import { createStrokeRecord, strokeBounds } from '../ink/strokeCodec'
import { getCachedStrokeRender } from '../ink/strokeRender'
import { PAGE_CONTENT_FRAGMENT } from '../live/pageDoc'
import { SHEET_WIDTH_PX } from '../notebook/settings'
import { appendCardsAsSections } from './boardConvert'
import {
  MAIN_CARD_ID,
  MAIN_CARD_WIDTH,
  cardFragment,
  cardJson,
  deleteBoardItems,
  getBoardMap,
  hasText,
  listBoardItems,
  patchBoardItems,
} from './boardModel'

/** Saved like any edit, but the page row keeps its last `board_json` until the next edit. */
export const BOARD_CONVERT = 'mynota:page:board-convert'

const TEXT_WIDTH = 660

/** Anything on the board that a normal page cannot show where it is. */
export function hasExtraCards(doc: Y.Doc): boolean {
  return listBoardItems(doc).length > 1 || getSketchStrokesArray(doc).length > 0
}

/** The whole text becomes the main card, as wide as the sheet was. Nothing is moved or lost. */
export function toBoard(doc: Y.Doc, width: string): void {
  if (getBoardMap(doc).has(MAIN_CARD_ID)) return
  const w = (SHEET_WIDTH_PX as Record<string, number>)[width] ?? MAIN_CARD_WIDTH
  patchBoardItems(doc, new Map([[MAIN_CARD_ID, { x: 0, y: 0, w: Math.min(1100, w) }]]))
}

function firstUid(doc: Y.Doc, id: string): string | undefined {
  const find = (el: unknown): string | undefined => {
    if (!(el instanceof Y.XmlElement)) return undefined
    const uid = el.getAttribute('uid')
    if (uid) return uid
    for (const c of el.toArray()) {
      const hit = find(c)
      if (hit) return hit
    }
    return undefined
  }
  for (const c of cardFragment(doc, id).toArray()) {
    const hit = find(c)
    if (hit) return hit
  }
  return undefined
}

/** Free strokes become one drawing block, scaled to the width of the text. */
function strokesAsDrawing(doc: Y.Doc): { id: string; height: number; strokes: StrokeRecord[] } | null {
  const all = readSketchStrokes(doc)
  if (!all.length) return null
  const rendered = all.map((s) => ({ s, pts: getCachedStrokeRender(s).points }))
  const boxes = rendered.map((r) => strokeBounds(r.pts, r.s.size))
  const x = Math.min(...boxes.map((b) => b.minX)) - 12
  const y = Math.min(...boxes.map((b) => b.minY)) - 12
  const w = Math.max(...boxes.map((b) => b.maxX)) + 12 - x
  const h = Math.max(...boxes.map((b) => b.maxY)) + 12 - y
  const k = Math.min(1, TEXT_WIDTH / w)
  return {
    id: crypto.randomUUID(),
    height: Math.max(120, Math.round(h * k)),
    strokes: rendered.map(({ s, pts }) =>
      createStrokeRecord({
        id: s.id,
        tool: s.tool,
        color: s.color,
        size: Math.max(0.5, s.size * k),
        points: pts.map((p) => ({ x: (p.x - x) * k, y: (p.y - y) * k, p: p.p })),
        simplify: false,
      }),
    ),
  }
}

/**
 * Board → Continuous. Extra cards move below the main text in reading order, free strokes become a
 * drawing block, and arrows between cards now point at the first line of each card's section.
 * Returns the undo, which brings the whole board back.
 */
export function toPage(
  doc: Y.Doc,
  schema: Schema,
  opts: { rtl: boolean; untitled: string },
): () => void {
  const items = listBoardItems(doc)
  const main = doc.getXmlFragment(PAGE_CONTENT_FRAGMENT)
  const undo = new Y.UndoManager(
    [
      getBoardMap(doc),
      main,
      getAnnMap(doc),
      doc.getMap('ink'),
      getSketchStrokesArray(doc),
      doc.getMap('imgx'),
      ...items.filter((i) => i.id !== MAIN_CARD_ID).map((i) => cardFragment(doc, i.id)),
    ],
    { trackedOrigins: new Set([BOARD_CONVERT]) },
  )

  const cards = items
    .filter((i) => i.id !== MAIN_CARD_ID)
    .map((i) => (hasText(i) ? { ...i, doc: cardJson(doc, i.id) } : i))
  const added = appendCardsAsSections({ type: 'doc', content: [] }, cards, opts).content ?? []
  const blocks = cards.length ? added : []
  const drawing = strokesAsDrawing(doc)
  if (drawing)
    blocks.push({
      type: 'drawing',
      attrs: { uid: crypto.randomUUID(), id: drawing.id, height: drawing.height },
    })
  const sectionOf = new Map(cards.map((c) => [c.id, hasText(c) ? firstUid(doc, c.id) : c.id]))
  const mainUid = firstUid(doc, MAIN_CARD_ID)

  doc.transact(() => {
    if (blocks.length) {
      const tmp = new Y.Doc()
      const from = tmp.getXmlFragment('t')
      prosemirrorJSONToYXmlFragment(schema, { type: 'doc', content: blocks }, from)
      main.insert(main.length, from.toArray().map((n) => n.clone() as Y.XmlElement))
      tmp.destroy()
    }
    if (drawing) {
      const arr = new Y.Array<StrokeRecord>()
      arr.push(drawing.strokes)
      doc.getMap('ink').set(drawing.id, arr)
      const free = getSketchStrokesArray(doc)
      free.delete(0, free.length)
    }
    const move = (a: AnnotationAnchor | undefined): AnnotationAnchor | undefined => {
      if (a?.kind !== 'card' || !a.uid) return a
      const uid = a.uid === MAIN_CARD_ID ? mainUid : sectionOf.get(a.uid)
      return uid ? { ...a, kind: 'block', uid } : a
    }
    for (const a of listAnnotations(doc)) {
      const next = { ...a, from: move(a.from), to: move(a.to), anchor: move(a.anchor) }
      if (JSON.stringify(next) !== JSON.stringify(a)) getAnnMap(doc).set(a.id, next)
    }
    deleteBoardItems(
      doc,
      cards.map((c) => c.id),
      BOARD_CONVERT,
    )
  }, BOARD_CONVERT)

  return () => {
    undo.undo()
    undo.destroy()
  }
}
