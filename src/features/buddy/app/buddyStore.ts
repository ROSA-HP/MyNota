import { create } from 'zustand'
import { z } from 'zod'
import type { Phase } from '../art/phases'
import { FocusSchema } from '../help/focus'

/**
 * What Nota remembers on this device: settings, the places the student gave it, a running focus
 * timer. Light on purpose: this file is in the main bundle, everything that draws is not.
 */
const KEY = 'mynota.buddy.v1'

export const SCREENS = [
  'home',
  'library',
  'flashcards',
  'settings',
  'new',
  'map',
  'pages',
  'deck',
  'study',
] as const
export type Screen = (typeof SCREENS)[number]
export const BUDDY_SIZES = ['small', 'normal', 'large'] as const
export type BuddySize = (typeof BUDDY_SIZES)[number]

const PhaseSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
const Share = z.number().min(0).max(1)
const SavedSchema = z.object({
  show: z.boolean().catch(true),
  size: z.enum(BUDDY_SIZES).catch('normal'),
  play: z.boolean().catch(true),
  sleep: z.boolean().catch(true),
  sounds: z.boolean().catch(false),
  /** Where the student put it, by screen. */
  kept: z.partialRecord(z.enum(SCREENS), z.object({ fx: Share, fy: Share })).catch({}),
  /** The highest age each account has reached here. */
  reached: z.record(z.string(), PhaseSchema).catch({}),
  focus: FocusSchema.nullable().catch(null),
  lastNudge: z.number().catch(0),
  /** What it mentioned by itself, and on which day, so that it does so once a day. */
  told: z.record(z.string(), z.string()).catch({}),
  /** Subjects the student does not want to hear about until then. */
  snoozed: z.record(z.string(), z.number()).catch({}),
})
export type BuddySaved = z.infer<typeof SavedSchema>

function load(raw: string | null): BuddySaved {
  let value: unknown = {}
  try {
    value = JSON.parse(raw ?? '{}')
  } catch {
    /* damaged: start again */
  }
  return SavedSchema.parse(value && typeof value === 'object' ? value : {})
}
function stored(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

interface BuddyState extends BuddySaved {
  set: (patch: Partial<BuddySaved>) => void
  reach: (userId: string, phase: Phase) => void
}

export const useBuddy = create<BuddyState>((set, get) => ({
  ...load(stored()),
  set: (patch) => {
    set(patch)
    try {
      localStorage.setItem(KEY, JSON.stringify(SavedSchema.parse(get())))
    } catch {
      /* storage unavailable: it lasts for this tab */
    }
  },
  reach: (userId, phase) => {
    const { reached, set: save } = get()
    if ((reached[userId] ?? 0) < phase) save({ reached: { ...reached, [userId]: phase } })
  },
}))

// The focus timer and the settings are the same in every tab.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) useBuddy.setState(load(e.newValue))
  })

/** The screens Nota lives on; not before signing in, not in the admin area, not on shared links. */
export function screenOf(path: string): Screen | null {
  const [a, b, c] = path.split('/').filter(Boolean)
  if (a === 'maps' && b) {
    if (!c) return 'map'
    return c === 'pages' || c === 'deck' || c === 'study' ? c : null
  }
  if (b) return null
  return a === 'home' || a === 'library' || a === 'flashcards' || a === 'settings' || a === 'new'
    ? a
    : null
}
/** The map that is open on this screen. */
export const mapOf = (path: string) => /^\/maps\/([^/]+)/.exec(path)?.[1] ?? null
