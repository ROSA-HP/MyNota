import { describe, expect, it } from 'vitest'
import { hose, place, soft, solveLimb } from '@/features/buddy/art/geometry'
import { MOUTHS } from '@/features/buddy/art/Face'
import { HAND_POSES } from '@/features/buddy/art/Hand'
import { C } from '@/features/buddy/art/palette'

const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y)

describe('Nota’s limbs', () => {
  const shoulder = { x: 10, y: -90 }

  it('reaches the target with both bones keeping their length', () => {
    for (let deg = 0; deg < 360; deg += 15) {
      const target = place({ x: 50, y: 0 }, shoulder.x, shoulder.y, deg)
      const { joint, end } = solveLimb(shoulder, target, 37, 37, 1)
      expect(gap(end, target)).toBeLessThan(0.001)
      expect(gap(shoulder, joint)).toBeCloseTo(37, 5)
      expect(gap(joint, end)).toBeCloseTo(37, 5)
    }
  })

  it('never tears off: a target out of reach pulls the hand in', () => {
    const { joint, end } = solveLimb(shoulder, { x: 500, y: 300 }, 37, 37, -1)
    expect(gap(shoulder, end)).toBeLessThan(74)
    expect(gap(joint, end)).toBeCloseTo(37, 5)
  })

  it('bends to the side it is told to, and survives a hand on the shoulder', () => {
    const target = { x: 60, y: -90 }
    expect(solveLimb(shoulder, target, 37, 37, 1).joint.y).toBeGreaterThan(-90)
    expect(solveLimb(shoulder, target, 37, 37, -1).joint.y).toBeLessThan(-90)
    const { joint, end } = solveLimb(shoulder, shoulder, 37, 37, 1)
    const d = hose(shoulder, joint, end, 12, 10)
    expect(d).not.toMatch(/NaN|Infinity/)
  })

  it('draws closed shapes without broken numbers', () => {
    const d = soft(
      [
        [0, 0, 5],
        [40, 0, 5],
        [40, 60, 5],
        [0, 60, 5],
      ],
      2,
    )
    expect(d).toMatch(/^M.*Z$/)
    expect(d).not.toMatch(/NaN|undefined/)
  })
})

describe('Nota’s model sheet', () => {
  it('has what the brief asks for', () => {
    const asked = [
      'smile',
      'grin',
      'laugh',
      'o',
      'whistle',
      'worried',
      'sad',
      'determined',
      'yawn',
      'tongueOut',
    ]
    expect(MOUTHS).toEqual(expect.arrayContaining(asked))
    expect(HAND_POSES).toEqual(
      expect.arrayContaining(['open', 'fist', 'point', 'wave', 'thumbsUp', 'hold']),
    )
    expect(Object.keys(C).length).toBeLessThanOrEqual(7)
  })
})
