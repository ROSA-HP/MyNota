import { localDb } from '@/lib/localdb'

export const MAX_CACHED_PAGES = 50

export interface RecentPageEntry {
  pageId: string
  mapId: string
  openedAt: number
}

/**
 * Pure LRU updater returning the kept recent entries (<= max) and the evicted entries.
 */
export function updatePageCacheLru(
  current: RecentPageEntry[],
  entry: RecentPageEntry,
  max: number = MAX_CACHED_PAGES,
): { kept: RecentPageEntry[]; evicted: RecentPageEntry[] } {
  const filtered = current.filter((item) => item.pageId !== entry.pageId)
  const ordered = [entry, ...filtered].sort((a, b) => b.openedAt - a.openedAt)
  return {
    kept: ordered.slice(0, max),
    evicted: ordered.slice(max),
  }
}

const lruSettingId = (userId: string) => `${userId}:recentPages`

/**
 * Records a page open in the per-user LRU and evicts older cached page snapshots and
 * Y.Doc caches beyond the 50 most recently opened pages (preserving map docs).
 */
export async function touchPageCacheLru(
  userId: string,
  mapId: string,
  pageId: string,
  max: number = MAX_CACHED_PAGES,
): Promise<string[]> {
  try {
    const id = lruSettingId(userId)
    const raw = await localDb.settings.get(id)
    let list: RecentPageEntry[] = []
    if (raw?.value) {
      try {
        const parsed = JSON.parse(raw.value) as unknown
        if (Array.isArray(parsed)) {
          list = parsed.filter(
            (x): x is RecentPageEntry =>
              Boolean(x) &&
              typeof (x as RecentPageEntry).pageId === 'string' &&
              typeof (x as RecentPageEntry).mapId === 'string' &&
              typeof (x as RecentPageEntry).openedAt === 'number',
          )
        }
      } catch {
        list = []
      }
    }

    const { kept, evicted } = updatePageCacheLru(
      list,
      { pageId, mapId, openedAt: Date.now() },
      max,
    )

    await localDb.settings.put({ id, value: JSON.stringify(kept) })

    // Also include any overflow rows already in `localDb.pages` not in `kept`.
    const keptSet = new Set(kept.map((k) => k.pageId))
    const allUserPages = await localDb.pages.where('userId').equals(userId).toArray()
    const overflowRows = allUserPages
      .filter((p) => p.row.kind !== 'folder' && !keptSet.has(p.id))
      .sort((a, b) => a.cachedAt.localeCompare(b.cachedAt))

    const toEvictPageIds = new Set<string>(evicted.map((e) => e.pageId))
    const totalLeafAfter = kept.length + overflowRows.length
    if (totalLeafAfter > max) {
      const extraToDrop = totalLeafAfter - max
      for (const row of overflowRows.slice(0, extraToDrop)) {
        toEvictPageIds.add(row.id)
      }
    }

    if (toEvictPageIds.size > 0) {
      const docIds: string[] = []
      for (const evId of toEvictPageIds) {
        const ev = evicted.find((x) => x.pageId === evId)
        const evRow = allUserPages.find((p) => p.id === evId)
        const evMapId = ev?.mapId ?? evRow?.mapId ?? mapId
        docIds.push(`${userId}:${evMapId}:${evId}`)
      }
      await localDb.transaction('rw', [localDb.pages, localDb.docs], async () => {
        await localDb.pages.bulkDelete([...toEvictPageIds])
        await localDb.docs.bulkDelete(docIds)
      })
    }

    return [...toEvictPageIds]
  } catch {
    return []
  }
}
