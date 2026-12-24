/** Nota speaks up on its own at most this often. */
export const NUDGE_EVERY = 10 * 60_000

/** May Nota say something nobody asked for? */
export function mayNudge(s: {
  now: number
  lastNudge: number
  /** A focus timer is running or paused. */
  focusing: boolean
  studying: boolean
  bubbleOpen: boolean
  /** Seconds since the student last typed. */
  sinceTyping: number
}): boolean {
  return (
    !s.focusing &&
    !s.studying &&
    !s.bubbleOpen &&
    s.sinceTyping > 20 &&
    s.now - s.lastNudge >= NUDGE_EVERY
  )
}
