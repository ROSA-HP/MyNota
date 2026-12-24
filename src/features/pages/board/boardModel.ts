import { yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { z } from 'zod'
import type { PageJsonContent } from '@/lib/database.types'
import { PAGE_CONTENT_FRAGMENT, PAGE_LOCAL } from '../live/pageDoc'

/**
 * Board items live in the page's Yjs document, in the map `board`: item id → Y.Map of fields, so
 * two people moving and restyling one card merge field by field. A text card's words are their own
 * fragment `card:<id>`. The page's normal text (`content`) is the main card.
 */
export const BOARD_MAP = 'board'
export const MAIN_CARD_ID = 'main'
export const MAIN_CARD_WIDTH = 794
export const MAX_BOARD_ITEMS = 300
export const MAX_CARD_CHARS = 20_000
export const MAX_BOARD_BYTES = 3_145_728
export const DEFAULT_CARD_WIDTH = 320
export const MIN_ITEM_SIZE = 40

/** Measured heights are shared so other devices can place arrows, but they are never undone. */
export const BOARD_MEASURE = 'mynota:page:board-measure'

export const BOARD_ITEM_TYPES = ['text', 'image', 'drawing', 'sticker', 'note'] as const
export type BoardItemType = (typeof BOARD_ITEM_TYPES)[number]

export const CARD_TINTS = [
  'yellow',
  'coral',
  'sky',
  'mint',
  'lavender',
  'pink',
  'orange',
  'lime',
] as const
export const CARD_BACKGROUNDS = ['none', 'paper', ...CARD_TINTS] as const
export type CardBackground = (typeof CARD_BACKGROUNDS)[number]
export const CARD_BORDERS = ['none', 'line', 'dashed', 'sketch'] as const
export type CardBorder = (typeof CARD_BORDERS)[number]
export const CARD_PADDINGS = ['small', 'normal', 'large'] as const
export type CardPadding = (typeof CARD_PADDINGS)[number]

const coord = z.number().finite().min(-1e6).max(1e6)
const cropSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().gt(0).max(1),
  h: z.number().gt(0).max(1),
})

export const boardItemSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(BOARD_ITEM_TYPES),
  x: coord,
  y: coord,
  w: z.number().finite().min(8).max(8000),
  h: z.number().finite().min(8).max(50_000),
  z: z.number().finite().catch(0),
  rot: z.number().finite().min(-360).max(360).catch(0),
  locked: z.boolean().catch(false),
  // Text cards
  bg: z.enum(CARD_BACKGROUNDS).optional().catch(undefined),
  border: z.enum(CARD_BORDERS).optional().catch(undefined),
  pad: z.enum(CARD_PADDINGS).optional().catch(undefined),
  /** The height is set by the person and long text scrolls; otherwise the card grows. */
  fixedH: z.boolean().optional().catch(undefined),
  // Images
  mediaId: z.string().max(64).optional().catch(undefined),
  alt: z.string().max(500).optional().catch(undefined),
  caption: z.string().max(500).optional().catch(undefined),
  frame: z.string().max(20).optional().catch(undefined),
  crop: cropSchema.optional().catch(undefined),
  nw: z.number().min(1).max(8000).optional().catch(undefined),
  nh: z.number().min(1).max(8000).optional().catch(undefined),
  status: z.enum(['ready', 'uploading', 'failed']).optional().catch(undefined),
  // Drawings (strokes stay in the page's `ink` map) and stickers
  drawingId: z.string().max(80).optional().catch(undefined),
  stickerId: z.string().max(80).optional().catch(undefined),
  color: z.string().max(32).optional().catch(undefined),
})
export type BoardItem = z.infer<typeof boardItemSchema>
export type BoardItemPatch = Partial<Omit<BoardItem, 'id' | 'type'>>

/** Reads one stored item. Anything that is not a usable item is ignored, never thrown. */
export function parseBoardItem(id: string, raw: unknown): BoardItem | null {
  const plain = raw instanceof Y.Map ? (raw.toJSON() as unknown) : raw
  if (!plain || typeof plain !== 'object' || Array.isArray(plain)) return null
  const res = boardItemSchema.safeParse({ ...plain, id })
  return res.success ? res.data : null
}

export function getBoardMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap<unknown>(BOARD_MAP)
}

/** Heights as last drawn on this device. The stored one is only renewed by whoever types in a card. */
export const drawnHeights = new WeakMap<Y.Doc, ReadonlyMap<string, number>>()

/** Items whose height follows from what is in them. */
export function growsWithContent(item: Pick<BoardItem, 'type' | 'fixedH'>): boolean {
  return item.type === 'image' || (hasText(item) && !item.fixedH)
}

/** Text cards and sticky notes have words of their own. */
export function hasText(item: Pick<BoardItem, 'type'>): boolean {
  return item.type === 'text' || item.type === 'note'
}

export function cardFragmentName(id: string): string {
  return id === MAIN_CARD_ID ? PAGE_CONTENT_FRAGMENT : `card:${id}`
}

export function cardFragment(doc: Y.Doc, id: string): Y.XmlFragment {
  return doc.getXmlFragment(cardFragmentName(id))
}

export function cardJson(doc: Y.Doc, id: string): PageJsonContent {
  const fragment = cardFragment(doc, id)
  if (!fragment.length) return { type: 'doc', content: [{ type: 'paragraph' }] }
  return yXmlFragmentToProsemirrorJSON(fragment) as PageJsonContent
}

export const DEFAULT_MAIN_CARD: BoardItem = {
  id: MAIN_CARD_ID,
  type: 'text',
  x: 0,
  y: 0,
  w: MAIN_CARD_WIDTH,
  h: 400,
  z: 0,
  rot: 0,
  locked: false,
  bg: 'none',
  border: 'none',
}

/** All valid items, back to front. The main card always exists, even before it was ever moved. */
export function listBoardItems(doc: Y.Doc): BoardItem[] {
  const out: BoardItem[] = []
  getBoardMap(doc).forEach((raw, id) => {
    const item = parseBoardItem(id, raw)
    if (item) out.push(item)
  })
  if (!out.some((i) => i.id === MAIN_CARD_ID)) out.push(DEFAULT_MAIN_CARD)
  return sortByZ(out)
}

export function sortByZ(items: readonly BoardItem[]): BoardItem[] {
  return [...items].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1))
}

function writeFields(map: Y.Map<unknown>, fields: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(fields)) {
    if (k === 'id') continue
    if (v === undefined) {
      if (map.has(k)) map.delete(k)
    } else if (JSON.stringify(map.get(k)) !== JSON.stringify(v)) map.set(k, v)
  }
}

/** Adds an item. Returns false when the board is full. */
export function addBoardItem(doc: Y.Doc, item: BoardItem, origin: unknown = PAGE_LOCAL): boolean {
  const board = getBoardMap(doc)
  if (board.size >= MAX_BOARD_ITEMS && !board.has(item.id)) return false
  doc.transact(() => {
    const map = new Y.Map<unknown>()
    writeFields(map, item)
    board.set(item.id, map)
  }, origin)
  return true
}

/** Changes only the given fields, so concurrent changes to other fields survive. */
export function patchBoardItems(
  doc: Y.Doc,
  patches: ReadonlyMap<string, BoardItemPatch>,
  origin: unknown = PAGE_LOCAL,
): void {
  if (!patches.size) return
  const board = getBoardMap(doc)
  doc.transact(() => {
    for (const [id, patch] of patches) {
      const cur = board.get(id)
      if (cur instanceof Y.Map) writeFields(cur as Y.Map<unknown>, patch)
      else if (id === MAIN_CARD_ID) {
        // The main card gets its stored entry the first time someone touches it.
        const map = new Y.Map<unknown>()
        writeFields(map, { ...DEFAULT_MAIN_CARD, ...patch })
        board.set(id, map)
      }
    }
  }, origin)
}

/** Deletes items with their text. The main card holds the page's own text and cannot be deleted. */
export function deleteBoardItems(
  doc: Y.Doc,
  ids: Iterable<string>,
  origin: unknown = PAGE_LOCAL,
): void {
  const board = getBoardMap(doc)
  doc.transact(() => {
    for (const id of ids) {
      if (id === MAIN_CARD_ID || !board.has(id)) continue
      board.delete(id)
      const fragment = cardFragment(doc, id)
      if (fragment.length) fragment.delete(0, fragment.length)
    }
  }, origin)
}

export function nextZ(items: readonly BoardItem[]): number {
  return items.reduce((m, i) => Math.max(m, i.z), 0) + 1
}

/** Characters in a card; used for the per-card limit. */
export function cardChars(json: PageJsonContent | null | undefined): number {
  if (!json) return 0
  if (typeof json.text === 'string') return json.text.length
  return (json.content ?? []).reduce((n, c) => n + cardChars(c), 0)
}

export type BoardLimit = 'ok' | 'near' | 'full'

export function boardLimit(items: number, bytes: number): BoardLimit {
  if (items >= MAX_BOARD_ITEMS || bytes >= MAX_BOARD_BYTES) return 'full'
  if (items >= MAX_BOARD_ITEMS * 0.9 || bytes >= MAX_BOARD_BYTES * 0.9) return 'near'
  return 'ok'
}
