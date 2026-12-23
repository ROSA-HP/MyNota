import type { Schema } from '@tiptap/pm/model'
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import type { PageBoardJson, PageJsonContent } from '@/lib/database.types'
import { listAnnotations, getAnnMap } from '../annotations/annDoc'
import { parseAnnotation } from '../annotations/schema'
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
 * stays in `content_json`. Null when the page never was a board.
 */
export function buildBoardJson(doc: Y.Doc): PageBoardJson | null {
  if (!getBoardMap(doc).size) return null
  const items: BoardJsonItem[] = listBoardItems(doc).map((item) =>
    hasText(item) && item.id !== MAIN_CARD_ID ? { ...item, doc: cardJson(doc, item.id) } : item,
  )
  const ann = listAnnotations(doc)
  return { v: 1, items, ...(ann.length ? { ann } : {}) }
}

export function boardJsonBytes(json: PageBoardJson | null | undefined): number {
  return json ? new TextEncoder().encode(JSON.stringify(json)).byteLength : 0
}

/** Postgres refuses more than 3 MB; keep the last good copy instead of failing the whole save. */
export function fitBoardJson(json: PageBoardJson | null | undefined): PageBoardJson | null {
  if (!json) return null
  if (boardJsonBytes(json) <= MAX_BOARD_BYTES) return json
  const { ann: _ann, ...rest } = json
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
  }, origin)
}
