import { create } from 'zustand'
import type { MapPersonRow } from '@/lib/database.types'
import type { CursorMove, Here, PageCursorMove, PresenceLink } from './presence'

/** A cursor that has not moved for this long is hidden (its tab may be in the background). */
export const CURSOR_IDLE_MS = 15_000

export interface Cursor {
  userId: string
  x: number
  y: number
  at: number
}

export interface PageCursor {
  userId: string
  pageId: string
  anchor: string
  head: string
  at: number
}

/** Name and picture, from the database (`map_people`), by user id. */
export type PersonInfo = Pick<MapPersonRow, 'name' | 'username' | 'avatar_url'>

interface PresenceState {
  /** Other people's open tabs on this map. */
  here: Here[]
  cursors: Record<string, Cursor>
  pageCursors: Record<string, PageCursor>
  people: Record<string, PersonInfo>
  link: PresenceLink | null
  setLink: (link: PresenceLink | null) => void
  setPeople: (people: Record<string, PersonInfo>) => void
  setHere: (here: Here[]) => void
  moveCursor: (move: CursorMove, now?: number) => void
  movePageCursor: (move: PageCursorMove, now?: number) => void
  dropIdle: (now?: number) => void
  reset: () => void
}

export const usePresence = create<PresenceState>((set, get) => ({
  here: [],
  cursors: {},
  pageCursors: {},
  people: {},
  link: null,
  setLink: (link) => set({ link }),
  setPeople: (people) => set({ people }),
  setHere: (here) => {
    // Cursors of tabs that left go with them.
    const open = new Set(here.map((h) => h.session))
    const cursors = Object.fromEntries(
      Object.entries(get().cursors).filter(([session]) => open.has(session)),
    )
    const pageCursors = Object.fromEntries(
      Object.entries(get().pageCursors).filter(([session]) => open.has(session)),
    )
    set({ here, cursors, pageCursors })
  },
  moveCursor: (move, now = Date.now()) => {
    const who = get().here.find((h) => h.session === move.session)
    if (!who) return // not (yet) in presence: ignore
    const cursors = { ...get().cursors }
    if (move.point) cursors[move.session] = { userId: who.userId, ...move.point, at: now }
    else Reflect.deleteProperty(cursors, move.session)
    set({ cursors })
  },
  movePageCursor: (move, now = Date.now()) => {
    const who = get().here.find((h) => h.session === move.session)
    if (!who) return
    const pageCursors = { ...get().pageCursors }
    if (move.anchor && move.head) {
      pageCursors[move.session] = {
        userId: who.userId,
        pageId: move.pageId,
        anchor: move.anchor,
        head: move.head,
        at: now,
      }
    } else {
      Reflect.deleteProperty(pageCursors, move.session)
    }
    set({ pageCursors })
  },
  dropIdle: (now = Date.now()) => {
    const cursors = get().cursors
    const pageCursors = get().pageCursors
    const keep = Object.entries(cursors).filter(([, c]) => now - c.at < CURSOR_IDLE_MS)
    const keepPage = Object.entries(pageCursors).filter(([, c]) => now - c.at < CURSOR_IDLE_MS)
    if (
      keep.length !== Object.keys(cursors).length ||
      keepPage.length !== Object.keys(pageCursors).length
    ) {
      set({
        cursors: Object.fromEntries(keep),
        pageCursors: Object.fromEntries(keepPage),
      })
    }
  },
  reset: () => set({ here: [], cursors: {}, pageCursors: {}, people: {}, link: null }),
}))

/** Who else is editing a block (first by tab order), or undefined. */
export function editorOf(here: Here[], nodeId: string): Here | undefined {
  return here.find((h) => h.editing === nodeId)
}

/** Distinct other users currently viewing a given page. */
export function pagePeople(here: Here[], pageId: string | null | undefined): Here[] {
  if (!pageId) return []
  const seen = new Set<string>()
  const out: Here[] = []
  for (const h of here) {
    if (h.page !== pageId || seen.has(h.userId)) continue
    seen.add(h.userId)
    out.push(h)
  }
  return out
}

