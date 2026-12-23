import type { Schema } from '@tiptap/pm/model'
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import type { PageJsonContent, PageRow, PageSettings } from '@/lib/database.types'
import { seedBoardFromJson } from '../board/boardSnapshot'
import { EMPTY_PAGE_DOC } from '../types'

export const PAGE_CONTENT_FRAGMENT = 'content'
export const PAGE_META_MAP = 'meta'

/** Transaction origin for local edits made on this device. */
export const PAGE_LOCAL = 'mynota:page:local'
/** Transaction origin for seeding from a saved Postgres snapshot (deterministic, not undone). */
export const PAGE_SEED = 'mynota:page:seed'
/** Transaction origin for updates received from remote peers or the server. */
export const PAGE_REMOTE = 'mynota:page:remote'
/** Transaction origin for hydrating from IndexedDB device cache. */
export const PAGE_CACHE = 'mynota:page:cache'

/** Postgres check constraint on map_doc_updates.data is 4 MiB; stay safely under it. */
export const MAX_PAGE_DB_UPDATE_BYTES = 3_900_000

function hash32(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h || 1
}

/** Deterministic clientID from pageId so concurrent seed conversions from content_json match. */
export function pageSeedClientId(pageId: string): number {
  return hash32(`page:${pageId}`)
}

export interface PageDocMeta {
  title?: string
  icon?: string | null
  settings?: PageSettings
}

export function readPageMeta(doc: Y.Doc): PageDocMeta {
  const meta = doc.getMap<unknown>(PAGE_META_MAP)
  const out: PageDocMeta = {}
  const title = meta.get('title')
  if (typeof title === 'string') out.title = title
  const icon = meta.get('icon')
  if (typeof icon === 'string' || icon === null) out.icon = icon
  const settings = meta.get('settings')
  if (settings && typeof settings === 'object' && !Array.isArray(settings)) {
    out.settings = settings as PageSettings
  }
  return out
}

export function writePageMeta(
  doc: Y.Doc,
  patch: Partial<Pick<PageRow, 'title' | 'icon' | 'settings'>>,
  origin: unknown = PAGE_LOCAL,
): void {
  const meta = doc.getMap<unknown>(PAGE_META_MAP)
  doc.transact(() => {
    if (patch.title !== undefined && meta.get('title') !== patch.title) {
      meta.set('title', patch.title)
    }
    if (patch.icon !== undefined && meta.get('icon') !== patch.icon) {
      meta.set('icon', patch.icon)
    }
    if (
      patch.settings !== undefined &&
      JSON.stringify(meta.get('settings')) !== JSON.stringify(patch.settings)
    ) {
      meta.set('settings', patch.settings)
    }
  }, origin)
}

/** Checks whether the Yjs XML fragment `content` has no content or only a blank paragraph. */
export function isPageFragmentEmpty(doc: Y.Doc): boolean {
  const fragment = doc.getXmlFragment(PAGE_CONTENT_FRAGMENT)
  if (fragment.length === 0) return true
  if (fragment.length > 1) return false
  const first = fragment.get(0)
  if (first instanceof Y.XmlElement) {
    return first.nodeName === 'paragraph' && first.length === 0
  }
  return false
}

export function pageDocToJson(doc: Y.Doc): PageJsonContent {
  const fragment = doc.getXmlFragment(PAGE_CONTENT_FRAGMENT)
  if (fragment.length === 0) return EMPTY_PAGE_DOC
  return yXmlFragmentToProsemirrorJSON(fragment) as PageJsonContent
}

/**
 * Deterministically seeds `doc` from a saved Postgres page row (`content_json`, `title`, `icon`,
 * `settings`) using a `clientID` derived from `row.id` so two devices converting simultaneously
 * emit identical Yjs updates without duplicating blocks.
 */
export function seedPageDocFromRow(
  doc: Y.Doc,
  schema: Schema,
  row: Pick<PageRow, 'id' | 'title' | 'icon' | 'settings' | 'content_json' | 'board_json'>,
): void {
  const tmp = new Y.Doc({ gc: false })
  tmp.clientID = pageSeedClientId(row.id)
  tmp.transact(() => {
    const meta = tmp.getMap<unknown>(PAGE_META_MAP)
    meta.set('title', row.title)
    meta.set('icon', row.icon)
    meta.set('settings', row.settings)
    if (row.content_json && row.content_json.type === 'doc') {
      const fragment = tmp.getXmlFragment(PAGE_CONTENT_FRAGMENT)
      prosemirrorJSONToYXmlFragment(schema, row.content_json, fragment)
    }
  })
  if (row.board_json) seedBoardFromJson(tmp, schema, row.board_json)
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(tmp), PAGE_SEED)
  tmp.destroy()
}

/**
 * Groups queued Yjs updates into merged chunks each strictly <= `maxBytes` so a burst of edits
 * never trips the 4 MB `map_doc_updates` check constraint. Reports oversized single updates.
 */
export function batchUpdatesUnderLimit(
  updates: Uint8Array[],
  maxBytes = MAX_PAGE_DB_UPDATE_BYTES,
): { batches: Uint8Array[]; oversized: Uint8Array[] } {
  const batches: Uint8Array[] = []
  const oversized: Uint8Array[] = []
  let current: Uint8Array[] = []
  let approxSize = 0

  const flushCurrent = () => {
    if (!current.length) return
    const first = current[0]
    const merged = current.length === 1 && first ? first : Y.mergeUpdates(current)
    if (merged.byteLength <= maxBytes) {
      batches.push(merged)
    } else if (current.length === 1) {
      oversized.push(merged)
    } else {
      // Fallback: push individual updates that fit when combined overhead exceeded limit.
      for (const u of current) {
        if (u.byteLength <= maxBytes) batches.push(u)
        else oversized.push(u)
      }
    }
    current = []
    approxSize = 0
  }

  for (const u of updates) {
    if (u.byteLength > maxBytes) {
      flushCurrent()
      oversized.push(u)
      continue
    }
    if (current.length > 0 && approxSize + u.byteLength > maxBytes) {
      flushCurrent()
    }
    current.push(u)
    approxSize += u.byteLength
  }
  flushCurrent()
  return { batches, oversized }
}
