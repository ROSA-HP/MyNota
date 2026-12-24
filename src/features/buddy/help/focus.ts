import { z } from 'zod'

export const FOCUS_MS = 25 * 60_000
export const BREAK_MS = 5 * 60_000
/** A break that ended longer ago than this is not announced any more. */
const STALE_MS = 10 * 60_000

/** A running (or paused) focus timer. Kept as a moment in time, so that a reload loses nothing. */
export const FocusSchema = z.object({
  part: z.enum(['focus', 'break']),
  /** When this part ends; null while paused. */
  endsAt: z.number().nullable(),
  /** What was left when it was paused. */
  left: z.number(),
  /** Finished focus parts. */
  rounds: z.number().int().min(0),
})
export type Focus = z.infer<typeof FocusSchema>
export type FocusEvent = 'focusDone' | 'breakDone'

const lengthOf = (part: Focus['part']) => (part === 'focus' ? FOCUS_MS : BREAK_MS)

export const startFocus = (now: number, rounds = 0): Focus => ({
  part: 'focus',
  endsAt: now + FOCUS_MS,
  left: FOCUS_MS,
  rounds,
})
export const leftOf = (f: Focus, now: number) =>
  f.endsAt === null ? f.left : Math.max(0, f.endsAt - now)
/** How much of this part is over, 0 … 1. */
export const doneOf = (f: Focus, now: number) => 1 - leftOf(f, now) / lengthOf(f.part)

export const pauseFocus = (f: Focus, now: number): Focus =>
  f.endsAt === null ? f : { ...f, left: leftOf(f, now), endsAt: null }
export const resumeFocus = (f: Focus, now: number): Focus =>
  f.endsAt === null ? { ...f, endsAt: now + f.left } : f

/**
 * Moves the timer on if a part is over: focus goes over into the break by itself, after the break
 * the timer is done and the student decides. Also right when the app was closed for hours.
 */
export function advanceFocus(f: Focus, now: number): { focus: Focus | null; event?: FocusEvent } {
  if (f.endsAt === null || now < f.endsAt) return { focus: f }
  const endsAt = f.part === 'break' ? f.endsAt : f.endsAt + BREAK_MS
  // Old news is no news.
  if (now >= endsAt)
    return now - endsAt < STALE_MS ? { focus: null, event: 'breakDone' } : { focus: null }
  return {
    focus: { part: 'break', endsAt, left: BREAK_MS, rounds: f.rounds + 1 },
    event: 'focusDone',
  }
}

/** 24:59 */
export function clock(ms: number): string {
  const s = Math.ceil(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
