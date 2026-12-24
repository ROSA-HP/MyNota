import type { Score } from '../score'

export interface Options {
  /** Which of several versions. */
  variant: number
  /** Walk: where to. Enter: where from. */
  to?: number
  /** Drop: sideways speed when it was let go. */
  vx?: number
  /** Seconds the last pose is kept. */
  streak?: 3 | 5 | 10
  /** Lets the actor change the phase in the middle of a level up. */
  grow?: () => void
  /** Hop: called when it leaves the ground, with the seconds it will be in the air. */
  air?: (seconds: number) => void
}
export type Clip = (s: Score, o: Options) => void
