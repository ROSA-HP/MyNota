import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { getPageSchema } from '@/features/pages/editor/extensions'
import { LivePage, PAGE_SAVE_DELAY_MS, PAGE_SEND_DELAY_MS } from '@/features/pages/live/livePage'
import {
  PAGE_CONTENT_FRAGMENT,
  batchUpdatesUnderLimit,
  isPageFragmentEmpty,
  pageDocToJson,
  seedPageDocFromRow,
} from '@/features/pages/live/pageDoc'
import type { PagesChannelFactory } from '@/features/pages/live/pagesTransport'
import type { ChannelStatus, DocStore, LiveMessage, LoadedDoc } from '@/features/workspace/live/transport'
import type { PageRow } from '@/lib/database.types'

const MAP_ID = '11111111-1111-4111-8111-111111111111'
const PAGE_ID = '22222222-2222-4222-8222-222222222222'
const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

function makeRow(overrides: Partial<PageRow> = {}): PageRow {
  const now = '2026-11-05T10:00:00.000Z'
  return {
    id: PAGE_ID,
    map_id: MAP_ID,
    parent_id: null,
    sort_order: 0,
    kind: 'page',
    title: 'Chapter Notes',
    icon: null,
    settings: {},
    outline: [],
    body_text: '',
    content_json: null,
    word_count: 0,
    created_by: USER_A,
    updated_by: USER_A,
    created_at: now,
    updated_at: now,
    ...overrides,
  }
}

class MemoryDocStore implements DocStore {
  docs = new Map<string, { state: Uint8Array | null; updates: Uint8Array[]; upto: number }>()
  offline = false

  async load(mapId: string, keys: string[]): Promise<LoadedDoc[]> {
    if (this.offline) throw new Error('offline')
    const out: LoadedDoc[] = []
    for (const k of keys) {
      const entry = this.docs.get(`${mapId}:${k}`)
      if (!entry) continue
      out.push({ key: k, state: entry.state, updates: [...entry.updates], upto: entry.upto })
    }
    return out
  }

  async push(mapId: string, key: string, update: Uint8Array): Promise<number> {
    if (this.offline) throw new Error('offline')
    const id = `${mapId}:${key}`
    const entry = this.docs.get(id) ?? { state: null, updates: [], upto: 0 }
    entry.updates.push(update)
    entry.upto += 1
    this.docs.set(id, entry)
    return entry.upto
  }

  async compact(mapId: string, key: string, state: Uint8Array, upto: number): Promise<boolean> {
    const id = `${mapId}:${key}`
    const entry = this.docs.get(id)
    if (!entry) return false
    entry.state = state
    entry.updates = []
    entry.upto = upto
    return true
  }
}

class MemoryBus {
  peers = new Set<{
    onMessage: (m: LiveMessage) => void
    onStatus: (s: ChannelStatus) => void
    live: boolean
  }>()

  factory: PagesChannelFactory = (_mapId, onMessage, onStatus) => {
    const peer = { onMessage, onStatus, live: true }
    this.peers.add(peer)
    queueMicrotask(() => onStatus('live'))
    return {
      send: (msg) => {
        if (!peer.live) return false
        for (const other of this.peers) {
          if (other !== peer && other.live) other.onMessage(msg)
        }
        return true
      },
      sendTreeChanged: () => true,
      close: () => {
        this.peers.delete(peer)
      },
    }
  }
}

describe('LivePage sync and safety guards', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('converges text & meta across two peers', async () => {
    const store = new MemoryDocStore()
    const bus = new MemoryBus()
    const row = makeRow()

    const a = new LivePage(MAP_ID, PAGE_ID, USER_A, true, {
      store,
      channel: bus.factory,
      schema: getPageSchema(),
    })
    const b = new LivePage(MAP_ID, PAGE_ID, USER_B, true, {
      store,
      channel: bus.factory,
      schema: getPageSchema(),
    })

    await a.load(row)
    await b.load(row)
    await vi.advanceTimersByTimeAsync(10)

    const pA = new Y.XmlElement('paragraph')
    pA.insert(0, [new Y.XmlText('Hello from A')])
    a.doc.getXmlFragment(PAGE_CONTENT_FRAGMENT).insert(0, [pA])
    a.writeMeta({ title: 'Title from A' })

    await vi.advanceTimersByTimeAsync(PAGE_SEND_DELAY_MS + 20)
    await vi.advanceTimersByTimeAsync(PAGE_SAVE_DELAY_MS + 20)

    expect(b.meta().title).toBe('Title from A')
    const jsonB = pageDocToJson(b.doc)
    expect(JSON.stringify(jsonB)).toContain('Hello from A')

    a.close()
    b.close()
  })

  it('blocks edits from viewers and unlocks via setCanEdit(true)', async () => {
    const store = new MemoryDocStore()
    const bus = new MemoryBus()
    const row = makeRow()
    const viewer = new LivePage(MAP_ID, PAGE_ID, USER_B, false, {
      store,
      channel: bus.factory,
      schema: getPageSchema(),
    })
    await viewer.load(row)
    await vi.advanceTimersByTimeAsync(10)

    viewer.writeMeta({ title: 'Hack attempt' })
    await vi.advanceTimersByTimeAsync(PAGE_SAVE_DELAY_MS + 20)
    expect(viewer.meta().title).toBe('Chapter Notes')
    expect(store.docs.get(`${MAP_ID}:${PAGE_ID}`)).toBeUndefined()

    viewer.setCanEdit(true)
    viewer.writeMeta({ title: 'Promoted editor' })
    await vi.advanceTimersByTimeAsync(PAGE_SAVE_DELAY_MS + 20)
    expect(viewer.meta().title).toBe('Promoted editor')
    expect(store.docs.get(`${MAP_ID}:${PAGE_ID}`)?.updates.length).toBeGreaterThan(0)

    viewer.close()
  })

  it('merges offline edits when store & channel come back online', async () => {
    const store = new MemoryDocStore()
    const bus = new MemoryBus()
    const row = makeRow()
    const page = new LivePage(MAP_ID, PAGE_ID, USER_A, true, {
      store,
      channel: bus.factory,
      schema: getPageSchema(),
    })
    await page.load(row)

    store.offline = true
    page.setStatus('offline')
    page.writeMeta({ title: 'Offline Draft' })
    await vi.advanceTimersByTimeAsync(PAGE_SAVE_DELAY_MS + 20)
    expect(page.hasUnsaved()).toBe(true)

    store.offline = false
    page.setStatus('live')
    await vi.advanceTimersByTimeAsync(50)
    expect(page.hasUnsaved()).toBe(false)
    const entry = store.docs.get(`${MAP_ID}:${PAGE_ID}`)
    expect(entry).toBeDefined()
    const reloaded = new Y.Doc()
    for (const u of entry?.updates ?? []) Y.applyUpdate(reloaded, u)
    expect(reloaded.getMap('meta').get('title')).toBe('Offline Draft')
    reloaded.destroy()

    page.close()
  })

  it('seeds deterministically from content_json without duplicating blocks across devices', () => {
    const schema = getPageSchema()
    const row = makeRow({
      title: 'Thermodynamics',
      content_json: {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1, uid: '11111111-1111-4111-8111-000000000001' },
            content: [{ type: 'text', text: 'First Law' }],
          },
          {
            type: 'paragraph',
            attrs: { uid: '11111111-1111-4111-8111-000000000002' },
            content: [{ type: 'text', text: 'Energy is conserved.' }],
          },
        ],
      },
    })

    const doc1 = new Y.Doc()
    const doc2 = new Y.Doc()
    seedPageDocFromRow(doc1, schema, row)
    seedPageDocFromRow(doc2, schema, row)

    expect(Y.encodeStateAsUpdate(doc1)).toEqual(Y.encodeStateAsUpdate(doc2))
    const merged = new Y.Doc()
    Y.applyUpdate(merged, Y.encodeStateAsUpdate(doc1))
    Y.applyUpdate(merged, Y.encodeStateAsUpdate(doc2))
    expect(merged.getXmlFragment(PAGE_CONTENT_FRAGMENT).length).toBe(2)

    doc1.destroy()
    doc2.destroy()
    merged.destroy()
  })

  it('recovers empty/corrupt Y.Doc from content_json snapshot and invokes hook', async () => {
    const store = new MemoryDocStore()
    const emptyDoc = new Y.Doc()
    emptyDoc.getMap('meta').set('title', 'Empty')
    store.docs.set(`${MAP_ID}:${PAGE_ID}`, {
      state: Y.encodeStateAsUpdate(emptyDoc),
      updates: [],
      upto: 1,
    })
    emptyDoc.destroy()

    const recovered = vi.fn()
    const row = makeRow({
      content_json: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { uid: 'aaaaaaaa-1111-4111-8111-111111111111' },
            content: [{ type: 'text', text: 'Recovered paragraph' }],
          },
        ],
      },
    })

    const lp = new LivePage(
      MAP_ID,
      PAGE_ID,
      USER_A,
      true,
      { store, schema: getPageSchema() },
      { onRecoveredFromSnapshot: recovered },
    )
    await lp.load(row)
    expect(recovered).toHaveBeenCalledTimes(1)
    expect(isPageFragmentEmpty(lp.doc)).toBe(false)
    expect(JSON.stringify(pageDocToJson(lp.doc))).toContain('Recovered paragraph')
    lp.close()
  })

  it('batches updates strictly under the 4 MB limit and flags oversized single updates', () => {
    const small1 = new Uint8Array(600)
    const small2 = new Uint8Array(600)
    const huge = new Uint8Array(1500)
    const { batches, oversized } = batchUpdatesUnderLimit([small1, small2, huge], 1000)

    expect(oversized).toHaveLength(1)
    expect(oversized[0]!.byteLength).toBe(1500)
    expect(batches.length).toBeGreaterThanOrEqual(2)
    for (const b of batches) expect(b.byteLength).toBeLessThanOrEqual(1000)
  })
})
