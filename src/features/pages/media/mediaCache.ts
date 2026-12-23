import { localDb, type CachedMedia } from '@/lib/localdb'

/** Pictures seen on this device, for offline use; the least recently used go first above 100 MB. */
export const MAX_CACHE_BYTES = 100 * 1024 * 1024

export function pickEvictions(
  entries: ReadonlyArray<Pick<CachedMedia, 'id' | 'bytes' | 'lastUsed'>>,
  max = MAX_CACHE_BYTES,
): string[] {
  let total = entries.reduce((sum, e) => sum + e.bytes, 0)
  const out: string[] = []
  for (const e of [...entries].sort((a, b) => a.lastUsed - b.lastUsed)) {
    if (total <= max) break
    out.push(e.id)
    total -= e.bytes
  }
  return out
}

const key = (owner: string, mediaId: string) => `${owner}:${mediaId}`

export async function readCachedMedia(owner: string, mediaId: string): Promise<Blob | null> {
  try {
    const row = await localDb.mediaCache.get(key(owner, mediaId))
    if (!row) return null
    void localDb.mediaCache.update(row.id, { lastUsed: Date.now() })
    return row.blob
  } catch {
    return null
  }
}

export async function writeCachedMedia(owner: string, mediaId: string, blob: Blob): Promise<void> {
  try {
    await localDb.mediaCache.put({
      id: key(owner, mediaId),
      userId: owner,
      blob,
      bytes: blob.size,
      lastUsed: Date.now(),
    })
    const sizes: Array<Pick<CachedMedia, 'id' | 'bytes' | 'lastUsed'>> = []
    await localDb.mediaCache.each(({ id, bytes, lastUsed }) => sizes.push({ id, bytes, lastUsed }))
    const old = pickEvictions(sizes)
    if (old.length) await localDb.mediaCache.bulkDelete(old)
  } catch {
    /* private window or full disk: the picture still shows, only not offline */
  }
}
