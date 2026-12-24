/**
 * What Nota does, and what may interrupt it. No drawing and no clock in here, so the rules can
 * be tested on their own.
 */
export const STATES = [
  'idle',
  'enter',
  'walk',
  'hop',
  'wait',
  'read',
  'right',
  'streak',
  'wrong',
  'play',
  'sleep',
  'wake',
  'drag',
  'drop',
  'pat',
  'poke',
  'five',
  'talk',
  'levelUp',
] as const
export type State = (typeof STATES)[number]

/**
 * Drag > answer > level up > walk > talking > study wait > play > idle > sleep. Reading beside a
 * focus timer counts as waiting, a hop as walking.
 */
export const RANK: Record<State, number> = {
  drag: 8,
  drop: 8,
  right: 7,
  wrong: 7,
  streak: 7,
  levelUp: 6,
  walk: 5,
  enter: 5,
  hop: 5,
  talk: 4,
  pat: 4,
  poke: 4,
  five: 4,
  wake: 4,
  wait: 3,
  read: 3,
  play: 2,
  idle: 1,
  sleep: 0,
}

/** These last until they are switched off; everything else ends by itself. */
const LASTING = ['talk', 'wait', 'read', 'sleep', 'idle', 'drag'] as const
export const isLasting = (s: State) => (LASTING as readonly State[]).includes(s)
/** These are worth doing later if something more important is going on. */
const PATIENT: readonly State[] = ['levelUp', 'walk', 'hop']

export class Machine {
  current: State = 'idle'
  private queue: State[] = []
  private lasting = { talk: false, wait: false, read: false }

  /** Asks for a state. True if it starts now. */
  request(want: State): boolean {
    if (want === 'talk' || want === 'wait' || want === 'read') this.lasting[want] = true
    // The card on the table comes before its own book.
    if (want === 'read' && this.lasting.wait) return false
    // An answer ends the waiting for it.
    if (RANK[want] === RANK.right) this.lasting.wait = false
    if (want === this.current && isLasting(want)) return false
    const now = RANK[this.current]
    // Asleep and idle are the resting states: anything may start from them.
    const free = this.current === 'idle' || this.current === 'sleep'
    if (free || RANK[want] >= now) {
      if (want === 'idle' && this.current === 'sleep') return false
      // Dropping ends a drag; a second drag may catch a falling Nota.
      this.current = want
      return true
    }
    if (PATIENT.includes(want) && !this.queue.includes(want)) this.queue.push(want)
    return false
  }

  /** Switches a lasting state off. Returns what starts instead, or null if nothing changes. */
  release(state: 'talk' | 'wait' | 'read'): State | null {
    this.lasting[state] = false
    return this.current === state ? this.next() : null
  }

  /** The current state is over: what comes now? */
  next(): State {
    this.queue.sort((a, b) => RANK[b] - RANK[a])
    const queued = this.queue.shift()
    const { talk, wait, read } = this.lasting
    this.current = queued ?? (talk ? 'talk' : wait ? 'wait' : read ? 'read' : 'idle')
    return this.current
  }

  get studying() {
    return this.lasting.wait || this.lasting.read
  }

  reset() {
    this.current = 'idle'
    this.queue = []
    this.lasting = { talk: false, wait: false, read: false }
  }
}

/** A random index that is never the same twice in a row. */
export function another(count: number, last: number | undefined, rng: () => number): number {
  if (count < 2) return 0
  if (last === undefined) return Math.floor(rng() * count)
  const i = Math.floor(rng() * (count - 1))
  return i >= last ? i + 1 : i
}

/** Streaks that are celebrated, and how big the party is. */
export function streakParty(streak: number): 3 | 5 | 10 | null {
  if (streak > 0 && streak % 10 === 0) return 10
  if (streak % 10 === 5) return 5
  return streak === 3 ? 3 : null
}
