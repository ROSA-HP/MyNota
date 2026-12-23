import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import type { PageJsonContent } from '@/lib/database.types'
import { getAnnMap, listAnnotations } from '../annotations/annDoc'
import { getPageSchema } from '../editor/extensions'
import { getDrawingStrokesArray, readDrawingStrokes } from '../ink/inkDoc'
import { PAGE_LOCAL } from '../live/pageDoc'
import { boundsOf } from './boardGeometry'
import {
  MAIN_CARD_ID,
  addBoardItem,
  cardFragment,
  deleteBoardItems,
  getBoardMap,
  hasText,
  listBoardItems,
  nextZ,
  type BoardItem,
} from './boardModel'

/** Copies a card's text. Blocks get new ids, or two cards would claim the same flashcards. */
function copyFragment(from: Y.XmlFragment, to: Y.XmlFragment): void {
  const copies = from.toArray().map((n) => n.clone() as Y.XmlElement | Y.XmlText)
  to.insert(0, copies)
  const renew = (el: Y.XmlElement | Y.XmlText | Y.XmlHook): void => {
    if (!(el instanceof Y.XmlElement)) return
    if (el.getAttribute('uid')) el.setAttribute('uid', crypto.randomUUID())
    el.toArray().forEach((c) => renew(c as Y.XmlElement | Y.XmlText))
  }
  to.toArray().forEach((c) => renew(c as Y.XmlElement | Y.XmlText))
}

/** Duplicates items next to the originals, with text, strokes, labels and arrows between them. */
export function duplicateBoardItems(
  doc: Y.Doc,
  ids: Iterable<string>,
  opts: { offset?: number; watch?: (id: string) => void } = {},
): string[] {
  const offset = opts.offset ?? 24
  const items = listBoardItems(doc)
  const wanted = new Set(ids)
  const made = new Map<string, string>()
  let z = nextZ(items)
  doc.transact(() => {
    for (const item of items) {
      if (!wanted.has(item.id)) continue
      const id = crypto.randomUUID()
      const copy: BoardItem = { ...item, id, x: item.x + offset, y: item.y + offset, z: z++, locked: false }
      if (item.type === 'drawing' && item.drawingId) {
        copy.drawingId = crypto.randomUUID()
        const strokes = readDrawingStrokes(doc, item.drawingId)
        getDrawingStrokesArray(doc, copy.drawingId).push(
          strokes.map((s) => ({ ...s, id: crypto.randomUUID() })),
        )
      }
      if (!addBoardItem(doc, copy)) break
      opts.watch?.(id)
      if (hasText(item)) copyFragment(cardFragment(doc, item.id), cardFragment(doc, id))
      const extras = doc.getMap('imgx').get(item.id)
      if (extras instanceof Y.Map) doc.getMap('imgx').set(id, extras.clone())
      made.set(item.id, id)
    }
    for (const a of listAnnotations(doc)) {
      const from = a.from?.kind === 'card' ? made.get(a.from.uid ?? '') : undefined
      const to = a.to?.kind === 'card' ? made.get(a.to.uid ?? '') : undefined
      if (a.type !== 'arrow' || !from || !to || !a.from || !a.to) continue
      const id = crypto.randomUUID()
      getAnnMap(doc).set(id, { ...a, id, from: { ...a.from, uid: from }, to: { ...a.to, uid: to } })
    }
  }, PAGE_LOCAL)
  return [...made.values()]
}

/** Deletes items and whatever only made sense on them: arrows, ink, labels and covers. */
export function removeBoardItems(doc: Y.Doc, ids: readonly string[]): number {
  const board = getBoardMap(doc)
  const gone = new Set(ids.filter((id) => id !== MAIN_CARD_ID && board.has(id)))
  if (!gone.size) return 0
  doc.transact(() => {
    const cardOf = blockIndex(doc, listBoardItems(doc))
    const hit = (a?: { kind: string; uid?: string }) =>
      Boolean(a?.uid) && gone.has(a?.kind === 'card' ? (a.uid ?? '') : (cardOf.get(a?.uid ?? '') ?? ''))
    for (const a of listAnnotations(doc))
      if (hit(a.from) || hit(a.to) || hit(a.anchor)) getAnnMap(doc).delete(a.id)
    const extras = doc.getMap('imgx')
    for (const id of gone) if (extras.has(id)) extras.delete(id)
    deleteBoardItems(doc, gone)
  }, PAGE_LOCAL)
  return gone.size
}

/** Block uid → id of the card that contains it. */
export function blockIndex(doc: Y.Doc, items: readonly BoardItem[]): Map<string, string> {
  const out = new Map<string, string>()
  const walk = (el: unknown, card: string): void => {
    if (!(el instanceof Y.XmlElement)) return
    const uid = el.getAttribute('uid')
    if (typeof uid === 'string' && uid) out.set(uid, card)
    el.toArray().forEach((c) => walk(c, card))
  }
  for (const item of items)
    if (hasText(item)) cardFragment(doc, item.id).toArray().forEach((c) => walk(c, item.id))
  return out
}

/** Puts ready-made blocks into a new text card below everything else. */
export function addCardFromJson(
  doc: Y.Doc,
  json: PageJsonContent,
  opts: { at?: { x: number; y: number }; w?: number } = {},
): string | null {
  const items = listBoardItems(doc)
  const box = boundsOf(items)
  const id = crypto.randomUUID()
  const item: BoardItem = {
    id,
    type: 'text',
    x: opts.at?.x ?? box?.x ?? 0,
    y: opts.at?.y ?? (box ? box.y + box.h + 40 : 0),
    w: opts.w ?? 480,
    h: 160,
    z: nextZ(items),
    rot: 0,
    locked: false,
  }
  let ok = false
  doc.transact(() => {
    ok = addBoardItem(doc, item)
    if (ok) prosemirrorJSONToYXmlFragment(getPageSchema(), json, cardFragment(doc, id))
  }, PAGE_LOCAL)
  return ok ? id : null
}
