import type { Schema } from '@tiptap/pm/model'
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import type { PageBoardJson, PageJsonContent } from '@/lib/database.types'
import { listAnnotations, getAnnMap } from '../annotations/annDoc'
import { parseAnnotation, strokeRecordSchema, type StrokeRecord } from '../annotations/schema'
import { getSketchStrokesArray, readDrawingStrokes, readSketchStrokes } from '../ink/inkDoc'
import { PAGE_CONTENT_FRAGMENT } from '../live/pageDoc'
import { extrasToJson, getImgxMap, seedExtras } from '../media/imgxDoc'
import {
  MAIN_CARD_ID,
  MAX_BOARD_BYTES,
  MAX_BOARD_ITEMS,
  addBoardItem,
  cardFragment,
  cardJson,
  getBoardMap,
  hasText,
  listBoardItems,
  parseBoardItem,
  type BoardItem,
} from './boardModel'

/** An item of `board_json`, with the text of its card. */
export type BoardJsonItem = BoardItem & { doc?: PageJsonContent }

/**
 * The readable copy of a board for search, share links, copies and recovery. The main card's text
 * stays in `content_json`. A normal page has one only when its pictures have labels or covers; then
 * there are no items. Null when there is nothing to keep.
 */
export function buildBoardJson(doc: Y.Doc): PageBoardJson | null {
  const imgx = extrasToJson(doc)
  if (!getBoardMap(doc).size) return imgx ? { v: 1, items: [], imgx } : null
  const items: BoardJsonItem[] = listBoardItems(doc).map((item) =>
    hasText(item) && item.id !== MAIN_CARD_ID ? { ...item, doc: cardJson(doc, item.id) } : item,
  )
  const ann = listAnnotations(doc)
  const strokes = readSketchStrokes(doc)
  const drawings = Object.fromEntries(
    items.flatMap((i) => {
      const lines = i.drawingId ? readDrawingStrokes(doc, i.drawingId) : []
      return i.drawingId && lines.length ? [[i.drawingId, lines]] : []
    }),
  )
  return {
    v: 1,
    items,
    ...(ann.length ? { ann } : {}),
    ...(imgx ? { imgx } : {}),
    ...(strokes.length ? { strokes } : {}),
    ...(Object.keys(drawings).length ? { drawings } : {}),
  }
}

/** Whether a change touched something that only the board copy of the page holds. */
export function touchesBoard(doc: Y.Doc, tr: Y.Transaction): boolean {
  const board = getBoardMap(doc)
  if (tr.changedParentTypes.has(board as never) || tr.changedParentTypes.has(getImgxMap(doc) as never)) return true
  if (!board.size) return false
  const watched: unknown[] = [getAnnMap(doc), getSketchStrokesArray(doc), doc.getMap('ink')]
  const texts = [...board.keys()].map((id) => cardFragment(doc, id))
  texts.push(doc.getXmlFragment(PAGE_CONTENT_FRAGMENT))
  return [...watched, ...texts].some((type) => tr.changedParentTypes.has(type as never))
}

export function boardJsonBytes(json: PageBoardJson | null | undefined): number {
  return json ? new TextEncoder().encode(JSON.stringify(json)).byteLength : 0
}

/** Postgres refuses more than 3 MB; keep the last good copy instead of failing the whole save. */
export function fitBoardJson(json: PageBoardJson | null | undefined): PageBoardJson | null {
  if (!json) return null
  if (boardJsonBytes(json) <= MAX_BOARD_BYTES) return json
  // Ink first, then arrows; the words stay longest.
  const rest = { ...json }
  delete rest.strokes
  delete rest.drawings
  if (boardJsonBytes(rest) <= MAX_BOARD_BYTES) return rest
  delete rest.ann
  return boardJsonBytes(rest) <= MAX_BOARD_BYTES ? rest : null
}

function cardDoc(raw: unknown): PageJsonContent | null {
  const d = raw as PageJsonContent | null | undefined
  return d && typeof d === 'object' && d.type === 'doc' && Array.isArray(d.content) ? d : null
}

/** Valid items of a stored `board_json`; anything damaged is skipped. */
export function boardJsonItems(json: unknown): BoardJsonItem[] {
  const list = (json as { items?: unknown } | null | undefined)?.items
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out: BoardJsonItem[] = []
  for (const raw of list.slice(0, MAX_BOARD_ITEMS)) {
    const id = (raw as { id?: unknown } | null)?.id
    if (typeof id !== 'string' || seen.has(id)) continue
    const item = parseBoardItem(id, raw)
    if (!item) continue
    seen.add(id)
    const doc = cardDoc((raw as { doc?: unknown }).doc)
    out.push(doc ? { ...item, doc } : item)
  }
  return out
}

/** The text cards of a `board_json`, without the main card. */
export function boardJsonCards(json: unknown): Array<BoardJsonItem & { doc: PageJsonContent }> {
  return boardJsonItems(json).filter(
    (i): i is BoardJsonItem & { doc: PageJsonContent } =>
      i.id !== MAIN_CARD_ID && hasText(i) && Boolean(i.doc),
  )
}

function cleanStrokes(raw: unknown): StrokeRecord[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((s) => {
    const r = strokeRecordSchema.safeParse(s)
    return r.success ? [r.data] : []
  })
}

/** Fills an empty document from `board_json`: items, every card's text, and annotations. */
export function seedBoardFromJson(
  doc: Y.Doc,
  schema: Schema,
  json: unknown,
  origin?: unknown,
): void {
  const items = boardJsonItems(json)
  doc.transact(() => {
    for (const { doc: text, ...item } of items) {
      if (!getBoardMap(doc).has(item.id)) addBoardItem(doc, item, origin)
      if (!text || item.id === MAIN_CARD_ID) continue
      const fragment = cardFragment(doc, item.id)
      if (fragment.length) continue
      try {
        prosemirrorJSONToYXmlFragment(schema, text, fragment)
      } catch {
        /* one unreadable card must not cost the others */
      }
    }
    const ann = (json as { ann?: unknown } | null | undefined)?.ann
    if (Array.isArray(ann) && !getAnnMap(doc).size)
      for (const raw of ann) {
        const a = parseAnnotation(raw)
        if (a) getAnnMap(doc).set(a.id, a)
      }
    seedExtras(doc, (json as { imgx?: unknown } | null | undefined)?.imgx)
    const saved = json as { strokes?: unknown; drawings?: unknown } | null | undefined
    const free = getSketchStrokesArray(doc)
    if (!free.length) free.push(cleanStrokes(saved?.strokes))
    if (saved?.drawings && typeof saved.drawings === 'object')
      for (const [id, raw] of Object.entries(saved.drawings)) {
        const lines = cleanStrokes(raw)
        if (!lines.length || doc.getMap('ink').has(id)) continue
        const arr = new Y.Array<StrokeRecord>()
        arr.push(lines)
        doc.getMap('ink').set(id, arr)
      }
  }, origin)
}
