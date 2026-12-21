import type { PageJsonContent, PageRow } from '@/lib/database.types'
import { usePagesStore } from '../pagesStore'

const DAILY_NAMESPACE = '8b5f6f3e-4d2c-51b0-9e77-2a19f08a4c11'

function sha1Bytes(data: Uint8Array): Uint8Array {
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64
  const padded = new Uint8Array(paddedLen)
  padded.set(data)
  padded[data.length] = 0x80
  const bitLen = data.length * 8
  const view = new DataView(padded.buffer)
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false)
  view.setUint32(paddedLen - 4, bitLen >>> 0, false)

  let h0 = 0x67452301
  let h1 = 0xefcdab89
  let h2 = 0x98badcfe
  let h3 = 0x10325476
  let h4 = 0xc3d2e1f0
  const w = new Int32Array(80)

  const rotl = (n: number, b: number) => ((n << b) | (n >>> (32 - b))) | 0

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getInt32(offset + i * 4, false)
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rotl((w[i - 3] ?? 0) ^ (w[i - 8] ?? 0) ^ (w[i - 14] ?? 0) ^ (w[i - 16] ?? 0), 1)
    }

    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4

    for (let i = 0; i < 80; i++) {
      let f: number
      let k: number
      if (i < 20) {
        f = (b & c) | (~b & d)
        k = 0x5a827999
      } else if (i < 40) {
        f = b ^ c ^ d
        k = 0x6ed9eba1
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d)
        k = 0x8f1bbcdc
      } else {
        f = b ^ c ^ d
        k = 0xca62c1d6
      }
      const temp = (rotl(a, 5) + f + e + k + (w[i] ?? 0)) | 0
      e = d
      d = c
      c = rotl(b, 30)
      b = a
      a = temp
    }

    h0 = (h0 + a) | 0
    h1 = (h1 + b) | 0
    h2 = (h2 + c) | 0
    h3 = (h3 + d) | 0
    h4 = (h4 + e) | 0
  }

  const out = new Uint8Array(20)
  const outView = new DataView(out.buffer)
  outView.setInt32(0, h0, false)
  outView.setInt32(4, h1, false)
  outView.setInt32(8, h2, false)
  outView.setInt32(12, h3, false)
  outView.setInt32(16, h4, false)
  return out
}

function uuidToBytes(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, '')
  const bytes = new Uint8Array(16)
  for (let i = 0; i < 16; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

function bytesToUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

/**
 * Deterministic UUID v5 for a Daily page in `(mapId, dateIso)` so two clients pressing Today
 * resolve to the exact same row id.
 */
export function dailyPageId(mapId: string, dateIso: string): string {
  const ns = uuidToBytes(DAILY_NAMESPACE)
  const name = new TextEncoder().encode(`${mapId}:${dateIso}`)
  const combined = new Uint8Array(ns.length + name.length)
  combined.set(ns)
  combined.set(name, ns.length)

  const hash = sha1Bytes(combined).slice(0, 16)
  hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x50 // version 5
  hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80 // RFC 4122 variant
  return bytesToUuid(hash)
}

export function formatLocalDateIso(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function shiftLocalDateIso(baseIso: string, deltaDays: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? new Date(`${baseIso}T12:00:00`) : new Date()
  base.setDate(base.getDate() + deltaDays)
  return formatLocalDateIso(base)
}

export function buildDailyPageContent(input: {
  noteHeading: string
  tasksHeading: string
  checklistSeed?: string
}): PageJsonContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: input.noteHeading }],
      },
      { type: 'paragraph' },
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: input.tasksHeading }],
      },
      {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: false },
            content: [
              {
                type: 'paragraph',
                content: input.checklistSeed ? [{ type: 'text', text: input.checklistSeed }] : [],
              },
            ],
          },
        ],
      },
    ],
  }
}

export async function ensureDailyFolder(mapId: string, folderTitle: string): Promise<PageRow | null> {
  const state = usePagesStore.getState()
  if (state.mapId !== mapId) return null
  const normalizedTarget = folderTitle.trim().toLowerCase()
  const existing = Object.values(state.pages).find((p) => {
    if (p.kind !== 'folder' || p.parent_id !== null) return false
    const t = p.title.trim().toLowerCase()
    return t === normalizedTarget || t === 'daily'
  })
  if (existing) return existing
  return state.createEntry({
    kind: 'folder',
    parentId: null,
    title: folderTitle,
    icon: 'lucide:calendar',
  })
}

export async function openOrCreateDailyPage(opts: {
  mapId: string
  dateIso: string
  lang: 'en' | 'ar' | 'de'
  folderTitle: string
  noteHeading: string
  tasksHeading: string
  checklistSeed?: string
}): Promise<PageRow | null> {
  const { mapId, dateIso, lang, folderTitle, noteHeading, tasksHeading, checklistSeed } = opts
  const id = dailyPageId(mapId, dateIso)
  const store = usePagesStore.getState()
  const byId = store.pages[id]
  if (byId && byId.kind !== 'folder') return byId

  const dailyFolder = await ensureDailyFolder(mapId, folderTitle)
  const afterFolder = usePagesStore.getState()
  const existingByName = Object.values(afterFolder.pages).find(
    (p) =>
      p.kind !== 'folder' &&
      p.title.trim() === dateIso &&
      (!dailyFolder || p.parent_id === dailyFolder.id),
  )
  if (existingByName) return existingByName

  const created = await afterFolder.createEntry({
    id,
    kind: 'page',
    parentId: dailyFolder?.id ?? null,
    title: dateIso,
    icon: 'lucide:calendar',
    settings: { lang },
    contentJson: buildDailyPageContent({ noteHeading, tasksHeading, checklistSeed }),
  })
  if (created) return created

  // Concurrent creation from another tab hits the primary key: refresh and open it cleanly.
  await usePagesStore.getState().refresh()
  const refreshed = usePagesStore.getState().pages[id]
  return refreshed && refreshed.kind !== 'folder' ? refreshed : null
}
