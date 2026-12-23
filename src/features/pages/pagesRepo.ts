import type { PageOutlineItem, PageRow, PageSettings } from '@/lib/database.types'
import { localDb } from '@/lib/localdb'
import { supabase } from '@/lib/supabase'
import { MAX_CACHED_PAGES, touchPageCacheLru } from './pageCacheLru'
import type { PageSnapshotPayload } from './types'

const PAGE_COLUMNS_LEGACY =
  'id, map_id, parent_id, sort_order, kind, title, icon, settings, outline, body_text, content_json, word_count, created_by, updated_by, created_at, updated_at'

export const PAGE_COLUMNS = `${PAGE_COLUMNS_LEGACY}, deleted_at, board_json`

/** Columns this database does not have yet (its newest migrations are not applied). */
const missing = { deletedAt: false, boardJson: false }

function pageColumns(): string {
  return [
    PAGE_COLUMNS_LEGACY,
    ...(missing.deletedAt ? [] : ['deleted_at']),
    ...(missing.boardJson ? [] : ['board_json']),
  ].join(', ')
}

function errorText(err: unknown): { code: string; message: string } {
  const e = (err ?? {}) as { code?: string; message?: string }
  return { code: e.code ?? '', message: typeof e.message === 'string' ? e.message : '' }
}

function isMissingDeletedAtError(err: unknown): boolean {
  const { code, message } = errorText(err)
  return message.includes('deleted_at') || (code === '42703' && !message.includes('board_json'))
}

function isMissingBoardJsonError(err: unknown): boolean {
  return errorText(err).message.includes('board_json')
}

/** Remembers which column the database lacks. True when the request is worth repeating. */
function noteMissingColumn(err: unknown): boolean {
  if (!missing.boardJson && isMissingBoardJsonError(err)) return (missing.boardJson = true)
  if (!missing.deletedAt && isMissingDeletedAtError(err)) return (missing.deletedAt = true)
  return false
}

export async function fetchPages(mapId: string, userId?: string | null): Promise<PageRow[]> {
  const query = () => {
    const base = supabase.from('pages').select(pageColumns()).eq('map_id', mapId)
    return (missing.deletedAt ? base : base.is('deleted_at', null))
      .order('sort_order')
      .order('created_at')
  }
  let res = await query()
  // An older database: ask again without the column it does not know (at most two of them).
  for (let i = 0; res.error && i < 2 && noteMissingColumn(res.error); i += 1) res = await query()
  if (res.error) throw res.error
  const rows = ((res.data ?? []) as unknown as PageRow[]).filter((r) => !r.deleted_at)
  if (userId) void cachePages(mapId, userId, rows)
  return rows
}

export async function fetchDeletedPages(mapId: string): Promise<PageRow[]> {
  const { data, error } = await supabase
    .from('pages')
    .select(pageColumns())
    .eq('map_id', mapId)
    .not('deleted_at', 'is', null)
    .order('deleted_at', { ascending: false })
  if (error) {
    if (isMissingDeletedAtError(error)) return []
    throw error
  }
  return ((data ?? []) as unknown as PageRow[]).filter((r) => Boolean(r.deleted_at))
}

export async function cachePages(mapId: string, userId: string, rows: PageRow[]): Promise<void> {
  try {
    const cachedAt = new Date().toISOString()
    // Store folders + up to MAX_CACHED_PAGES most recently updated leaf pages for this map.
    const folders = rows.filter((r) => r.kind === 'folder')
    const leaves = rows
      .filter((r) => r.kind !== 'folder')
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, MAX_CACHED_PAGES)
    const toStore = [...folders, ...leaves]

    await localDb.transaction('rw', localDb.pages, async () => {
      await localDb.pages.where('[userId+mapId]').equals([userId, mapId]).delete()
      if (toStore.length) {
        await localDb.pages.bulkPut(
          toStore.map((row) => ({
            id: row.id,
            userId,
            mapId,
            row,
            cachedAt,
          })),
        )
      }
    })
  } catch {
    /* IndexedDB cache is optional */
  }
}

export async function cachePage(userId: string, row: PageRow): Promise<void> {
  try {
    await localDb.pages.put({
      id: row.id,
      userId,
      mapId: row.map_id,
      row,
      cachedAt: new Date().toISOString(),
    })
    if (row.kind !== 'folder') {
      await touchPageCacheLru(userId, row.map_id, row.id, MAX_CACHED_PAGES)
    }
  } catch {
    /* IndexedDB cache is optional */
  }
}

export async function removeCachedPages(ids: string[]): Promise<void> {
  if (!ids.length) return
  try {
    await localDb.pages.bulkDelete(ids)
  } catch {
    /* IndexedDB cache is optional */
  }
}

export async function readCachedPages(mapId: string, userId: string): Promise<PageRow[]> {
  try {
    const cached = await localDb.pages.where('[userId+mapId]').equals([userId, mapId]).toArray()
    return cached
      .map((c) => c.row)
      .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
  } catch {
    return []
  }
}

export async function insertPageRow(
  row: Pick<PageRow, 'id' | 'map_id' | 'parent_id' | 'sort_order' | 'kind' | 'title'> &
    Partial<
      Pick<
        PageRow,
        'icon' | 'settings' | 'outline' | 'body_text' | 'content_json' | 'board_json' | 'word_count'
      >
    >,
): Promise<PageRow> {
  const { data, error } = await supabase
    .from('pages')
    .insert({
      id: row.id,
      map_id: row.map_id,
      parent_id: row.parent_id,
      sort_order: row.sort_order,
      kind: row.kind,
      title: row.title,
      icon: row.icon ?? null,
      settings: (row.settings ?? {}) as PageSettings,
      outline: (row.outline ?? []) as PageOutlineItem[],
      body_text: row.body_text ?? '',
      content_json: row.content_json ?? null,
      ...(row.board_json && !missing.boardJson ? { board_json: row.board_json } : {}),
      word_count: row.word_count ?? 0,
    })
    .select(pageColumns())
    .single()
  if (error) throw error
  return data as unknown as PageRow
}

export async function insertPageRows(rows: PageRow[]): Promise<void> {
  if (!rows.length) return
  const payload = rows.map((r) => ({
    id: r.id,
    map_id: r.map_id,
    parent_id: r.parent_id,
    sort_order: r.sort_order,
    kind: r.kind,
    title: r.title,
    icon: r.icon,
    settings: r.settings,
    outline: r.outline,
    body_text: r.body_text,
    content_json: r.content_json,
    ...(r.board_json && !missing.boardJson ? { board_json: r.board_json } : {}),
    word_count: r.word_count,
  }))
  const { error } = await supabase.from('pages').insert(payload)
  if (error) throw error
}

export async function updatePageRow(
  id: string,
  patch: Partial<Pick<PageRow, 'parent_id' | 'sort_order' | 'title' | 'icon' | 'settings'>>,
): Promise<void> {
  const { error } = await supabase.from('pages').update(patch).eq('id', id)
  if (error) throw error
}

export async function updatePageOrders(
  updates: Array<{ id: string; parent_id: string | null; sort_order: number }>,
): Promise<void> {
  for (const u of updates) {
    const { error } = await supabase
      .from('pages')
      .update({ parent_id: u.parent_id, sort_order: u.sort_order })
      .eq('id', u.id)
    if (error) throw error
  }
}

export async function savePageSnapshotRow(snapshot: PageSnapshotPayload): Promise<void> {
  const save = () =>
    supabase
      .from('pages')
      .update({
        title: snapshot.title,
        outline: snapshot.outline,
        body_text: snapshot.body_text,
        content_json: snapshot.content_json,
        ...(snapshot.board_json !== undefined && !missing.boardJson
          ? { board_json: snapshot.board_json }
          : {}),
        word_count: snapshot.word_count,
      })
      .eq('id', snapshot.id)
  let { error } = await save()
  // Never lose the page's text because one newer column is missing.
  if (error && noteMissingColumn(error)) ({ error } = await save())
  if (error) throw error
}

export async function softDeletePageRows(ids: string[], deletedAt: string): Promise<boolean> {
  if (!ids.length) return true
  const { error } = await supabase.from('pages').update({ deleted_at: deletedAt }).in('id', ids)
  if (error) {
    if (isMissingDeletedAtError(error)) return false
    throw error
  }
  return true
}

export async function restorePageRows(ids: string[]): Promise<void> {
  if (!ids.length) return
  const { error } = await supabase.from('pages').update({ deleted_at: null }).in('id', ids)
  if (error && !isMissingDeletedAtError(error)) throw error
}

export async function purgeExpiredDeletedPages(mapId: string): Promise<number> {
  const { data, error } = await supabase.rpc('purge_expired_deleted_pages', { p_map: mapId })
  if (error) return 0
  return typeof data === 'number' ? data : 0
}

export async function deletePageRows(ids: string[]): Promise<void> {
  if (!ids.length) return
  const { error } = await supabase.from('pages').delete().in('id', ids)
  if (error) throw error
}

export async function fetchPageRefs(mapId: string): Promise<import('@/lib/database.types').PageRefRow[]> {
  const { data, error } = await supabase
    .from('page_refs')
    .select('map_id, page_id, target_kind, target_id, target_uid')
    .eq('map_id', mapId)
  if (error) throw error
  return (data ?? []) as import('@/lib/database.types').PageRefRow[]
}

export async function syncPageRefsDiff(
  mapId: string,
  pageId: string,
  toAdd: Array<{ target_kind: import('@/lib/database.types').PageRefKind; target_id: string; target_uid: string }>,
  toRemove: Array<{ target_kind: import('@/lib/database.types').PageRefKind; target_id: string; target_uid: string }>,
): Promise<void> {
  if (toRemove.length > 0) {
    for (const r of toRemove) {
      const { error } = await supabase
        .from('page_refs')
        .delete()
        .eq('map_id', mapId)
        .eq('page_id', pageId)
        .eq('target_kind', r.target_kind)
        .eq('target_id', r.target_id)
        .eq('target_uid', r.target_uid)
      if (error) throw error
    }
  }
  if (toAdd.length > 0) {
    const rows = toAdd.map((r) => ({
      map_id: mapId,
      page_id: pageId,
      target_kind: r.target_kind,
      target_id: r.target_id,
      target_uid: r.target_uid,
    }))
    const { error } = await supabase.from('page_refs').insert(rows)
    if (error) throw error
  }
}

export async function fetchPageBacklinks(
  mapId: string,
  kind: import('@/lib/database.types').PageRefKind,
  targetId: string,
  targetUid = '',
): Promise<import('@/lib/database.types').PageBacklinkRow[]> {
  const { data, error } = await supabase.rpc('page_backlinks', {
    p_map: mapId,
    p_kind: kind,
    p_id: targetId,
    p_uid: targetUid,
  })
  if (error) throw error
  return (data ?? []) as import('@/lib/database.types').PageBacklinkRow[]
}
