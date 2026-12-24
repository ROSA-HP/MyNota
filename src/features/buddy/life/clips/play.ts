import type { Clip } from '.'
import { C } from '../../art/palette'
import { BUILD } from '../../art/phases'
import { hipHeight } from '../../rig/pose'
import { seatedFeet } from '../postures'
import { fallTime, type Score } from '../score'

const rest = {
  near: { x: -30, y: 36, turn: 188, bend: 1 },
  far: { x: 27, y: 40, turn: 174, bend: -1 },
  body: { x: 0, y: 0, lean: -3, sq: 0 },
}

/** Turns on one foot and shows spine and back cover. */
const showOff: Clip = (s) => {
  s.mouth(0, 'smirk')
  s.key(0, 0.3, { face: { gx: 0.8, brow: 5 } })
  // One foot under the middle, the other one off the ground.
  s.step(0.1, 0.3, 'nf', { x: 0, toe: 0.7, bend: 0.2 }, 6)
  s.step(0.46, 0.34, 'ff', { x: 17, y: -19, turn: 30, toe: 1, bend: -1 }, 12)
  s.key(0.46, 0.34, { body: { x: 1, y: 5, lean: 0, sq: 0.03 } })
  s.key(
    0.4,
    0.4,
    { near: { x: -52, y: 2, turn: 284, bend: 1 }, far: { x: 52, y: 2, turn: 76, bend: -1 } },
    'back',
  )
  s.hands(0.4, { near: 'open', far: 'open' })
  s.at(0.8, (p) => (p.orbit = 1))
  s.key(0.8, 0.8, { yaw: 90 })
  s.key(1.9, 1, { yaw: 180 })
  // Posing with its back to us, one hand waves.
  s.key(2.9, 0.4, { body: { lean: 5 } }, 'back')
  s.key(3.1, 0.25, { far: { x: 46, y: -30, turn: 26, bend: 1 } }, 'back')
  s.key(3.35, 0.2, { far: { turn: -6 } })
  s.key(3.55, 0.2, { far: { turn: 30 } })
  s.key(3.75, 0.25, { far: { x: 52, y: 2, turn: 76, bend: -1 }, body: { lean: 0 } })
  s.key(3.9, 1.5, { yaw: 395 })
  s.around++
  s.mouth(4.6, 'grin')
  s.step(5.45, 0.28, 'ff', { x: s.home('ff'), toe: 1, turn: 0, bend: -1 }, 2)
  s.step(5.7, 0.26, 'nf', { x: s.home('nf'), toe: -1, bend: 1 }, 6)
  s.key(5.5, 0.4, rest)
  s.hold(6.2)
}

/** Juggles the letters A, ب and ä. */
const juggle: Clip = (s) => {
  const items = ['a', 'ba', 'ae'] as const
  const low = -hipHeight(s.cue.phase) - BUILD[s.cue.phase].h * 0.42 + 4
  const wide = BUILD[s.cue.phase].w / 2 + 38
  const [left, right] = [-wide, wide + 2]
  s.mouth(0, 'tongueOut')
  s.key(
    0,
    0.35,
    {
      near: { x: -32, y: 22, turn: 300, bend: 1 },
      far: { x: 32, y: 22, turn: 60, bend: -1 },
      yaw: 16,
    },
    'back',
  )
  s.hands(0, { near: 'open', far: 'open' })
  s.key(0.1, 0.3, { face: { gy: -0.7, gx: 0, brow: 6 } })
  const flight = 1.02
  const beat = 0.42
  const throws = 14
  const height = 118 + BUILD[s.cue.phase].h * 0.62
  items.forEach((name, i) => {
    const at = i % 2 ? right : left
    s.key(0.12 + i * 0.05, 0.01, { items: { [name]: { x: at, y: low } } })
    s.key(0.14 + i * 0.05, 0.25, { items: { [name]: { size: 0.9 } } }, 'back')
  })
  for (let j = 0; j < throws; j++) {
    const name = items[j % 3] ?? 'a'
    const t = 0.55 + j * beat
    const from = j % 2
    const target = from ? left : right
    s.key(t, flight, { items: { [name]: { x: target } } }, 'carry')
    s.key(t, flight, { items: { [name]: { turn: j % 4 < 2 ? 14 : -14 } } })
    s.key(t, flight / 2, { items: { [name]: { y: low - height } } }, 'out')
    s.key(t + flight / 2, flight / 2, { items: { [name]: { y: low } } }, 'in')
    const hand = from ? 'far' : 'near'
    s.key(t - 0.12, 0.12, { [hand]: { y: 30 } }, 'io')
    s.key(t, 0.14, { [hand]: { y: 10 } }, 'out')
    s.key(t + 0.14, 0.13, { [hand]: { y: 22 } })
    s.key(t, beat * 0.9, {
      face: { gx: from ? -0.4 : 0.4 },
      body: { x: from ? 3 : -3, lean: from ? 0 : -4 },
    })
  }
  const end = 0.55 + throws * beat + 0.65
  for (const name of items) s.key(end, 0.18, { items: { [name]: { size: 0 } } }, 'in')
  s.mouth(end, 'grin')
  s.key(end, 0.35, { ...rest, yaw: 35, face: { gy: 0, gx: 0.3, brow: 3 } })
  s.hold(end + 0.7)
}

/** Balances a pencil on a finger, longer than anyone would think. */
const balance: Clip = (s) => {
  s.mouth(0, 'tongueOut')
  s.grip(0, 'pencil', 'far', { x: 2, y: -62, turn: -90 })
  s.key(
    0,
    0.4,
    { far: { x: 40, y: 2, turn: 4, bend: 1 }, near: { x: -44, y: 14, turn: 250, bend: 1 } },
    'back',
  )
  s.hands(0, { far: 'point', near: 'open' })
  s.key(0.3, 0.25, { items: { pencil: { size: 0.85 } } }, 'back')
  s.key(0.3, 0.3, { face: { gx: 0.85, gy: -0.6, brow: 7, lower: 0.1 } })
  // Each time it tips further, and is caught again.
  let t = 0.7
  for (const [i, tip] of [5, -8, 7, -12, 14, -17].entries()) {
    const d = 0.42 + i * 0.03
    s.key(t, d, { items: { pencil: { turn: -90 + tip, x: 2 + tip * 1.0 } } })
    s.key(t + 0.08, d, {
      far: { x: 40 + tip * 0.9, y: 2 - Math.abs(tip) * 0.2 },
      body: { x: tip * 0.5, lean: -tip * 0.4 },
      near: { y: 14 - tip },
    })
    t += d
  }
  s.key(t, 0.4, {
    items: { pencil: { turn: -90, x: 2 } },
    far: { x: 40, y: 0 },
    body: { x: 0, lean: 0 },
  })
  s.mouth(t + 0.2, 'grin')
  t += 1
  // Tosses it up, and it is gone.
  s.key(t, 0.12, { far: { y: 14 } }, 'out')
  s.key(t + 0.12, 0.3, { far: { y: -20 }, items: { pencil: { y: -122, turn: 90 } } }, 'out')
  s.key(t + 0.3, 0.16, { items: { pencil: { size: 0 } } }, 'in')
  s.fx(t + 0.44, (fx, me) => {
    const h = me.hand('far')
    fx.burst(h.x, h.y - 96, 7, 120, 'spark')
  })
  s.key(t + 0.7, 0.4, { ...rest, face: { gx: 0.3, gy: 0, brow: 3, lower: 0 } })
  s.hold(t + 1.2)
}

/** Blows soap bubbles and watches them go. */
const bubbles: Clip = (s) => {
  s.grip(0, 'wand', 'far', { x: 0, y: -26, turn: -14 })
  s.hands(0, { far: 'hold' })
  s.key(0, 0.35, { far: { x: 30, y: 12, turn: 6, bend: 1 } }, 'back')
  s.key(0.2, 0.25, { items: { wand: { size: 0.9 } } }, 'back')
  for (const t of [0.6, 2.3]) {
    // Breathe in, lean back; then out, long and gentle.
    s.key(t, 0.5, { body: { sq: 0.07, lean: -8, y: -2 }, face: { gx: 0.8, gy: 0.1, brow: 7 } })
    s.mouth(t, 'o')
    s.mouth(t + 0.5, 'whistle')
    s.key(t + 0.5, 0.2, { body: { sq: -0.05, lean: 3, y: 4 }, face: { lid: 0.3 } }, 'out')
    for (let i = 0; i < 6; i++)
      s.fx(t + 0.6 + i * 0.12, (fx, me) => {
        const h = me.hand('far')
        fx.spawn({
          kind: 'bubble',
          x: h.x + 14 * me.dir,
          y: h.y - 52,
          vx: (60 + s.rng() * 50) * me.dir,
          vy: -30 - s.rng() * 26,
          drag: 0.7,
          g: -9,
          sway: 7,
          rate: 0.5 + s.rng() * 0.4,
          turn: 0,
          size: 0.45 + s.rng() * 0.75,
          life: 1.8 + s.rng() * 1.2,
        })
      })
    s.key(t + 1.3, 0.35, { body: { sq: 0, lean: -3, y: 0 }, face: { gy: -0.6, lid: 0.04 } })
    s.mouth(t + 1.35, 'smile')
  }
  s.key(4.4, 0.2, { items: { wand: { size: 0 } } }, 'in')
  s.key(4.4, 0.4, { ...rest, face: { gx: 0.3, gy: 0, brow: 3 } })
  s.hold(5)
}

/** Reads a tiny book, turns a page, and laughs until it shakes. */
const read: Clip = (s) => {
  s.grip(0, 'book', 'near', { x: 44, y: -14, turn: 0 })
  s.hands(0, { near: 'hold', far: 'hold' })
  s.key(0, 0.4, {
    near: { x: 20, y: 57, turn: 24, bend: 1 },
    far: { x: -8, y: 58, turn: 336, bend: -1 },
  })
  s.key(0, 0.01, { far: { over: 1 } })
  s.key(0.3, 0.25, { items: { book: { size: 1.2 } } }, 'back')
  s.key(0.3, 0.4, { face: { gx: -0.35, gy: 0.75, lid: 0.22 }, body: { lean: 2 } })
  for (let i = 0; i < 4; i++) s.key(0.9 + i * 0.5, 0.36, { face: { gx: i % 2 ? -0.35 : 0.35 } })
  s.key(2.5, 0.2, { face: { brow: 9, lid: 0 } }, 'back')
  s.mouth(2.5, 'o')
  s.mouth(3, 'laugh')
  s.shut(3, 5, 'happy')
  s.key(2.95, 0.25, { body: { lean: -8, y: 2 } })
  for (let i = 0; i < 7; i++) {
    s.key(3.2 + i * 0.24, 0.11, { body: { sq: -0.05, y: 5 } }, 'out')
    s.key(3.31 + i * 0.24, 0.13, { body: { sq: 0.035, y: 0 } })
  }
  s.mouth(5, 'grin')
  s.key(5.1, 0.2, { items: { book: { size: 0 } } }, 'in')
  s.key(5.2, 0.4, { ...rest, face: { gx: 0.3, gy: 0, lid: 0.06, brow: 3 } })
  s.key(5.5, 0.01, { far: { over: 0 } })
  s.hands(5.2, { near: 'fist', far: 'fist' })
  s.hold(5.9)
}

/** A long stretch, up on its toes, and a shake. */
export const stretch: Clip = (s) => {
  s.mouth(0, 'yawn')
  s.key(0, 0.4, {
    body: { y: 9, sq: -0.07, lean: 2 },
    near: { x: -24, y: 26, turn: 200 },
    far: { x: 22, y: 28, turn: 160 },
  })
  s.hands(0.2, { near: 'fist', far: 'fist' })
  s.key(0.4, 0.8, {
    body: { y: -9, sq: 0.13, lean: -4 },
    near: { x: -24, y: -62, turn: 350, bend: -1 },
    far: { x: 26, y: -62, turn: 10, bend: 1 },
  })
  s.shut(0.3, 2.1, 'sleep')
  for (const foot of ['nf', 'ff'] as const) {
    s.key(0.5, 0.6, { [foot]: { turn: 22 } })
    s.key(2, 0.3, { [foot]: { turn: 0 } })
  }
  s.key(1.3, 0.35, { body: { lean: 6 } })
  s.key(1.65, 0.35, { body: { lean: -7 } })
  s.key(
    2,
    0.25,
    {
      body: { y: 8, sq: -0.09, lean: 0 },
      near: { x: -44, y: 24, turn: 230, bend: 1 },
      far: { x: 42, y: 26, turn: 130, bend: -1 },
    },
    'in',
  )
  s.mouth(2.1, 'smile')
  for (let i = 0; i < 4; i++) s.key(2.3 + i * 0.09, 0.09, { body: { skew: i % 2 ? 4 : -4 } })
  s.key(2.66, 0.2, { body: { skew: 0 } })
  s.key(2.4, 0.4, rest)
  s.hold(3.1)
}

/**
 * Moonwalk: glides backwards. The only dance in which a flat foot is meant to slide, while the
 * other one stands on its toes.
 */
export const moonwalk: Clip = (s) => {
  s.mouth(0, 'smirk')
  s.key(0, 0.4, { yaw: 62, face: { gx: 0.6, lid: 0.2, brow: 3 }, body: { lean: 7, y: 3 } })
  const side = { toe: 1, bend: -1 }
  s.step(0.02, 0.3, 'nf', { x: -14, ...side }, 6)
  s.step(0.28, 0.3, 'ff', { x: 14, ...side }, 6)
  s.key(0.1, 0.4, {
    near: { x: -20, y: 36, turn: 190, bend: 1 },
    far: { x: 6, y: 40, turn: 186, bend: 1 },
  })
  const T = 0.46
  const step = 26
  let x = 0
  for (let i = 0; i < 6; i++) {
    const t = 0.65 + i * T
    const slide = i % 2 ? 'nf' : 'ff'
    const stand = i % 2 ? 'ff' : 'nf'
    x -= step
    s.key(t - 0.08, 0.14, { [stand]: { turn: 34 }, [slide]: { turn: 0 } }, 'io')
    s.key(t, T * 0.92, { [slide]: { x: (x - 6) / s.legs } }, 'io')
    s.key(t, T * 0.92, { x: x + step / 2 }, 'io')
    s.key(
      t,
      T * 0.5,
      { body: { y: 5 }, near: { x: i % 2 ? -4 : -34 }, far: { x: i % 2 ? -8 : 20 } },
      'io',
    )
    s.key(t + T * 0.5, T * 0.5, { body: { y: 2 } })
  }
  // Hat off: a half turn of the hand and a point.
  const t = 0.65 + 6 * T
  s.key(t, 0.25, { x, nf: { turn: 0 }, ff: { turn: 0 } })
  s.key(
    t,
    0.3,
    { yaw: 35, far: { x: 48, y: -24, turn: 38, bend: 1 }, body: { lean: -6, y: 0 } },
    'back',
  )
  s.hands(t, { far: 'point' })
  s.mouth(t, 'grin')
  s.step(t + 0.25, 0.26, 'nf', { x: x / s.legs + s.home('nf'), toe: -1, bend: 1 }, 6)
  s.step(t + 0.48, 0.26, 'ff', { x: x / s.legs + s.home('ff'), toe: 1, bend: -1 }, 6)
  s.hold(t + 1.3)
}

/** Skips with its own bookmark as the rope. */
const skip: Clip = (s) => {
  s.mouth(0, 'grin')
  s.hands(0, { near: 'fist', far: 'fist' })
  s.key(
    0,
    0.4,
    {
      yaw: 8,
      near: { x: -40, y: 24, turn: 246, bend: 1 },
      far: { x: 40, y: 24, turn: 114, bend: -1 },
      face: { gx: 0, brow: 5 },
    },
    'back',
  )
  s.key(0.3, 0.35, { rope: 1 }, 'back')
  s.key(0, 0.01, { swing: 0 })
  const turns = 7
  const beat = 0.52
  const height = 24
  const up = fallTime(height * s.jumpy)
  for (let i = 0; i < turns; i++) {
    const t = 0.8 + i * beat
    s.key(t, beat, { swing: i + 1 }, 'carry')
    // The rope is under the feet half way through its circle.
    const off = t + beat / 2 - up
    s.key(off - 0.1, 0.1, { body: { y: 8, sq: -0.07 } }, 'out')
    const down = s.jump(off, height)
    s.key(off, 0.09, { body: { y: -2, sq: 0.07 } }, 'out')
    s.key(down, 0.08, { body: { y: 6, sq: -0.06 } }, 'out')
    for (const foot of ['nf', 'ff'] as const) {
      s.key(off, up, { [foot]: { turn: 26 } }, 'out')
      s.key(off + up, up, { [foot]: { turn: 0 } })
    }
    s.key(t, beat / 2, { near: { y: 16 }, far: { y: 16 } })
    s.key(t + beat / 2, beat / 2, { near: { y: 27 }, far: { y: 27 } })
    s.fx(down, (fx, me) => fx.dust(me.x, -2, 2, 0.45))
  }
  const end = 0.8 + turns * beat
  s.mouth(end - 1, 'laugh')
  s.mouth(end + 0.2, 'smile')
  s.key(end + 0.08, 0.3, { rope: 0 }, 'in')
  s.key(end + 0.1, 0.4, { ...rest, yaw: 35, face: { gx: 0.35, brow: 3 } })
  s.hold(end + 0.7)
}

export const play: Clip[] = [showOff, juggle, balance, bubbles, read, stretch, moonwalk, skip]
export const PLAYS = [
  'Show the back',
  'Juggle letters',
  'Balance a pencil',
  'Bubbles',
  'Tiny book',
  'Stretch',
  'Moonwalk',
  'Skipping rope',
]

/** Yawns, stretches, sits down, closes like a book. */
export const fallAsleep: Clip = (s) => {
  s.stay()
  stretch(s, { variant: 0 })
  const t = 2.75
  s.mouth(t - 0.3, 'yawn')
  s.shut(t + 0.9, Infinity, 'sleep')
  s.key(t - 0.2, 0.4, { face: { lid: 0.45, brow: 0, gy: 0.3 } })
  const { floor } = s
  const feet = seatedFeet(s.cue.phase, 'floor')
  s.key(t, 0.25, { body: { y: 10, lean: 6, sq: -0.05 } }, 'out')
  s.key(t + 0.25, 0.42, { body: { y: floor + 3, lean: -8, sq: -0.08 } }, 'in')
  s.key(t + 0.67, 0.3, { body: { y: floor, lean: -5, sq: 0 } })
  s.fx(t + 0.67, (fx, me) => fx.dust(me.x, -2, 4, 0.7))
  const side = { toe: 1, bend: -1 }
  s.step(t + 0.05, 0.4, 'ff', { x: feet.far, turn: -46, ...side }, 12)
  s.step(t + 0.24, 0.4, 'nf', { x: feet.near, turn: -52, ...side }, 10)
  s.key(t + 0.3, 0.4, {
    near: { x: -24, y: 28, turn: 200, bend: 1 },
    far: { x: 20, y: 30, turn: 162, bend: -1 },
  })
  // Opens a last time and claps shut.
  s.key(t + 0.95, 0.4, { fan: 0.7 }, 'out')
  s.key(t + 1.4, 0.16, { fan: 0 }, 'in')
  s.key(t + 1.56, 0.08, { body: { sq: -0.07, lean: -3 } }, 'out')
  s.key(t + 1.64, 0.3, { body: { sq: 0, lean: -6 } })
  s.fx(t + 1.56, (fx, me) => fx.dust(me.x, me.lift - me.h * 0.75, 4, 0.5))
  s.mouth(t + 1.5, 'smile')
  s.hold(t + 2.2)
}

/** Asleep: a "Z" now and then, and a slow nod. */
export const asleep: Clip = (s) => {
  s.shut(0, Infinity, 'sleep')
  s.mouth(0, s.rng() < 0.3 ? 'o' : 'smile')
  for (let i = 0; i < 3; i++)
    s.fx(0.6 + i * 0.75, (fx, me) =>
      fx.spawn({
        kind: 'z',
        color: C.gold,
        x: me.x + (me.w * 0.3 + i * 4) * me.dir,
        y: me.lift - me.h * 0.72,
        vx: 16 * me.dir,
        vy: -34,
        sway: 8,
        rate: 0.45,
        turn: -8 + i * 8,
        size: 0.55 + i * 0.22,
        life: 2.2,
      }),
    )
  s.key(0.3, 1.6, { body: { lean: 1 } })
  s.key(2, 1.5, { body: { lean: -5 } })
  s.hold(5 + s.rng() * 2)
}

/** Startled awake, up on its feet, then a smile. */
export const wake: Clip = (s) => {
  // Woken while it was still about to sit down, it starts from where it is.
  const height = s.cue.now.body.y / s.legs
  const down0 = height > s.floor * 0.6
  const floor = down0 ? s.floor : Math.max(4, height * 0.5)
  s.key(
    0,
    0.09,
    {
      face: { shut: 0, lid: 0, brow: 11, gy: -0.1, gx: 0 },
      body: { sq: 0.12, y: floor - 4, lean: 0 },
    },
    'out',
  )
  s.mouth(0, 'o')
  s.hands(0, { near: 'open', far: 'open' })
  s.key(
    0,
    0.16,
    { near: { x: -44, y: -14, turn: 312, bend: -1 }, far: { x: 44, y: -14, turn: 48, bend: 1 } },
    'back',
  )
  s.key(0.35, 0.14, { body: { sq: -0.1, y: floor } }, 'out')
  // Jumps up: feet under the body while it is in the air.
  s.stay()
  const t = down0 ? 0.5 : 0.4
  const down = s.jump(t, down0 ? 26 : 12)
  s.key(t, down - t, { body: { y: 0, sq: 0.06 } }, 'out')
  for (const foot of ['nf', 'ff'] as const)
    s.key(t, down - t, {
      [foot]: {
        x: s.home(foot),
        y: 0,
        turn: 0,
        toe: foot === 'nf' ? -1 : 1,
        bend: foot === 'nf' ? 1 : -1,
      },
    })
  s.land(down, 0.8)
  s.key(down + 0.15, 0.4, { ...rest, face: { gx: -0.5, brow: 6 } })
  s.key(down + 0.6, 0.3, { face: { gx: 0.3, gy: 0, brow: 3 } })
  s.mouth(down + 0.55, 'smile')
  s.hands(down + 0.2, { near: 'fist', far: 'fist' })
  s.hold(down + 1.1)
}

/** A pat on the head. */
export const pat: Clip = (s) => {
  s.shut(0.02, 1.4, 'happy')
  s.mouth(0, 'smile')
  s.key(0, 0.14, { body: { sq: -0.1, y: 6, lean: 2 } }, 'out')
  s.key(0.14, 0.3, { body: { sq: 0.02, y: 0 } }, 'back')
  s.key(0, 0.35, {
    near: { x: -6, y: 46, turn: 160, bend: 1 },
    far: { x: -4, y: 47, turn: 200, bend: -1 },
  })
  for (let i = 0; i < 3; i++) s.key(0.4 + i * 0.3, 0.3, { body: { lean: i % 2 ? -6 : 3 } })
  s.hold(1.6)
}

/** Poked in the belly: giggles. */
export const poke: Clip = (s) => {
  s.mouth(0, 'laugh')
  s.key(0, 0.09, { body: { sq: -0.09, lean: -9, y: 6, skew: 4 } }, 'out')
  s.shut(0.06, 1.15, 'happy')
  s.key(
    0.02,
    0.34,
    { near: { x: 0, y: 45, turn: 130, bend: 1 }, far: { x: -10, y: 46, turn: 230, bend: -1 } },
    'back',
  )
  for (let i = 0; i < 5; i++) {
    s.key(0.16 + i * 0.18, 0.09, { body: { sq: 0.05, y: 0, skew: -3, lean: -6 } }, 'out')
    s.key(0.25 + i * 0.18, 0.09, { body: { sq: -0.05, y: 5, skew: 3, lean: -3 } })
  }
  s.key(1.1, 0.25, { body: { sq: 0, y: 0, skew: 0, lean: -3 } })
  s.mouth(1.2, 'grin')
  s.hold(1.6)
}

/** High five! `variant` 1 is the near hand. */
export const five: Clip = (s, { variant }) => {
  const hand = variant ? 'near' : 'far'
  const side = variant ? -1 : 1
  const at = (x: number, y: number, turn: number, bend: number) => ({
    [hand]: { x: x * side, y, turn: turn * side, bend: bend * side },
  })
  s.hands(0, { [hand]: 'open' })
  s.mouth(0, 'grin')
  s.key(0, 0.13, { ...at(40, 6, 40, 1), body: { lean: -5 * side, y: 4 } }, 'out')
  s.key(0.13, 0.13, { ...at(44, -42, 12, 1), body: { lean: 6 * side, y: -3, sq: 0.06 } }, 'in')
  s.fx(0.27, (fx, me) => {
    const h = me.hand(hand)
    fx.burst(h.x, h.y - 20, 8, 190, 'spark')
  })
  s.key(0.27, 0.09, { ...at(38, -36, 4, 1), body: { sq: -0.04 } }, 'out')
  s.key(0.36, 0.3, { ...at(43, -38, 14, 1), body: { sq: 0, lean: 1, y: 0 } }, 'spring')
  s.key(0, 0.2, { face: { brow: 7, gx: 0.5 * side, gy: -0.1 } })
  s.hold(1.2)
}

const breathIn = (s: Score) => {
  s.key(0, 0.35, {
    body: { y: 9, sq: -0.09 },
    near: { x: -8, y: 34, turn: 150, bend: 1 },
    far: { x: -4, y: 36, turn: 210, bend: -1 },
    yaw: 20,
  })
}
/** 2.5 seconds: glow, whirling pages, the new form bursts out and stands there proudly. */
export const levelUp: Clip = (s, { grow }) => {
  s.mouth(0, 'o')
  breathIn(s)
  s.shut(0.3, 1.5, 'happy')
  s.key(0.05, 0.9, { glow: 1 }, 'back')
  s.key(0.35, 0.95, { lift: -34, body: { y: -4 } }, 'strong')
  for (const foot of ['nf', 'ff'] as const) s.key(0.85, 0.45, { [foot]: { y: 7, turn: 24 } })
  s.key(0.3, 0.4, { fan: 1 }, 'out')
  s.key(0.3, 1, { riffle: 3 }, 'in')
  s.at(0.4, (p) => (p.orbit = 1))
  s.key(0.45, 0.95, { yaw: 35 + 720 }, 'strong')
  s.around += 2
  for (let i = 0; i < 4; i++)
    s.fx(0.3 + i * 0.07, (fx, me) => {
      for (let k = 0; k < 3; k++)
        fx.spawn({
          kind: 'sheet',
          color: C.cream,
          x: me.x,
          y: me.lift - 20 - (i * 3 + k) * 13,
          orbit: { r: 84 + k * 8, flat: 0.28, at: (i * 3 + k) / 12, speed: 1.5 },
          vy: -26,
          spin: 260,
          size: 0.8,
          life: 1.05 - i * 0.07,
        })
    })
  // The flash hides the moment in which one drawing is exchanged for the next.
  s.key(1.12, 0.16, { flash: 1 }, 'in')
  s.at(1.3, () => grow?.())
  s.key(1.34, 0.26, { flash: 0 }, 'in')
  s.fx(1.32, (fx, me) => {
    fx.burst(me.x, me.lift - me.h * 0.5, 14, 420)
    fx.confetti(me.x, me.lift - me.h * 0.7, 16, 1)
  })
  s.mouth(1.3, 'laugh')
  s.hands(1.3, { near: 'fist', far: 'fist' })
  s.key(
    1.3,
    0.12,
    {
      body: { sq: 0.14, lean: 0 },
      near: { x: -44, y: -44, turn: 330, bend: -1 },
      far: { x: 44, y: -44, turn: 30, bend: 1 },
      fan: 0,
    },
    'out',
  )
  s.key(1.45, 0.23, { lift: 0, body: { sq: 0.03 } }, 'in')
  for (const foot of ['nf', 'ff'] as const)
    s.key(1.45, 0.23, { [foot]: { x: s.home(foot), y: 0, turn: 0 } }, 'in')
  s.land(1.68, 1.1)
  proudAt(s, 1.86)
  s.key(1.5, 0.7, { glow: 0 }, 'in')
  s.hold(2.5)
}
/** Hands on its hips, chest out. */
function proudAt(s: Score, t: number) {
  s.key(
    t,
    0.32,
    {
      near: { x: -24, y: 32, turn: 128, bend: 1 },
      far: { x: 22, y: 34, turn: 232, bend: -1 },
      body: { lean: -6, sq: 0.03 },
      face: { brow: 5, gx: 0.2, gy: -0.1, shut: 0 },
    },
    'back',
  )
  s.mouth(t, 'grin')
}
/** After a tap: straight to the proud pose. */
export const proud: Clip = (s) => {
  proudAt(s, 0)
  s.hold(0.9)
}
