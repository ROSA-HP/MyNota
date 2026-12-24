import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/authStore'
import { readCachedMedia, writeCachedMedia } from './mediaCache'
import { mediaLinkToken } from './mediaLink'
import { ImageError, processImage, sniffImage, type ProcessedImage } from './imageProcess'

/**
 * Stored pictures. A page only holds the id of a picture; the address is asked from the Edge
 * Function `media-sign`, works for an hour and is never saved anywhere.
 */
export const MEDIA_BUCKET = 'page-media'
const BATCH = 50
const EXPIRY_MARGIN_MS = 5 * 60_000

const cacheOwner = () => useAuth.getState().session?.user.id ?? 'link'

// ─── Signed addresses, asked for in groups ───────────────────────────────────────────────────

const signed = new Map<string, { url: string; until: number }>()
type Waiter = (url: string | null) => void
let queue = new Map<string, Waiter[]>()
let timer: ReturnType<typeof setTimeout> | null = null

async function flush(): Promise<void> {
  timer = null
  const batch = queue
  queue = new Map()
  const ids = [...batch.keys()]
  const token = mediaLinkToken()
  for (let i = 0; i < ids.length; i += BATCH) {
    const part = ids.slice(i, i + BATCH)
    let urls: Record<string, string> = {}
    let seconds = 0
    try {
      const { data, error } = await supabase.functions.invoke<{
        urls: Record<string, string>
        expiresIn: number
      }>('media-sign', { body: { mediaIds: part, ...(token ? { token } : {}) } })
      if (!error && data) ({ urls, expiresIn: seconds } = data)
    } catch {
      /* offline */
    }
    for (const id of part) {
      const url = urls[id] ?? null
      if (url) signed.set(id, { url, until: Date.now() + seconds * 1000 - EXPIRY_MARGIN_MS })
      batch.get(id)?.forEach((done) => done(url))
    }
  }
}

function signedUrl(id: string): Promise<string | null> {
  const known = signed.get(id)
  if (known && known.until > Date.now()) return Promise.resolve(known.url)
  return new Promise((resolve) => {
    queue.set(id, [...(queue.get(id) ?? []), resolve])
    timer ??= setTimeout(() => void flush(), 25)
  })
}

// ─── Pictures as blob addresses ──────────────────────────────────────────────────────────────

export type MediaState = { status: 'loading' | 'missing' | 'offline' } | { status: 'ready'; url: string }

/** The file itself, from this device or from storage. */
export async function loadMedia(id: string): Promise<Blob | 'missing' | 'offline'> {
  const owner = cacheOwner()
  const cached = await readCachedMedia(owner, id)
  if (cached) return cached
  const url = await signedUrl(id)
  if (!url) return navigator.onLine ? 'missing' : 'offline'
  try {
    const res = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' })
    if (!res.ok) {
      signed.delete(id)
      return 'missing'
    }
    const bytes = await res.arrayBuffer()
    // Whatever the server calls it: only a real picture is ever shown.
    const type = sniffImage(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)))
    if (!type) return 'missing'
    const blob = new Blob([bytes], { type })
    void writeCachedMedia(owner, id, blob)
    return blob
  } catch {
    return navigator.onLine ? 'missing' : 'offline'
  }
}

interface Entry {
  refs: number
  promise: Promise<MediaState>
  url?: string
}
const shown = new Map<string, Entry>()
const MAX_IDLE = 40

function acquire(id: string): Entry {
  let entry = shown.get(id)
  if (!entry) {
    const fresh: Entry = {
      refs: 0,
      promise: loadMedia(id).then((r) => {
        if (typeof r === 'string') {
          shown.delete(id)
          return { status: r }
        }
        fresh.url = URL.createObjectURL(r)
        return { status: 'ready', url: fresh.url }
      }),
    }
    entry = fresh
  }
  // Move to the end, so the ones not used for longest are first.
  shown.delete(id)
  shown.set(id, entry)
  entry.refs += 1
  return entry
}

function release(entry: Entry): void {
  entry.refs -= 1
  const idle = [...shown].filter(([, e]) => e.refs <= 0 && e.url)
  for (const [id, e] of idle.slice(0, Math.max(0, idle.length - MAX_IDLE))) {
    if (e.url) URL.revokeObjectURL(e.url)
    shown.delete(id)
  }
}

/** `active: false` waits, so pictures far down a long page are not loaded yet. */
export function useMediaUrl(id: string | null, active = true): MediaState & { retry: () => void } {
  const [state, setState] = useState<{ id: string | null; value: MediaState }>({ id, value: { status: 'loading' } })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!id || !active) return
    let alive = true
    const entry = acquire(id)
    void entry.promise.then((value) => {
      if (alive) setState({ id, value })
    })
    const again = () => setAttempt((n) => n + 1)
    window.addEventListener('online', again)
    return () => {
      alive = false
      window.removeEventListener('online', again)
      release(entry)
    }
  }, [id, active, attempt])
  const value: MediaState = state.id === id ? state.value : { status: 'loading' }
  return { ...value, retry: () => setAttempt((n) => n + 1) }
}

// ─── Uploading and removing ──────────────────────────────────────────────────────────────────

export type UploadProblem =
  | { kind: 'image'; problem: ImageError['problem'] }
  | { kind: 'quota'; scope: 'user' | 'map'; used: number; quota: number }
  | { kind: 'not_allowed' | 'off' | 'offline' | 'failed' }

export class UploadError extends Error {
  constructor(readonly info: UploadProblem) {
    super(info.kind)
  }
}

export interface StoredImage {
  id: string
  width: number
  height: number
}

export function uploadProblem(error: { code?: string; details?: string | null; message?: string }): UploadProblem {
  if (error.code === 'MN413') {
    try {
      const d = JSON.parse(error.details ?? '') as { scope?: string; used?: number; quota?: number }
      return { kind: 'quota', scope: d.scope === 'map' ? 'map' : 'user', used: Number(d.used) || 0, quota: Number(d.quota) || 0 }
    } catch {
      return { kind: 'quota', scope: 'user', used: 0, quota: 0 }
    }
  }
  if (error.code === 'MN403') return { kind: 'off' }
  if (error.code === '42501') return { kind: 'not_allowed' }
  return { kind: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'failed' }
}

export async function storeImage(mapId: string, pageId: string, image: ProcessedImage): Promise<StoredImage> {
  const { data, error } = await supabase.rpc('media_reserve', {
    p_map: mapId,
    p_page: pageId,
    p_bytes: image.blob.size,
    p_width: image.width,
    p_height: image.height,
    p_sha256: image.sha256,
    p_mime: image.mime,
  })
  if (error) throw new UploadError(uploadProblem(error))
  if (!data.reused) {
    const { error: failed } = await supabase.storage.from(MEDIA_BUCKET).upload(data.path, image.blob, {
      contentType: image.mime,
      cacheControl: '31536000',
      upsert: false,
    })
    // "Already there" means an earlier try did arrive.
    if (failed && !/exist|duplicate/i.test(failed.message)) {
      await supabase.rpc('media_release', { p_id: data.id })
      throw new UploadError({ kind: navigator.onLine ? 'failed' : 'offline' })
    }
  }
  void writeCachedMedia(cacheOwner(), data.id, image.blob)
  return { id: data.id, width: image.width, height: image.height }
}

/** The same picture work without uploading: for a page that exists only as a draft. */
export async function keepImageLocally(file: Blob): Promise<StoredImage> {
  let image: ProcessedImage
  try {
    image = await processImage(file)
  } catch (e) {
    throw e instanceof ImageError ? new UploadError({ kind: 'image', problem: e.problem }) : e
  }
  const id = crypto.randomUUID()
  await writeCachedMedia(cacheOwner(), id, image.blob)
  return { id, width: image.width, height: image.height }
}
export const localMedia = (id: string) => readCachedMedia(cacheOwner(), id)
export const putLocalMedia = (id: string, blob: Blob) => writeCachedMedia(cacheOwner(), id, blob)

export async function uploadImageFile(mapId: string, pageId: string, file: Blob): Promise<StoredImage> {
  let image: ProcessedImage
  try {
    image = await processImage(file)
  } catch (e) {
    throw e instanceof ImageError ? new UploadError({ kind: 'image', problem: e.problem }) : e
  }
  return storeImage(mapId, pageId, image)
}
