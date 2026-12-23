import { clampScale, type View } from './boardGeometry'

const VIEW_KEY = 'mynota.board.view.'
const HINT_KEY = 'mynota.board.hintSeen'
const MINIMAP_KEY = 'mynota.board.minimap'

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

/** Where this person last looked at this board. Never shared with others. */
export function readBoardView(pageId: string): View | null {
  try {
    const v = JSON.parse(read(VIEW_KEY + pageId) ?? 'null') as Partial<View> | null
    if (!v || ![v.x, v.y, v.k].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
    return { x: v.x ?? 0, y: v.y ?? 0, k: clampScale(v.k ?? 1) }
  } catch {
    return null
  }
}

export function writeBoardView(pageId: string, view: View): void {
  write(VIEW_KEY + pageId, JSON.stringify(view))
}

export const boardHintSeen = (): boolean => read(HINT_KEY) === 'true'
export const markBoardHintSeen = (): void => write(HINT_KEY, 'true')
export const readMinimap = (): boolean => read(MINIMAP_KEY) === 'true'
export const writeMinimap = (on: boolean): void => write(MINIMAP_KEY, String(on))
