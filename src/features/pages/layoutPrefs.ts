export const SIDEBAR_WIDTH_MIN = 240
export const SIDEBAR_WIDTH_MAX = 420
export const SIDEBAR_WIDTH_DEFAULT = 300
export const OUTLINE_AUTO_COLLAPSE_PX = 1700
export const RECENT_PAGES_MAX = 5

export const TOOLBAR_DOCKS = ['top', 'bottom', 'start', 'end'] as const
export type ToolbarDock = (typeof TOOLBAR_DOCKS)[number]

const SIDEBAR_WIDTH_KEY = 'mynota.pages.sidebarWidth'
const SIDEBAR_COLLAPSED_KEY = 'mynota.pages.sidebarCollapsed'
const OUTLINE_COLLAPSED_KEY = 'mynota.pages.outlineCollapsed'
const TOOLBAR_DOCK_KEY = 'mynota.pages.toolbarDock'
const FOLDERS_KEY_PREFIX = 'mynota.pages.collapsedFolders.'
const FAVORITES_KEY_PREFIX = 'mynota.pages.favorites.'
const RECENT_KEY_PREFIX = 'mynota.pages.recent.'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage unavailable */
  }
}

export function clampSidebarWidth(value: number): number {
  if (!Number.isFinite(value)) return SIDEBAR_WIDTH_DEFAULT
  return Math.max(SIDEBAR_WIDTH_MIN, Math.min(SIDEBAR_WIDTH_MAX, Math.round(value)))
}

export function readSidebarWidth(): number {
  const raw = read(SIDEBAR_WIDTH_KEY)
  if (!raw) return SIDEBAR_WIDTH_DEFAULT
  return clampSidebarWidth(Number(raw))
}

export function writeSidebarWidth(width: number): void {
  write(SIDEBAR_WIDTH_KEY, String(clampSidebarWidth(width)))
}

export function readSidebarCollapsed(): boolean {
  return read(SIDEBAR_COLLAPSED_KEY) === 'true'
}

export function writeSidebarCollapsed(collapsed: boolean): void {
  write(SIDEBAR_COLLAPSED_KEY, String(collapsed))
}

export function defaultOutlineCollapsed(viewportWidth: number): boolean {
  return viewportWidth < OUTLINE_AUTO_COLLAPSE_PX
}

/** Returns null when the user hasn't explicitly toggled the outline rail. */
export function readOutlineCollapsedPref(): boolean | null {
  const raw = read(OUTLINE_COLLAPSED_KEY)
  if (raw === 'true') return true
  if (raw === 'false') return false
  return null
}

export function writeOutlineCollapsedPref(collapsed: boolean): void {
  write(OUTLINE_COLLAPSED_KEY, String(collapsed))
}

export function isCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(pointer: coarse)').matches
}

export function defaultToolbarDock(isTouch = isCoarsePointer()): ToolbarDock {
  return isTouch ? 'bottom' : 'top'
}

export function readToolbarDock(): ToolbarDock {
  const raw = read(TOOLBAR_DOCK_KEY)
  if (raw === 'top' || raw === 'bottom' || raw === 'start' || raw === 'end') return raw
  return defaultToolbarDock()
}

export function writeToolbarDock(dock: ToolbarDock): void {
  write(TOOLBAR_DOCK_KEY, dock)
}

function readStringArray(key: string): string[] {
  const raw = read(key)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((v): v is string => typeof v === 'string')
  } catch {
    return []
  }
}

export function readCollapsedFolders(mapId: string): Set<string> {
  return new Set(readStringArray(`${FOLDERS_KEY_PREFIX}${mapId}`))
}

export function writeCollapsedFolders(mapId: string, ids: Set<string>): void {
  write(`${FOLDERS_KEY_PREFIX}${mapId}`, JSON.stringify([...ids]))
}

export function readFavoritePages(mapId: string): Set<string> {
  return new Set(readStringArray(`${FAVORITES_KEY_PREFIX}${mapId}`))
}

export function writeFavoritePages(mapId: string, ids: Set<string>): void {
  write(`${FAVORITES_KEY_PREFIX}${mapId}`, JSON.stringify([...ids]))
}

export function readRecentPages(mapId: string): string[] {
  return readStringArray(`${RECENT_KEY_PREFIX}${mapId}`).slice(0, RECENT_PAGES_MAX)
}

export function pushRecentPage(mapId: string, pageId: string): string[] {
  const current = readRecentPages(mapId).filter((id) => id !== pageId)
  const next = [pageId, ...current].slice(0, RECENT_PAGES_MAX)
  write(`${RECENT_KEY_PREFIX}${mapId}`, JSON.stringify(next))
  return next
}
