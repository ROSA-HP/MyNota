import { requestMediaCleanup } from './media/mediaCleanup'
import { create } from 'zustand'
import type { NotebookLookSettings, PageKind, PageRow, PageSettings } from '@/lib/database.types'
import { getStoredNotesPreferences } from '@/lib/preferences'
import { NOTEBOOK_LOOKS, findMapDefaultHolderId, resolveMapDefaultLook } from './notebook/looks'
import { sanitizeLookPatch } from './notebook/settings'
import {
  cachePage,
  deletePageRows,
  fetchDeletedPages,
  fetchPages,
  insertPageRow,
  insertPageRows,
  purgeExpiredDeletedPages,
  readCachedPages,
  removeCachedPages,
  restorePageRows,
  savePageSnapshotRow,
  softDeletePageRows,
  syncPageRefsDiff,
  updatePageOrders,
  updatePageRow,
} from './pagesRepo'
import {
  buildPageSnapshot,
  countWords,
  diffPageRefs,
  extractBodyText,
  extractOutline,
  extractPageRefs,
  pageRowDoc,
  wholePageDoc,
  snapshotFingerprint,
  type ExtractedRef,
} from './snapshot'
import { MAX_PAGE_DEPTH, MAX_PAGE_TITLE, type PageSaveState, type PageSnapshotPayload, type PageTreeNode } from './types'

export type PagesLoadStatus = 'idle' | 'loading' | 'ready' | 'error'

const SNAPSHOT_DELAY_MS = 2000

const sortRows = (a: PageRow, b: PageRow) =>
  a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)

/** Builds the ordered page/folder tree in O(n) time (handles 300+ pages cleanly). */
export function buildPageTree(rows: PageRow[]): PageTreeNode[] {
  const byParent = new Map<string | null, PageRow[]>()
  const byId = new Map<string, PageRow>()
  for (const r of rows) byId.set(r.id, r)
  for (const r of rows) {
    const validParent = r.parent_id && byId.has(r.parent_id) ? r.parent_id : null
    const list = byParent.get(validParent)
    if (list) list.push(r)
    else byParent.set(validParent, [r])
  }
  for (const list of byParent.values()) list.sort(sortRows)

  const seen = new Set<string>()
  const build = (parentId: string | null, depth: number): PageTreeNode[] => {
    if (depth > MAX_PAGE_DEPTH) return []
    const items = byParent.get(parentId) ?? []
    const nodes: PageTreeNode[] = []
    for (const row of items) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      nodes.push({
        row,
        depth,
        children: row.kind === 'folder' ? build(row.id, depth + 1) : [],
      })
    }
    return nodes
  }
  return build(null, 1)
}

/** Collects a node's id and all descendant ids in the tree. */
export function collectPageDescendants(pages: Record<string, PageRow>, rootId: string): string[] {
  const byParent = new Map<string, string[]>()
  for (const p of Object.values(pages)) {
    if (!p.parent_id) continue
    const list = byParent.get(p.parent_id)
    if (list) list.push(p.id)
    else byParent.set(p.parent_id, [p.id])
  }
  const out: string[] = []
  const stack = [rootId]
  while (stack.length) {
    const cur = stack.pop()
    if (!cur) continue
    out.push(cur)
    const kids = byParent.get(cur)
    if (kids) stack.push(...kids)
  }
  return out
}

/** Depth a node placed directly under `parentId` would occupy (root = 1). */
export function depthUnderParent(
  pages: Record<string, PageRow>,
  parentId: string | null,
): number {
  let depth = 1
  let cur = parentId
  const visited = new Set<string>()
  while (cur) {
    if (visited.has(cur)) return MAX_PAGE_DEPTH + 1
    visited.add(cur)
    const row = pages[cur]
    if (!row) break
    depth += 1
    cur = row.parent_id
    if (depth > MAX_PAGE_DEPTH + 1) return depth
  }
  return depth
}

/** Maximum depth of a subtree rooted at `pageId` (1 for a leaf page or empty folder). */
export function subtreeHeight(pages: Record<string, PageRow>, pageId: string): number {
  const byParent = new Map<string, string[]>()
  for (const p of Object.values(pages)) {
    if (!p.parent_id) continue
    const list = byParent.get(p.parent_id)
    if (list) list.push(p.id)
    else byParent.set(p.parent_id, [p.id])
  }
  const visit = (id: string, guard = 0): number => {
    if (guard > MAX_PAGE_DEPTH + 2) return 1
    const kids = byParent.get(id)
    if (!kids?.length) return 1
    let max = 0
    for (const k of kids) max = Math.max(max, visit(k, guard + 1))
    return 1 + max
  }
  return visit(pageId)
}

/** Validates whether `pageId` can legally move under `targetParentId` without cycles or depth > 6. */
export function canMovePage(
  pages: Record<string, PageRow>,
  pageId: string,
  targetParentId: string | null,
): boolean {
  const moving = pages[pageId]
  if (!moving) return false
  if (targetParentId === pageId) return false
  if (targetParentId !== null) {
    const parent = pages[targetParentId]
    if (!parent || parent.kind !== 'folder') return false
    // Prevent moving a folder inside its own descendant.
    let cur: string | null = targetParentId
    const seen = new Set<string>()
    while (cur) {
      if (cur === pageId) return false
      if (seen.has(cur)) return false
      seen.add(cur)
      cur = pages[cur]?.parent_id ?? null
    }
  }
  const above = depthUnderParent(pages, targetParentId)
  const below = moving.kind === 'folder' ? subtreeHeight(pages, pageId) : 1
  return above + below - 1 <= MAX_PAGE_DEPTH
}

export function orderedSiblings(
  pages: Record<string, PageRow>,
  parentId: string | null,
): PageRow[] {
  return Object.values(pages)
    .filter((p) => p.parent_id === parentId)
    .sort(sortRows)
}

export function firstLeafPageId(rows: PageRow[]): string | null {
  const tree = buildPageTree(rows)
  const visit = (nodes: PageTreeNode[]): string | null => {
    for (const n of nodes) {
      if (n.row.kind !== 'folder') return n.row.id
      const child = visit(n.children)
      if (child) return child
    }
    return null
  }
  return visit(tree)
}

const byId = (rows: PageRow[]): Record<string, PageRow> =>
  Object.fromEntries(rows.map((r) => [r.id, r]))

interface PagesStoreState {
  mapId: string | null
  userId: string | null
  status: PagesLoadStatus
  fromCache: boolean
  pages: Record<string, PageRow>
  trashPages: PageRow[]
  saveState: PageSaveState
  canEdit: boolean
  deletedPageNotice: string | null

  load: (mapId: string, userId: string, canEdit: boolean) => Promise<void>
  showLinkPages: (mapId: string, rows: PageRow[]) => void
  refresh: () => Promise<void>
  setCanEdit: (canEdit: boolean) => void
  reset: () => void
  clearDeletedNotice: () => void

  createEntry: (opts: {
    id?: string
    kind: PageKind
    parentId?: string | null
    title: string
    icon?: string | null
    settings?: Partial<PageSettings>
    contentJson?: PageRow['content_json']
    boardJson?: PageRow['board_json']
  }) => Promise<PageRow | null>
  renameEntry: (id: string, title: string) => Promise<boolean>
  updateIcon: (id: string, icon: string | null) => Promise<boolean>
  updateSettings: (id: string, patch: Partial<PageSettings>) => Promise<boolean>
  applyLookToAllPages: (look: NotebookLookSettings) => Promise<boolean>
  setMapDefaultLook: (look: NotebookLookSettings) => Promise<boolean>
  moveEntry: (
    id: string,
    targetParentId: string | null,
    targetIndex?: number,
  ) => Promise<boolean>
  duplicateEntry: (id: string, copySuffix: string) => Promise<PageRow | null>
  deleteEntry: (id: string) => Promise<boolean>
  softDeleteEntry: (id: string) => Promise<PageRow[] | null>
  restoreEntry: (ids: string[]) => Promise<boolean>
  deleteForever: (id: string) => Promise<boolean>
  loadTrash: () => Promise<void>

  scheduleSnapshot: (
    input: {
      id: string
      title: string
      contentJson: PageRow['content_json']
      boardJson?: PageRow['board_json']
    },
    onSaved?: () => void,
  ) => void
  flushSnapshot: () => Promise<void>
  seedFingerprint: (row: Pick<PageRow, 'id' | 'title' | 'outline' | 'body_text' | 'content_json' | 'board_json' | 'word_count'>) => void
  setSaveState: (state: PageSaveState) => void
}

let snapshotTimer: ReturnType<typeof setTimeout> | null = null
let pendingSnapshot: PageSnapshotPayload | null = null
let pendingFingerprint = ''
const lastSavedFingerprints = new Map<string, string>()
const lastSavedRefs = new Map<string, ExtractedRef[]>()
let treeBroadcastHook: (() => void) | null = null

export function registerTreeBroadcast(fn: (() => void) | null): void {
  treeBroadcastHook = fn
}

export const usePagesStore = create<PagesStoreState>((set, get) => ({
  mapId: null,
  userId: null,
  status: 'idle',
  fromCache: false,
  pages: {},
  trashPages: [],
  saveState: 'saved',
  canEdit: false,
  deletedPageNotice: null,

  load: async (mapId, userId, canEdit) => {
    if (get().mapId === mapId && get().status === 'ready' && !get().fromCache) {
      set({ canEdit })
      return
    }
    if (snapshotTimer) {
      clearTimeout(snapshotTimer)
      snapshotTimer = null
    }
    pendingSnapshot = null
    set({
      mapId,
      userId,
      canEdit,
      status: 'loading',
      fromCache: false,
      deletedPageNotice: null,
    })

    const cached = await readCachedPages(mapId, userId)
    if (get().mapId === mapId && get().status === 'loading' && cached.length > 0) {
      set({ status: 'ready', fromCache: true, pages: byId(cached) })
    }

    try {
      const rows = await fetchPages(mapId, userId)
      if (get().mapId !== mapId) return
      lastSavedFingerprints.clear()
      lastSavedRefs.clear()
      for (const r of rows) {
        lastSavedFingerprints.set(
          r.id,
          snapshotFingerprint({
            title: r.title,
            outline: r.outline,
            body_text: r.body_text,
            content_json: r.content_json,
            ...(r.board_json ? { board_json: r.board_json } : {}),
            word_count: r.word_count,
          }),
        )
        lastSavedRefs.set(r.id, extractPageRefs(pageRowDoc(r)))
      }
      set({ status: 'ready', fromCache: false, pages: byId(rows) })
    } catch {
      if (get().mapId !== mapId) return
      if (cached.length > 0) {
        set({ status: 'ready', fromCache: true, pages: byId(cached) })
      } else {
        set({ status: 'error' })
      }
    }
  },

  showLinkPages: (mapId, rows) => {
    if (snapshotTimer) {
      clearTimeout(snapshotTimer)
      snapshotTimer = null
    }
    pendingSnapshot = null
    set({
      mapId,
      userId: null,
      status: 'ready',
      fromCache: false,
      canEdit: false,
      pages: byId(rows),
      saveState: 'saved',
      deletedPageNotice: null,
    })
  },

  refresh: async () => {
    const { mapId, userId } = get()
    if (!mapId) return
    try {
      const rows = await fetchPages(mapId, userId)
      if (get().mapId !== mapId) return
      set({ pages: byId(rows), fromCache: false })
    } catch {
      /* ignore transient refresh failure */
    }
  },

  setCanEdit: (canEdit) => set({ canEdit }),

  reset: () => {
    if (snapshotTimer) {
      clearTimeout(snapshotTimer)
      snapshotTimer = null
    }
    pendingSnapshot = null
    pendingFingerprint = ''
    lastSavedFingerprints.clear()
    lastSavedRefs.clear()
    set({
      mapId: null,
      userId: null,
      status: 'idle',
      fromCache: false,
      pages: {},
      trashPages: [],
      saveState: 'saved',
      canEdit: false,
      deletedPageNotice: null,
    })
  },

  clearDeletedNotice: () => set({ deletedPageNotice: null }),

  createEntry: async ({ id: forcedId, kind, parentId = null, title, icon = null, settings, contentJson = null, boardJson }) => {
    const { mapId, userId, canEdit, pages } = get()
    if (!mapId || !canEdit) return null
    const resolvedParent = parentId && pages[parentId]?.kind === 'folder' ? parentId : null
    if (depthUnderParent(pages, resolvedParent) > MAX_PAGE_DEPTH) return null

    const siblings = orderedSiblings(pages, resolvedParent)
    const last = siblings.at(-1)
    const sort_order = last ? last.sort_order + 1 : 0
    const now = new Date().toISOString()
    const id = forcedId ?? crypto.randomUUID()
    const cleanTitle = title.trim().slice(0, MAX_PAGE_TITLE)

    const notesPrefs = getStoredNotesPreferences()
    const userLook =
      notesPrefs.defaultLook
        ? NOTEBOOK_LOOKS.find((l) => l.id === notesPrefs.defaultLook)?.settings ?? null
        : null
    const defaultLook = kind === 'folder' ? null : resolveMapDefaultLook(pages) ?? userLook
    const baseSettings: PageSettings =
      kind === 'folder'
        ? {}
        : {
            width: 'full',
            density: notesPrefs.defaultDensity,
            ...(kind === 'page' ? { canvas: 'continuous' as const } : {}),
            ...(defaultLook ?? {}),
          }
    if (kind !== 'folder' && notesPrefs.spellcheckLang && !settings?.lang) {
      baseSettings.lang = notesPrefs.spellcheckLang
    }
    const initialSettings: PageSettings = settings ? { ...baseSettings, ...settings } : baseSettings

    const whole = wholePageDoc(contentJson, boardJson)
    const body_text = whole ? extractBodyText(whole) : ''
    const outline = whole ? extractOutline(whole) : []
    const word_count = body_text ? countWords(body_text) : 0

    const optimistic: PageRow = {
      id,
      map_id: mapId,
      parent_id: resolvedParent,
      sort_order,
      kind,
      title: cleanTitle,
      icon,
      settings: initialSettings,
      outline,
      body_text,
      content_json: contentJson,
      ...(boardJson ? { board_json: boardJson } : {}),
      word_count,
      created_by: userId,
      updated_by: userId,
      created_at: now,
      updated_at: now,
    }

    set({ pages: { ...pages, [id]: optimistic } })
    try {
      const saved = await insertPageRow(optimistic)
      if (get().mapId !== mapId) return saved
      set((s) => ({ pages: { ...s.pages, [id]: saved } }))
      if (userId) void cachePage(userId, saved)
      treeBroadcastHook?.()
      return saved
    } catch {
      set((s) => {
        const next = { ...s.pages }
        Reflect.deleteProperty(next, id)
        return { pages: next }
      })
      return null
    }
  },

  renameEntry: async (id, title) => {
    const { mapId, userId, canEdit, pages } = get()
    const existing = pages[id]
    if (!mapId || !canEdit || !existing) return false
    const clean = title.slice(0, MAX_PAGE_TITLE)
    if (clean === existing.title) return true
    const updated: PageRow = { ...existing, title: clean, updated_at: new Date().toISOString() }
    set({ pages: { ...pages, [id]: updated } })
    try {
      await updatePageRow(id, { title: clean })
      if (userId) void cachePage(userId, updated)
      treeBroadcastHook?.()
      return true
    } catch {
      set((s) => ({ pages: { ...s.pages, [id]: existing } }))
      return false
    }
  },

  updateIcon: async (id, icon) => {
    const { mapId, userId, canEdit, pages } = get()
    const existing = pages[id]
    if (!mapId || !canEdit || !existing) return false
    const clean = icon ? icon.slice(0, 40) : null
    if (clean === existing.icon) return true
    const updated: PageRow = { ...existing, icon: clean, updated_at: new Date().toISOString() }
    set({ pages: { ...pages, [id]: updated } })
    try {
      await updatePageRow(id, { icon: clean })
      if (userId) void cachePage(userId, updated)
      treeBroadcastHook?.()
      return true
    } catch {
      set((s) => ({ pages: { ...s.pages, [id]: existing } }))
      return false
    }
  },

  updateSettings: async (id, patch) => {
    const { mapId, userId, canEdit, pages } = get()
    const existing = pages[id]
    if (!mapId || !canEdit || !existing) return false
    const nextSettings = { ...existing.settings, ...patch }
    const updated: PageRow = {
      ...existing,
      settings: nextSettings,
      updated_at: new Date().toISOString(),
    }
    set({ pages: { ...pages, [id]: updated } })
    try {
      await updatePageRow(id, { settings: nextSettings })
      if (userId) void cachePage(userId, updated)
      treeBroadcastHook?.()
      return true
    } catch {
      set((s) => ({ pages: { ...s.pages, [id]: existing } }))
      return false
    }
  },

  applyLookToAllPages: async (look) => {
    const { mapId, userId, canEdit, pages } = get()
    if (!mapId || !canEdit) return false
    const cleanLook = sanitizeLookPatch(look)
    const leafPages = Object.values(pages).filter((p) => p.kind !== 'folder')
    if (!leafPages.length) return true

    const prevPages = { ...pages }
    const nextPages = { ...pages }
    const now = new Date().toISOString()
    const changed: PageRow[] = []
    for (const p of leafPages) {
      const updated: PageRow = {
        ...p,
        settings: { ...p.settings, ...cleanLook },
        updated_at: now,
      }
      nextPages[p.id] = updated
      changed.push(updated)
    }
    set({ pages: nextPages })

    try {
      for (const row of changed) {
        await updatePageRow(row.id, { settings: row.settings })
        if (userId) void cachePage(userId, row)
      }
      treeBroadcastHook?.()
      return true
    } catch {
      set({ pages: prevPages })
      return false
    }
  },

  setMapDefaultLook: async (look) => {
    const { mapId, userId, canEdit, pages } = get()
    if (!mapId || !canEdit) return false
    const holderId = findMapDefaultHolderId(pages)
    if (!holderId) return false
    const cleanLook = sanitizeLookPatch(look)
    const holder = pages[holderId]
    if (!holder) return false

    const nextSettings: PageSettings = { ...holder.settings, mapDefaultLook: cleanLook }
    const updated: PageRow = {
      ...holder,
      settings: nextSettings,
      updated_at: new Date().toISOString(),
    }
    set({ pages: { ...pages, [holderId]: updated } })
    try {
      await updatePageRow(holderId, { settings: nextSettings })
      if (userId) void cachePage(userId, updated)
      treeBroadcastHook?.()
      return true
    } catch {
      set((s) => ({ pages: { ...s.pages, [holderId]: holder } }))
      return false
    }
  },

  moveEntry: async (id, targetParentId, targetIndex) => {
    const { mapId, canEdit, pages } = get()
    const target = pages[id]
    if (!mapId || !canEdit || !target) return false
    if (!canMovePage(pages, id, targetParentId)) return false

    const siblings = orderedSiblings(pages, targetParentId).filter((s) => s.id !== id)
    const idx = Math.max(0, Math.min(targetIndex ?? siblings.length, siblings.length))
    siblings.splice(idx, 0, { ...target, parent_id: targetParentId })

    const updates: Array<{ id: string; parent_id: string | null; sort_order: number }> = []
    const prevSnapshot = { ...pages }
    const nextPages = { ...pages }
    const now = new Date().toISOString()

    siblings.forEach((row, i) => {
      if (row.parent_id !== targetParentId || row.sort_order !== i || row.id === id) {
        updates.push({ id: row.id, parent_id: targetParentId, sort_order: i })
        nextPages[row.id] = { ...row, parent_id: targetParentId, sort_order: i, updated_at: now }
      }
    })

    if (!updates.length) return true
    set({ pages: nextPages })
    try {
      await updatePageOrders(updates)
      treeBroadcastHook?.()
      return true
    } catch {
      set({ pages: prevSnapshot })
      return false
    }
  },

  duplicateEntry: async (id, copySuffix) => {
    const { mapId, userId, canEdit, pages } = get()
    const source = pages[id]
    if (!mapId || !canEdit || !source) return null

    const now = new Date().toISOString()
    const siblings = orderedSiblings(pages, source.parent_id)
    const sourceIdx = siblings.findIndex((s) => s.id === id)
    const nextSort = sourceIdx >= 0 ? sourceIdx + 1 : siblings.length

    const clones: PageRow[] = []
    const cloneSubtree = (orig: PageRow, newParentId: string | null, sortOrder: number, isRoot: boolean) => {
      const cloneId = crypto.randomUUID()
      const copyTitle = isRoot
        ? `${orig.title.trim() || ''} ${copySuffix}`.trim().slice(0, MAX_PAGE_TITLE)
        : orig.title
      const row: PageRow = {
        ...orig,
        id: cloneId,
        parent_id: newParentId,
        sort_order: sortOrder,
        title: copyTitle,
        created_by: userId,
        updated_by: userId,
        created_at: now,
        updated_at: now,
      }
      clones.push(row)
      if (orig.kind === 'folder') {
        const children = orderedSiblings(pages, orig.id)
        children.forEach((child, idx) => cloneSubtree(child, cloneId, idx, false))
      }
    }

    cloneSubtree(source, source.parent_id, nextSort, true)
    const prevPages = { ...pages }
    const nextPages = { ...pages }
    for (const c of clones) nextPages[c.id] = c
    set({ pages: nextPages })

    try {
      await insertPageRows(clones)
      if (userId) {
        for (const c of clones) void cachePage(userId, c)
      }
      treeBroadcastHook?.()
      return clones[0] ?? null
    } catch {
      set({ pages: prevPages })
      return null
    }
  },

  deleteEntry: async (id) => {
    const { mapId, canEdit, pages } = get()
    if (!mapId || !canEdit || !pages[id]) return false
    const ids = collectPageDescendants(pages, id)
    const prevPages = { ...pages }
    const nextPages = { ...pages }
    for (const rid of ids) Reflect.deleteProperty(nextPages, rid)
    set({ pages: nextPages })
    try {
      await deletePageRows([id])
      void removeCachedPages(ids)
      treeBroadcastHook?.()
      return true
    } catch {
      set({ pages: prevPages })
      return false
    }
  },

  softDeleteEntry: async (id) => {
    const { mapId, canEdit, pages } = get()
    if (!mapId || !canEdit || !pages[id]) return null
    const ids = collectPageDescendants(pages, id)
    const deletedAt = new Date().toISOString()
    const removedRows = ids
      .map((rid) => pages[rid])
      .filter((r): r is PageRow => Boolean(r))
      .map((r) => ({ ...r, deleted_at: deletedAt }))
    const prevPages = { ...pages }
    const nextPages = { ...pages }
    for (const rid of ids) Reflect.deleteProperty(nextPages, rid)
    set((s) => ({
      pages: nextPages,
      trashPages: [...removedRows, ...s.trashPages.filter((t) => !ids.includes(t.id))],
    }))
    try {
      const supported = await softDeletePageRows(ids, deletedAt)
      if (!supported) {
        await deletePageRows([id])
      }
      void removeCachedPages(ids)
      treeBroadcastHook?.()
      return removedRows
    } catch {
      set({ pages: prevPages })
      return null
    }
  },

  restoreEntry: async (ids) => {
    const { mapId, userId, canEdit, pages, trashPages } = get()
    if (!mapId || !canEdit || !ids.length) return false
    const idSet = new Set(ids)
    const toRestore = trashPages
      .filter((t) => idSet.has(t.id))
      .map((t) => ({ ...t, deleted_at: null }))
    if (!toRestore.length) return false
    const nextPages = { ...pages }
    for (const r of toRestore) {
      // If original parent is missing or still deleted, attach to root.
      const parentAlive = r.parent_id && (nextPages[r.parent_id] || idSet.has(r.parent_id))
      nextPages[r.id] = parentAlive ? r : { ...r, parent_id: null }
    }
    set({
      pages: nextPages,
      trashPages: trashPages.filter((t) => !idSet.has(t.id)),
    })
    try {
      await restorePageRows(ids)
      for (const r of toRestore) {
        const finalRow = nextPages[r.id]
        if (finalRow && finalRow.parent_id !== r.parent_id) {
          await updatePageRow(finalRow.id, { parent_id: null })
        }
        if (userId && finalRow) void cachePage(userId, finalRow)
      }
      treeBroadcastHook?.()
      return true
    } catch {
      return false
    }
  },

  deleteForever: async (id) => {
    const { mapId, canEdit, trashPages } = get()
    if (!mapId || !canEdit) return false
    const byIdMap = Object.fromEntries(trashPages.map((t) => [t.id, t]))
    const ids = collectPageDescendants(byIdMap, id)
    const idSet = new Set(ids)
    const prevTrash = trashPages
    set({ trashPages: trashPages.filter((t) => !idSet.has(t.id)) })
    try {
      await deletePageRows([id])
      void removeCachedPages(ids)
      return true
    } catch {
      set({ trashPages: prevTrash })
      return false
    }
  },

  loadTrash: async () => {
    const { mapId } = get()
    if (!mapId) return
    try {
      await purgeExpiredDeletedPages(mapId)
      // Refused by the server for anyone but the owner, and done at most every six hours.
      if (get().canEdit) requestMediaCleanup(mapId)
      const rows = await fetchDeletedPages(mapId)
      if (get().mapId !== mapId) return
      set({ trashPages: rows })
    } catch {
      /* ignore transient failure */
    }
  },

  scheduleSnapshot: (input, onSaved) => {
    if (!get().canEdit) return
    const payload = buildPageSnapshot(input)
    const fp = snapshotFingerprint(payload)
    if (lastSavedFingerprints.get(payload.id) === fp) return
    pendingSnapshot = payload
    pendingFingerprint = fp
    set({ saveState: 'pending' })
    if (snapshotTimer) clearTimeout(snapshotTimer)
    snapshotTimer = setTimeout(() => {
      snapshotTimer = null
      void get()
        .flushSnapshot()
        .then(() => onSaved?.())
    }, SNAPSHOT_DELAY_MS)
  },

  flushSnapshot: async () => {
    if (snapshotTimer) {
      clearTimeout(snapshotTimer)
      snapshotTimer = null
    }
    const snap = pendingSnapshot
    const fp = pendingFingerprint
    if (!snap || !get().canEdit) return
    if (lastSavedFingerprints.get(snap.id) === fp) {
      pendingSnapshot = null
      return
    }
    pendingSnapshot = null
    set({ saveState: 'saving' })
    try {
      await savePageSnapshotRow(snap)
      lastSavedFingerprints.set(snap.id, fp)
      const mapId = get().mapId
      if (mapId) {
        const nextRefs = extractPageRefs(
          wholePageDoc(snap.content_json, snap.board_json ?? get().pages[snap.id]?.board_json),
        )
        const prevRefs = lastSavedRefs.get(snap.id) ?? []
        const { toAdd, toRemove } = diffPageRefs(prevRefs, nextRefs)
        if (toAdd.length > 0 || toRemove.length > 0) {
          void syncPageRefsDiff(mapId, snap.id, toAdd, toRemove)
            .then(() => {
              lastSavedRefs.set(snap.id, nextRefs)
            })
            .catch(() => {
              /* retry on next save */
            })
        }
      }
      const cur = get().pages[snap.id]
      if (cur) {
        const updated: PageRow = {
          ...cur,
          title: snap.title,
          outline: snap.outline,
          body_text: snap.body_text,
          content_json: snap.content_json,
          ...(snap.board_json !== undefined ? { board_json: snap.board_json } : {}),
          word_count: snap.word_count,
          updated_at: new Date().toISOString(),
        }
        set((s) => ({
          pages: s.pages[snap.id] ? { ...s.pages, [snap.id]: updated } : s.pages,
          saveState: 'saved',
        }))
        const uid = get().userId
        if (uid) void cachePage(uid, updated)
      } else {
        set({ saveState: 'saved' })
      }
    } catch {
      pendingSnapshot = snap
      pendingFingerprint = fp
      set({ saveState: 'error' })
    }
  },

  seedFingerprint: (row) => {
    lastSavedFingerprints.set(
      row.id,
      snapshotFingerprint({
        title: row.title,
        outline: row.outline,
        body_text: row.body_text,
        content_json: row.content_json,
        ...(row.board_json ? { board_json: row.board_json } : {}),
        word_count: row.word_count,
      }),
    )
    lastSavedRefs.set(row.id, extractPageRefs(pageRowDoc(row)))
  },

  setSaveState: (saveState) => set({ saveState }),
}))
