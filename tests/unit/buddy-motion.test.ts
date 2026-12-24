import { describe, expect, it } from 'vitest'
import { PHASES } from '@/features/buddy/art/phases'
import type { Actor } from '@/features/buddy/life/actor'
import { play } from '@/features/buddy/life/clips/play'
import { right } from '@/features/buddy/life/clips/study'
import type { Side } from '@/features/buddy/rig/pose'
import { FRAME, make, seeded, watch } from './buddy-watch'

type Act = [name: string, seconds: number, start: (a: Actor) => void]

const ACTS: Act[] = [
  ['idle', 12, () => undefined],
  ['enter', 4.5, (a) => a.enterFrom(-260, 0)],
  ['walk on', 5, (a) => a.walkTo(230 * a.dir)],
  ['walk back', 6, (a) => a.walkTo(-230 * a.dir)],
  ['walk a little', 2.5, (a) => a.walkTo(22 * a.dir)],
  ['hop', 3, (a) => a.hopTo(260 * a.dir)],
  ['hop back', 3, (a) => a.hopTo(-260 * a.dir)],
  ['hop on the spot', 3, (a) => a.hopTo(a.x)],
  ['wait', 34, (a) => a.wait(true)],
  ['read', 26, (a) => a.read(true)],
  ['wrong', 4, (a) => a.wrong()],
  ['wrong again', 4, (a) => (a.wrong(), a.wrong())],
  ['talk', 9, (a) => a.talk(true)],
  ['sleep', 16, (a) => a.sleep()],
  ['pat', 2.5, (a) => a.touch('head')],
  ['poke', 2.5, (a) => a.touch('belly')],
  ['five a', 2.5, (a) => a.touch('a')],
  ['five b', 2.5, (a) => a.touch('b')],
  ['level up', 4, (a) => a.levelUp(a.phase)],
  ['streak 3', 5, (a) => a.right(3)],
  ['streak 5', 7, (a) => a.right(5)],
  ['streak 10', 9, (a) => a.right(10)],
  ...right.map((_, i): Act => [`right ${i + 1}`, 4, (a) => a.rightAs(i)]),
  ...play.map((_, i): Act => [`play ${i + 1}`, 9, (a) => a.play(i)]),
]

/** Units of the drawing; at 140 px one unit is about 0.7 px. */
const SLIDE = 1.3
const SNAP = 6
/** Cut off in the middle of a jump or a spin, limbs may catch up a little faster. */
const LEAP = 11

describe('Nota’s movements, measured frame by frame', () => {
  for (const [name, seconds, start] of ACTS)
    it(name, () => {
      for (const phase of PHASES)
        for (const dir of [1, -1] as Side[]) {
          const a = make(phase, dir)
          watch(a, 0.5)
          start(a)
          // One frame to be put in its place, where entering begins off the screen.
          a.tick(FRAME)
          // Sliding is what a moonwalk is about.
          const r = watch(a, seconds, undefined, name === 'play 7')
          const who = `phase ${phase} ${dir > 0 ? 'right' : 'left'}`
          expect(r.broken, `${who}: limb torn off`).toBe(0)
          expect(r.slide, `${who}: foot slides, ${r.slideAt}`).toBeLessThan(SLIDE)
          // The new form of a level up takes over behind a flash that covers all of Nota.
          expect(r.snap, `${who}: snaps, ${r.snapAt}`).toBeLessThan(name === 'level up' ? 14 : SNAP)
          expect(r.faceTime, `${who}: arm over the face`).toBeLessThan(0.05)
        }
    })

  it('would notice an arm over the face, a sliding foot and a snap', () => {
    const a = make(3, 1)
    watch(a, 0.5)
    const r = watch(a, 1, (t) => {
      Object.assign(a.pose.b, { x: -34, y: -20, over: 1 })
      a.pose.fa.x += 2
      if (Math.abs(t - 0.5) < FRAME / 2) a.pose.body.x += 30
    })
    expect(r.faceTime).toBeGreaterThan(0.5)
    expect(r.slide).toBeGreaterThan(SLIDE)
    expect(r.snap).toBeGreaterThan(SNAP)
  })
})

describe('Nota, interrupted at any moment', () => {
  it('blends from any movement into any other', () => {
    const bad: string[] = []
    for (const [name, , first] of ACTS)
      for (const [then, , second] of ACTS)
        for (const at of [0.35, 0.95, 1.65, 2.75]) {
          const a = make(3, 1)
          a.tick(FRAME)
          first(a)
          for (let t = 0; t < at; t += FRAME) a.tick(FRAME)
          // Entering begins somewhere else on purpose.
          if (then === 'enter') continue
          let cut = false
          const r = watch(
            a,
            0.7,
            (t) => {
              if (cut || t < 0.05) return
              cut = true
              second(a)
            },
            true,
          )
          const what = `${name}, after ${at} s ${then}`
          expect(r.broken, what).toBe(0)
          if (r.snap >= LEAP) bad.push(`${what}: ${r.snapAt} ${r.snap.toFixed(1)}`)
        }
    expect(bad).toEqual([])
  }, 60_000)

  const whims: Array<(a: Actor, rng: () => number) => void> = [
    (a, rng) => a.walkTo(rng() * 600 - 300),
    (a) => a.wait(true),
    (a) => a.wait(false),
    (a, rng) => a.right(1 + Math.floor(rng() * 10)),
    (a) => a.wrong(),
    (a) => a.read(true),
    (a) => a.read(false),
    (a, rng) => a.hopTo(rng() * 600 - 300),
    (a, rng) => a.play(Math.floor(rng() * play.length)),
    (a) => a.input(),
    (a) => a.sleep(),
    (a, rng) => a.talk(rng() > 0.5),
    (a, rng) => a.touch((['head', 'belly', 'a', 'b'] as const)[Math.floor(rng() * 4)] ?? 'head'),
    (a) => a.levelUp(a.phase),
  ]
  for (const seed of [1, 2, 3, 4])
    it(`blends from the pose it is in (${seed})`, () => {
      const rng = seeded(seed * 7919)
      const a = make(PHASES[seed % 5] ?? 3, seed % 2 ? 1 : -1, seed)
      let next = 0.3
      let did = ''
      const r = watch(
        a,
        60,
        (t) => {
          if (t < next) return
          next = t + 0.05 + rng() * 1.4
          const i = Math.floor(rng() * whims.length)
          did += ` ${i}@${t.toFixed(1)}`
          whims[i]?.(a, rng)
        },
        true,
      )
      expect(r.broken).toBe(0)
      expect(r.snap, `${r.snapAt} after${did.slice(-60)}`).toBeLessThan(LEAP)
    })

  it('hangs from the hand, falls and lands on its feet', () => {
    for (const phase of PHASES) {
      const a = make(phase, 1)
      watch(a, 0.5)
      const from = a.skeleton.at(0, -a.skeleton.build.h * 0.9)
      a.grab(from.x, from.y)
      const held = watch(a, 2, (t) =>
        a.dragTo(from.x + Math.sin(t * 5) * 110, from.y - Math.min(110, t * 300)),
      )
      expect(a.state).toBe('drag')
      expect(held.broken).toBe(0)
      expect(held.snap, held.snapAt).toBeLessThan(LEAP)
      expect(a.shown.lift).toBeLessThan(-60)
      a.release()
      const fall = watch(a, 3)
      expect(a.state).toBe('idle')
      expect(a.shown.lift).toBe(0)
      expect(fall.broken).toBe(0)
      expect(fall.snap, fall.snapAt).toBeLessThan(LEAP)
    }
  })
})
