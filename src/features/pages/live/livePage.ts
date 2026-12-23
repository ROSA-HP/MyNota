import type { Schema } from '@tiptap/pm/model'
import * as Y from 'yjs'
import { fromBase64, isEmptyUpdate, toBase64 } from '@/features/workspace/live/codec'
import type { DocCache } from '@/features/workspace/live/docCache'
import type {
  ChannelStatus,
  DocStore,
  LiveMessage,
  LoadedDoc,
} from '@/features/workspace/live/transport'
import type { PageRow } from '@/lib/database.types'
import { getBoardMap } from '../board/boardModel'
import { boardJsonItems } from '../board/boardSnapshot'
import { hasMeaningfulContent } from '../snapshot'
import {
  MAX_PAGE_DB_UPDATE_BYTES,
  PAGE_CACHE,
  PAGE_LOCAL,
  PAGE_META_MAP,
  PAGE_REMOTE,
  PAGE_SEED,
  batchUpdatesUnderLimit,
  isPageFragmentEmpty,
  readPageMeta,
  seedPageDocFromRow,
  writePageMeta,
  type PageDocMeta,
} from './pageDoc'
import type { PagesChannel, PagesChannelFactory } from './pagesTransport'
import { touchPageCacheLru } from '../pageCacheLru'

export const PAGE_SEND_DELAY_MS = 150
export const PAGE_SAVE_DELAY_MS = 800
const RETRY_DELAY_MS = 5000
const CACHE_DELAY_MS = 1000
const MAX_MESSAGE_CHARS = 180_000
const COMPACT_AFTER = 100
const COMPACT_EVERY_MS = 60_000

export interface LivePageHooks {
  onMetaChange?(meta: PageDocMeta, origin: unknown): void
  onStatus?(status: ChannelStatus): void
  onSaving?(pending: boolean, failed: boolean): void
  /** Called if loaded Y.Doc was empty/corrupt while content_json held real content and was rebuilt. */
  onRecoveredFromSnapshot?(): void
  /** Called if a single atomic edit/paste exceeded the 4 MB Postgres limit and could not be saved. */
  onTooLargeUpdate?(): void
}

export interface LivePageDeps {
  store: DocStore
  cache?: DocCache
  channel?: PagesChannelFactory
  schema?: Schema
}

/**
 * Live Yjs session for one page (`doc_key = pageId`).
 * Reuses `map_docs` and `map_doc_updates` via `DocStore` + `dexieDocCache`, synced over `map:<mapId>:pages`.
 */
export class LivePage {
  readonly doc = new Y.Doc()
  status: ChannelStatus = 'connecting'

  private channel: PagesChannel | null = null
  private closed = false
  private loaded = false
  private needsResync = false
  private everJoined = false

  private outbox: Uint8Array[] = []
  private sendTimer: ReturnType<typeof setTimeout> | null = null
  private unsaved: Uint8Array[] = []
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private saving: Promise<void> | null = null
  private saveFailed = false
  private pullAfterSave = false
  private waiters: Array<{ resolve: () => void; reject: (e: unknown) => void }> = []

  private cacheTimer: ReturnType<typeof setTimeout> | null = null
  private savedCount = 0
  private lastCompact = 0
  private compacting = false

  constructor(
    readonly mapId: string,
    readonly pageId: string,
    readonly userId: string,
    private canEdit: boolean,
    private deps: LivePageDeps,
    private hooks: LivePageHooks = {},
    existingChannel?: PagesChannel | null,
  ) {
    this.channel = existingChannel ?? null
    this.attachDoc()
  }

  async load(row: PageRow | null): Promise<void> {
    if (this.closed) return
    const cached = this.deps.cache
      ? await this.deps.cache.load(this.userId, this.mapId)
      : new Map<string, Uint8Array>()

    let server: LoadedDoc[] | null = null
    let serverError: unknown = null
    try {
      server = await this.deps.store.load(this.mapId, [this.pageId])
    } catch (e) {
      serverError = e
    }
    if (this.closed) return

    const local = cached.get(this.pageId)
    if (!server && !local && !row?.content_json) throw serverError
    if (!server) this.needsResync = true

    if (local) safeApply(this.doc, local, PAGE_CACHE)

    const saved = server?.find((d) => d.key === this.pageId)
    const serverDoc = new Y.Doc()
    if (saved) {
      for (const u of [saved.state, ...saved.updates]) if (u) safeApply(serverDoc, u, PAGE_REMOTE)
      this.savedCount = saved.updates.length
    }
    safeApply(this.doc, Y.encodeStateAsUpdate(serverDoc), PAGE_REMOTE)

    const hasSnapshotContent = Boolean(
      row && (hasMeaningfulContent(row.content_json) || boardJsonItems(row.board_json).length > 0),
    )
    // A board whose main card is blank is still a full page: look at its items too.
    const docIsEmpty = isPageFragmentEmpty(this.doc) && getBoardMap(this.doc).size === 0
    if (this.deps.schema && row) {
      if (server && !saved && docIsEmpty) {
        // First time this page opens live: seed deterministically from its saved snapshot/title.
        seedPageDocFromRow(this.doc, this.deps.schema, row)
      } else if (saved && docIsEmpty && hasSnapshotContent) {
        // Safety net: server had a doc row, yet Yjs content came back empty/corrupt while snapshot has text.
        seedPageDocFromRow(this.doc, this.deps.schema, row)
        this.hooks.onRecoveredFromSnapshot?.()
      }
    }

    if (server) {
      this.saveMissing(serverDoc)
    }
    serverDoc.destroy()
    this.loaded = true

    if (!this.channel && this.deps.channel && !this.closed) {
      this.channel = this.deps.channel(
        this.mapId,
        (m) => this.receive(m),
        (s) => this.setStatus(s),
      )
    }
    if (this.deps.cache) {
      void touchPageCacheLru(this.userId, this.mapId, this.pageId)
    }
  }

  /**
   * Rebuilds the live Yjs fragment from a saved Postgres snapshot (`content_json` + `meta`),
   * queuing the update to sync peers & persist when `canEdit` is true.
   */
  restoreFromSnapshot(row: PageRow): boolean {
    if (!this.canEdit || this.closed || !this.deps.schema) return false
    if (
      !hasMeaningfulContent(row.content_json) &&
      !boardJsonItems(row.board_json).length &&
      !row.title.trim()
    )
      return false
    const schema = this.deps.schema
    this.doc.transact(() => {
      const frag = this.doc.getXmlFragment('content')
      if (frag.length > 0) frag.delete(0, frag.length)
      if (boardJsonItems(row.board_json).length) {
        const board = getBoardMap(this.doc)
        for (const id of [...board.keys()]) {
          const card = this.doc.getXmlFragment(`card:${id}`)
          if (card.length) card.delete(0, card.length)
          board.delete(id)
        }
      }
      seedPageDocFromRow(this.doc, schema, row)
    }, PAGE_LOCAL)
    return true
  }

  writeMeta(patch: Partial<Pick<PageRow, 'title' | 'icon' | 'settings'>>): void {
    if (!this.canEdit || this.closed) return
    writePageMeta(this.doc, patch, PAGE_LOCAL)
  }

  meta(): PageDocMeta {
    return readPageMeta(this.doc)
  }

  setCanEdit(canEdit: boolean): void {
    const upgraded = !this.canEdit && canEdit
    this.canEdit = canEdit
    if (upgraded && this.status === 'live' && this.loaded && !this.closed) {
      this.channel?.send({ t: 'sv', v: this.stateVectorPayload() })
    }
  }

  async resync(): Promise<void> {
    if (this.closed || !this.loaded) return
    let saved: LoadedDoc[]
    try {
      saved = await this.deps.store.load(this.mapId, [this.pageId])
    } catch {
      this.needsResync = true
      return
    }
    if (this.closed) return
    this.needsResync = false
    const d = saved.find((s) => s.key === this.pageId)
    const serverDoc = new Y.Doc()
    for (const u of d ? [d.state, ...d.updates] : []) if (u) safeApply(serverDoc, u, PAGE_REMOTE)
    safeApply(this.doc, Y.encodeStateAsUpdate(serverDoc), PAGE_REMOTE)
    this.saveMissing(serverDoc)
    serverDoc.destroy()
    if (this.unsaved.length) void this.saveNow()
  }

  hasUnsaved(): boolean {
    return this.unsaved.length > 0 || this.saving !== null
  }

  whenSaved(): Promise<void> {
    if (!this.hasUnsaved()) return Promise.resolve()
    if (this.saveFailed && !this.saving) return Promise.reject(new Error('not saved'))
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }))
  }

  saveNow(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = null
    return this.save()
  }

  close(opts?: { keepChannel?: boolean }): void {
    if (this.closed) return
    if (this.unsaved.length) void this.saveNow()
    void this.deps.cache?.save(
      this.userId,
      this.mapId,
      this.pageId,
      Y.encodeStateAsUpdate(this.doc),
    )
    this.closed = true
    if (!opts?.keepChannel) {
      this.channel?.close()
    }
    this.channel = null
    if (this.sendTimer) clearTimeout(this.sendTimer)
    if (this.saveTimer) clearTimeout(this.saveTimer)
    if (this.cacheTimer) clearTimeout(this.cacheTimer)
    this.doc.destroy()
  }

  /** Receives a broadcast message (exposed for channel sharing & unit testing). */
  receive(m: LiveMessage): void {
    if (this.closed) return
    switch (m.t) {
      case 'u':
        if (m.k === this.pageId) this.applyRemote(m.d)
        return
      case 'pull':
        if (m.k === this.pageId) void this.reloadFromServer()
        return
      case 'diff': {
        const d = m.v[this.pageId]
        if (d) this.applyRemote(d)
        return
      }
      case 'sv': {
        if (!this.canEdit || !this.loaded) return
        const sv = m.v[this.pageId]
        if (!sv) return
        let diff: Uint8Array
        try {
          diff = Y.encodeStateAsUpdate(this.doc, fromBase64(sv))
        } catch {
          return
        }
        if (!isEmptyUpdate(diff)) {
          const encoded = toBase64(diff)
          if (encoded.length <= MAX_MESSAGE_CHARS) {
            this.channel?.send({ t: 'diff', v: { [this.pageId]: encoded } })
          } else {
            this.channel?.send({ t: 'pull', k: this.pageId })
          }
        }
        if (!m.back) this.channel?.send({ t: 'sv', v: this.stateVectorPayload(), back: true })
      }
    }
  }

  setStatus(s: ChannelStatus): void {
    if (this.closed) return
    const rejoined = s === 'live' && this.everJoined
    if (s === 'live') this.everJoined = true
    this.status = s
    this.hooks.onStatus?.(s)
    if (s !== 'live') return
    if (rejoined || this.needsResync) void this.resync()
    else if (this.unsaved.length) void this.saveNow()
    if (this.canEdit && this.loaded) {
      this.channel?.send({ t: 'sv', v: this.stateVectorPayload() })
    }
  }

  private attachDoc(): void {
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (this.closed) return
      if (origin !== PAGE_REMOTE && origin !== PAGE_CACHE && origin !== PAGE_SEED) {
        if (update.byteLength > MAX_PAGE_DB_UPDATE_BYTES) {
          this.hooks.onTooLargeUpdate?.()
          this.hooks.onSaving?.(this.unsaved.length > 0, true)
        } else {
          this.queue(update, true)
        }
      }
      this.scheduleCache()
    })
    const meta = this.doc.getMap<unknown>(PAGE_META_MAP)
    meta.observe((_event, tr) => {
      if (this.closed || tr.origin === PAGE_CACHE) return
      this.hooks.onMetaChange?.(readPageMeta(this.doc), tr.origin)
    })
  }

  private saveMissing(serverDoc: Y.Doc): void {
    if (!this.canEdit) return
    const missing = Y.encodeStateAsUpdate(this.doc, Y.encodeStateVector(serverDoc))
    if (!isEmptyUpdate(missing)) this.queue(missing, false)
  }

  private queue(update: Uint8Array, sendToo: boolean): void {
    if (!this.canEdit || this.closed) return
    this.unsaved.push(update)
    this.hooks.onSaving?.(true, this.saveFailed)
    if (!this.saveTimer) {
      this.saveTimer = setTimeout(() => {
        this.saveTimer = null
        void this.save()
      }, PAGE_SAVE_DELAY_MS)
    }
    if (sendToo) {
      this.outbox.push(update)
      if (!this.sendTimer) {
        this.sendTimer = setTimeout(() => {
          this.sendTimer = null
          this.flushOutbox()
        }, PAGE_SEND_DELAY_MS)
      }
    }
  }

  private flushOutbox(): void {
    if (!this.outbox.length) return
    const data = toBase64(Y.mergeUpdates(this.outbox))
    this.outbox = []
    if (data.length > MAX_MESSAGE_CHARS) {
      this.pullAfterSave = true
    } else {
      this.channel?.send({ t: 'u', k: this.pageId, d: data })
    }
  }

  private async save(): Promise<void> {
    if (this.saving) {
      await this.saving.catch(() => undefined)
      if (this.unsaved.length && !this.saveTimer) return this.save()
      return
    }
    if (!this.unsaved.length) return
    this.saving = (async () => {
      const pendingCount = this.unsaved.length
      const snapshot = this.unsaved.slice(0, pendingCount)
      const { batches, oversized } = batchUpdatesUnderLimit(snapshot)
      if (oversized.length) {
        this.hooks.onTooLargeUpdate?.()
      }
      let failed = false
      try {
        for (const batch of batches) {
          await this.deps.store.push(this.mapId, this.pageId, batch)
          this.savedCount += 1
        }
        this.unsaved = this.unsaved.slice(pendingCount)
        if (this.pullAfterSave) {
          this.pullAfterSave = false
          this.channel?.send({ t: 'pull', k: this.pageId })
        }
        this.maybeCompact()
      } catch {
        failed = true
      }
      this.saveFailed = failed
      if (failed && !this.saveTimer && !this.closed) {
        this.saveTimer = setTimeout(() => {
          this.saveTimer = null
          void this.save()
        }, RETRY_DELAY_MS)
      }
    })()

    try {
      await this.saving
    } finally {
      this.saving = null
    }
    const done = this.unsaved.length === 0
    if (!this.closed) this.hooks.onSaving?.(!done, this.saveFailed)
    if (done) {
      this.waiters.forEach((w) => w.resolve())
      this.waiters = []
    } else if (this.saveFailed) {
      this.waiters.forEach((w) => w.reject(new Error('not saved')))
      this.waiters = []
    } else if (!this.saveTimer) {
      await this.save()
    }
  }

  private maybeCompact(): void {
    if (!this.canEdit || this.closed || this.compacting) return
    if (this.savedCount < COMPACT_AFTER) return
    if (Date.now() - this.lastCompact < COMPACT_EVERY_MS) return
    this.compacting = true
    this.lastCompact = Date.now()
    void (async () => {
      try {
        const [saved] = await this.deps.store.load(this.mapId, [this.pageId])
        if (!saved || this.closed) return
        for (const u of [saved.state, ...saved.updates]) if (u) safeApply(this.doc, u, PAGE_REMOTE)
        await this.deps.store.compact(
          this.mapId,
          this.pageId,
          Y.encodeStateAsUpdate(this.doc),
          saved.upto,
        )
        this.savedCount = 0
      } catch {
        /* retry on later save */
      } finally {
        this.compacting = false
      }
    })()
  }

  private applyRemote(data: string): void {
    try {
      safeApply(this.doc, fromBase64(data), PAGE_REMOTE)
    } catch {
      /* ignore malformed base64 */
    }
  }

  private async reloadFromServer(): Promise<void> {
    try {
      const [saved] = await this.deps.store.load(this.mapId, [this.pageId])
      if (!saved || this.closed) return
      for (const u of [saved.state, ...saved.updates]) if (u) safeApply(this.doc, u, PAGE_REMOTE)
    } catch {
      /* resync later */
    }
  }

  private stateVectorPayload(): Record<string, string> {
    return { [this.pageId]: toBase64(Y.encodeStateVector(this.doc)) }
  }

  private scheduleCache(): void {
    if (!this.deps.cache || this.cacheTimer) return
    this.cacheTimer = setTimeout(() => {
      this.cacheTimer = null
      if (!this.closed) {
        void this.deps.cache?.save(
          this.userId,
          this.mapId,
          this.pageId,
          Y.encodeStateAsUpdate(this.doc),
        )
      }
    }, CACHE_DELAY_MS)
  }
}

function safeApply(doc: Y.Doc, update: Uint8Array, origin: unknown): void {
  try {
    Y.applyUpdate(doc, update, origin)
  } catch {
    /* ignore broken remote update */
  }
}
