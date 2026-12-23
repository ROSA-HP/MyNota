import * as Y from 'yjs'
import { PAGE_CONTENT_FRAGMENT, PAGE_LOCAL } from '../live/pageDoc'
import { renumber } from './imageGeometry'
import {
  COVER_CARD_MODES,
  MAX_COVERS,
  MAX_LABELS,
  NO_EXTRAS,
  imageCoverSchema,
  imageLabelSchema,
  type CoverCardMode,
  type ImageCover,
  type ImageExtras,
  type ImageLabel,
} from './mediaTypes'

/**
 * Labels and covers of pictures: `Y.Map "imgx"` → picture block (or board item) id →
 * `{ labels: Y.Map(id → fields), covers: Y.Map(id → fields) }`. Every field is its own entry, so two
 * people can move one label and rename it at the same time.
 */
export const IMGX_MAP = 'imgx'
type Kind = 'labels' | 'covers'

export const getImgxMap = (doc: Y.Doc): Y.Map<unknown> => doc.getMap(IMGX_MAP)

function readKind<T>(entry: unknown, kind: Kind, parse: (raw: unknown) => T | null): T[] {
  const inner = entry instanceof Y.Map ? (entry.get(kind) as unknown) : null
  if (!(inner instanceof Y.Map)) return []
  const out: T[] = []
  inner.forEach((fields, id) => {
    const item = parse({ ...(fields instanceof Y.Map ? (fields.toJSON() as object) : {}), id })
    if (item) out.push(item)
  })
  return out
}
const asLabel = (raw: unknown): ImageLabel | null => imageLabelSchema.safeParse(raw).data ?? null
const asMode = (raw: unknown): CoverCardMode | undefined => COVER_CARD_MODES.find((m) => m === raw)
const asCover = (raw: unknown): ImageCover | null => imageCoverSchema.safeParse(raw).data ?? null

export function readExtras(doc: Y.Doc, imageId: string): ImageExtras {
  const entry = getImgxMap(doc).get(imageId)
  if (!entry) return NO_EXTRAS
  const labels = readKind(entry, 'labels', asLabel)
  // Two people may add a number at the same time: the shown numbers never repeat.
  const numbers = renumber(labels)
  const cards = asMode(entry instanceof Y.Map ? entry.get('cards') : null)
  return {
    labels: labels
      .map((l) => (numbers.has(l.id) ? { ...l, n: numbers.get(l.id) } : l))
      .sort((a, b) => (a.n ?? 1e9) - (b.n ?? 1e9) || a.id.localeCompare(b.id)),
    covers: readKind(entry, 'covers', asCover).sort((a, b) => a.id.localeCompare(b.id)),
    ...(cards ? { cards } : {}),
  }
}

/** Creates the maps when missing. Two people creating them at once is handled by `ensureKind`. */
function ensureKind(doc: Y.Doc, imageId: string, kind: Kind): Y.Map<unknown> {
  const root = getImgxMap(doc)
  let entry = root.get(imageId)
  if (!(entry instanceof Y.Map)) {
    entry = new Y.Map()
    root.set(imageId, entry)
  }
  const map = entry as Y.Map<unknown>
  let inner = map.get(kind)
  if (!(inner instanceof Y.Map)) {
    inner = new Y.Map()
    map.set(kind, inner)
  }
  return inner as Y.Map<unknown>
}

/** Prepares a picture when it is added, so that later nobody has to create (and overwrite) the maps. */
export function prepareExtras(doc: Y.Doc, imageId: string, origin: unknown = PAGE_LOCAL): void {
  doc.transact(() => {
    ensureKind(doc, imageId, 'labels')
    ensureKind(doc, imageId, 'covers')
  }, origin)
}

function put(doc: Y.Doc, imageId: string, kind: Kind, item: ImageLabel | ImageCover, max: number): boolean {
  let done = true
  doc.transact(() => {
    const map = ensureKind(doc, imageId, kind)
    const { id, ...fields } = item
    let entry = map.get(id)
    if (!(entry instanceof Y.Map)) {
      if (map.size >= max) {
        done = false
        return
      }
      entry = new Y.Map()
      map.set(id, entry)
    }
    const target = entry as Y.Map<unknown>
    for (const [key, value] of Object.entries(fields)) {
      if (JSON.stringify(target.get(key)) === JSON.stringify(value)) continue
      if (value === undefined) target.delete(key)
      else target.set(key, value)
    }
  }, PAGE_LOCAL)
  return done
}

function patch(doc: Y.Doc, imageId: string, kind: Kind, id: string, fields: Record<string, unknown>): void {
  const entry = getImgxMap(doc).get(imageId)
  const inner = entry instanceof Y.Map ? entry.get(kind) : null
  const item = inner instanceof Y.Map ? (inner.get(id) as unknown) : null
  // Deleted by someone else in the meantime: a late change must not bring half of it back.
  if (!(item instanceof Y.Map)) return
  doc.transact(() => {
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) item.delete(key)
      else item.set(key, value)
    }
  }, PAGE_LOCAL)
}

function remove(doc: Y.Doc, imageId: string, kind: Kind, ids: readonly string[]): void {
  const entry = getImgxMap(doc).get(imageId)
  const inner = entry instanceof Y.Map ? (entry.get(kind) as unknown) : null
  if (!(inner instanceof Y.Map)) return
  doc.transact(() => {
    for (const id of ids) inner.delete(id)
  }, PAGE_LOCAL)
}

export const addLabel = (doc: Y.Doc, imageId: string, l: ImageLabel) => put(doc, imageId, 'labels', l, MAX_LABELS)
export const addCover = (doc: Y.Doc, imageId: string, c: ImageCover) => put(doc, imageId, 'covers', c, MAX_COVERS)
export const patchLabel = (doc: Y.Doc, imageId: string, id: string, f: Partial<Omit<ImageLabel, 'id'>>) =>
  patch(doc, imageId, 'labels', id, f)
export const patchCover = (doc: Y.Doc, imageId: string, id: string, f: Partial<Omit<ImageCover, 'id'>>) =>
  patch(doc, imageId, 'covers', id, f)
export const removeLabels = (doc: Y.Doc, imageId: string, ids: readonly string[]) => remove(doc, imageId, 'labels', ids)
export const removeCovers = (doc: Y.Doc, imageId: string, ids: readonly string[]) => remove(doc, imageId, 'covers', ids)

/** Whether each cover is also a flashcard; the cards themselves follow from the page. */
export function setCoverCards(doc: Y.Doc, imageId: string, mode: CoverCardMode | null): void {
  doc.transact(() => {
    ensureKind(doc, imageId, 'covers')
    const entry = getImgxMap(doc).get(imageId) as Y.Map<unknown>
    if (mode) entry.set('cards', mode)
    else entry.delete('cards')
  }, PAGE_LOCAL)
}

/** Pictures that are on the page right now, in its text, in cards, or loose on a board. */
export function pictureIds(doc: Y.Doc): Set<string> {
  const out = new Set<string>()
  const walk = (node: Y.XmlFragment) => {
    for (const child of node.toArray()) {
      if (!(child instanceof Y.XmlElement)) continue
      if (child.nodeName === 'image') out.add(String(child.getAttribute('uid')))
      else walk(child)
    }
  }
  walk(doc.getXmlFragment(PAGE_CONTENT_FRAGMENT))
  for (const id of doc.getMap('board').keys()) {
    out.add(id)
    if (doc.share.has(`card:${id}`)) walk(doc.getXmlFragment(`card:${id}`))
  }
  return out
}

export function copyExtras(doc: Y.Doc, from: string, to: string): void {
  const { labels, covers } = readExtras(doc, from)
  doc.transact(() => {
    for (const l of labels) addLabel(doc, to, { ...l, id: crypto.randomUUID() })
    for (const c of covers) addCover(doc, to, { ...c, id: crypto.randomUUID() })
  }, PAGE_LOCAL)
}

/** For `pages.board_json.imgx`: only pictures that have something on them. */
export function extrasToJson(doc: Y.Doc): Record<string, ImageExtras> | null {
  const out: Record<string, ImageExtras> = {}
  if (!getImgxMap(doc).size) return null
  const present = pictureIds(doc)
  for (const id of getImgxMap(doc).keys()) {
    if (!present.has(id)) continue
    const extras = readExtras(doc, id)
    if (extras.labels.length || extras.covers.length) out[id] = extras
  }
  return Object.keys(out).length ? out : null
}

export function extrasFromJson(raw: unknown, imageId: string): ImageExtras {
  const entry = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[imageId] : null
  if (!entry || typeof entry !== 'object') return NO_EXTRAS
  const { labels, covers, cards } = entry as { labels?: unknown; covers?: unknown; cards?: unknown }
  const mode = asMode(cards)
  return {
    labels: Array.isArray(labels) ? labels.flatMap((l) => asLabel(l) ?? []).slice(0, MAX_LABELS) : [],
    covers: Array.isArray(covers) ? covers.flatMap((c) => asCover(c) ?? []).slice(0, MAX_COVERS) : [],
    ...(mode ? { cards: mode } : {}),
  }
}

/** Rebuilding a damaged page from its row. */
export function seedExtras(doc: Y.Doc, raw: unknown): void {
  if (!raw || typeof raw !== 'object') return
  for (const id of Object.keys(raw)) {
    const now = readExtras(doc, id)
    if (now.labels.length || now.covers.length) continue
    const { labels, covers, cards } = extrasFromJson(raw, id)
    labels.forEach((l) => addLabel(doc, id, l))
    covers.forEach((c) => addCover(doc, id, c))
    if (cards) setCoverCards(doc, id, cards)
  }
}
