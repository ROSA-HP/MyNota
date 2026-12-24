import type { Phase } from '../art/phases'

/** Experience at which each age begins. */
export const PHASE_XP: Record<Phase, number> = { 1: 0, 2: 50, 3: 250, 4: 800, 5: 2000 }

/** One point per review, five for every card that is mastered. */
export const xpOf = (reviews: number, mastered: number) =>
  Math.max(0, reviews) + 5 * Math.max(0, mastered)

export function phaseFor(xp: number): Phase {
  if (xp >= PHASE_XP[5]) return 5
  if (xp >= PHASE_XP[4]) return 4
  if (xp >= PHASE_XP[3]) return 3
  return xp >= PHASE_XP[2] ? 2 : 1
}

/** The age Nota shows: a card that is forgotten costs points, but never an age. */
export const keptPhase = (xp: number, reached: Phase | undefined): Phase =>
  Math.max(phaseFor(xp), reached ?? 1) as Phase

/** What is still missing to the next age, and how far along this one is (0 … 1). */
export function nextPhase(xp: number, phase: Phase): { missing: number; share: number } | null {
  if (phase === 5) return null
  const from = PHASE_XP[phase]
  const to = PHASE_XP[(phase + 1) as Phase]
  return {
    missing: Math.max(0, to - xp),
    share: Math.min(1, Math.max(0, (xp - from) / (to - from))),
  }
}
