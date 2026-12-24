import type { Clip } from '.'
import type { Fx } from '../fx'
import { seatedFeet } from '../postures'
import type { Me, Score } from '../score'

/** Pulls in a little chair and sits down. Ends in the sitting posture. */
export const sit: Clip = (s) => {
  const seat = s.seat
  const feet = seatedFeet(s.cue.phase, 'sit')
  s.stay()
  // Looks round for the chair, reaches back, draws it in.
  s.key(0, 0.01, { chairX: -104, chair: 0 })
  s.key(0.05, 0.3, { chair: 1 }, 'back')
  s.key(0.05, 0.3, {
    face: { gx: -0.8, gy: 0.3 },
    near: { x: -58, y: 20, turn: 240, bend: 1 },
    body: { lean: -7, y: 4 },
  })
  s.hands(0.2, { near: 'hold' })
  s.key(0.42, 0.5, { chairX: 0 }, 'strong')
  s.key(0.42, 0.5, { near: { x: -34, y: 36, turn: 200 }, body: { lean: 1 } }, 'strong')
  s.hands(0.95, { near: 'fist' })
  // A little jump onto the seat: down first, then up and back.
  s.key(0.8, 0.14, { body: { y: 9, sq: -0.08 } }, 'out')
  s.key(0.94, 0.16, { body: { y: seat * 0.1 - 6, sq: 0.07 } }, 'out')
  s.key(1.1, 0.16, { body: { y: seat + 3, sq: -0.09, lean: 0 } }, 'in')
  s.key(1.26, 0.24, { body: { y: seat, sq: 0, lean: -2 } })
  s.key(0.94, 0.3, {
    near: { x: -14, y: 46, turn: 176 },
    far: { x: 10, y: 46, turn: 190 },
    face: { gx: 0.35, gy: 0 },
  })
  const side = { toe: 1, bend: -1, turn: 0 }
  s.step(0.94, 0.3, 'ff', { x: feet.far, y: -1, ...side }, 8)
  s.step(1.04, 0.3, 'nf', { x: feet.near, ...side }, 8)
  s.hold(1.9)
}

/** Sitting and waiting. Small moves and long holds, so that nobody is disturbed. */
export const waiting: Clip[] = [
  // Crosses its legs and taps the foot in the air.
  (s) => {
    // The near leg over the knee of the far one.
    const feet = seatedFeet(s.cue.phase, 'sit')
    s.key(0.2, 0.5, { nf: { x: feet.far + 8, y: -27, turn: -8 } })
    s.key(0.1, 0.5, { far: { x: 34, y: 22, turn: 150 } })
    s.key(0.2, 0.5, { body: { lean: -4 } })
    const tap = 1.1
    for (let i = 0; i < 6; i++) {
      s.key(tap + i * 0.55, 0.16, { nf: { turn: -22 } }, 'out')
      s.key(tap + i * 0.55 + 0.16, 0.24, { nf: { turn: -6 } })
    }
    s.hold(6.4)
  },
  // Chin on its hand, thinking along.
  (s) => {
    s.key(0.1, 0.55, { far: { x: -34, y: 47, turn: -8, bend: -1 }, body: { lean: 4 } })
    s.key(0.1, 0.02, { far: { over: 1 } })
    s.key(0.3, 0.5, { face: { gx: 0.5, gy: -0.5, brow: 5, lid: 0.18 } })
    s.key(3.2, 0.5, { face: { gx: -0.3, gy: -0.4 } })
    s.key(5.6, 0.45, { far: { x: 10, y: 46, turn: 190 }, body: { lean: -2 } })
    s.key(6.05, 0.02, { far: { over: 0 } })
    s.hold(6.4)
  },
  // A look at its tiny watch, then back to you.
  (s) => {
    s.key(0.1, 0.35, { watch: 1 }, 'back')
    s.key(0.15, 0.45, {
      near: { x: 14, y: 34, turn: 62, bend: 1 },
      face: { gx: -0.5, gy: 0.75, lid: 0.25 },
    })
    s.key(1.5, 0.2, { face: { brow: 8 } }, 'back')
    s.key(2, 0.4, {
      near: { x: -14, y: 46, turn: 176 },
      face: { gx: 0.35, gy: 0, lid: 0.1, brow: 2 },
    })
    s.key(2.2, 0.25, { watch: 0 }, 'in')
    s.hold(6)
  },
  // Flips through its own pages.
  (s) => {
    s.key(0.1, 0.4, { far: { x: 42, y: -46, turn: 344, bend: 1 }, face: { gx: 0.5, gy: -0.7 } })
    s.hands(0.1, { far: 'open' })
    s.key(0.4, 0.4, { fan: 0.8 }, 'out')
    s.key(0.4, 1.9, { riffle: 2 }, 'io')
    for (let i = 0; i < 4; i++) {
      s.key(0.6 + i * 0.42, 0.2, { far: { x: 48, y: -38, turn: 4 } })
      s.key(0.8 + i * 0.42, 0.2, { far: { x: 40, y: -48, turn: 338 } })
    }
    s.key(2.3, 0.3, { fan: 0 }, 'in')
    s.key(2.5, 0.4, { far: { x: 10, y: 46, turn: 190, bend: -1 }, face: { gx: 0.35, gy: 0 } })
    s.hands(2.5, { far: 'fist' })
    s.hold(6)
  },
  // Just sits there and looks at the card with you.
  (s) => {
    s.key(0.4, 0.5, { face: { gx: 0.7, gy: -0.15 } })
    s.key(3, 0.4, { body: { lean: 1 } })
    s.hold(5.5)
  },
]

/**
 * Reads its own little book on its chair while you study: long quiet stretches, eyes along the
 * lines, now and then a page. It holds the book until something else begins.
 */
export const reading: Clip = (s) => {
  const holding = s.cue.now.items.book.size > 0.5
  if (!holding) s.grip(0, 'book', 'near', { x: 44, y: -14, turn: 0 })
  s.hands(0, { near: 'hold', far: 'hold' })
  s.key(0, holding ? 0.05 : 0.45, {
    // Low enough that the mouth stays free.
    near: { x: 20, y: 68, turn: 24, bend: 1 },
    far: { x: -8, y: 69, turn: 336, bend: -1 },
  })
  s.key(0, 0.01, { far: { over: 1 } })
  s.key(holding ? 0 : 0.3, 0.25, { items: { book: { size: 1.2 } } }, 'back')
  s.key(0, 0.4, { face: { gx: -0.35, gy: 0.75, lid: 0.2 }, body: { lean: 1 } })
  const lines = 7
  for (let i = 0; i < lines; i++) {
    s.key(0.7 + i * 1.25, 0.95, { face: { gx: 0.35 } })
    s.key(1.68 + i * 1.25, 0.24, { face: { gx: -0.35 } })
  }
  // Turns the page.
  const t = 0.9 + lines * 1.25
  s.key(t, 0.22, { far: { x: 4, y: 61, turn: 350 }, face: { gy: 0.6, brow: 5 } })
  s.key(t + 0.24, 0.26, { far: { x: -8, y: 69, turn: 336 }, face: { gy: 0.75, brow: 2 } })
  s.hold(t + 0.7)
}

const cheer =
  (count: number, force = 1) =>
  (fx: Fx, me: Me) =>
    fx.confetti(me.x, me.lift - me.h * 0.9, count, force)

/** Down and wind up: the bigger the jump, the longer. */
function crouch(s: Score, t: number, d: number, deep = 1) {
  s.key(
    t,
    d,
    { body: { y: 15 * deep, sq: -0.15 * deep, lean: 3 }, face: { gy: 0.3, brow: -1, lid: 0.12 } },
    'out',
  )
  s.key(
    t,
    d,
    { near: { x: -48, y: 18, turn: 236, bend: 1 }, far: { x: 46, y: 20, turn: 126, bend: -1 } },
    'out',
  )
  return t + d
}
/** Feet pulled up in the air and out again for the landing. */
function tuck(s: Score, from: number, to: number, spread = 0) {
  const span = to - from
  for (const foot of ['nf', 'ff'] as const) {
    const side = foot === 'nf' ? -1 : 1
    s.key(
      from,
      span * 0.4,
      { [foot]: { x: s.home(foot) + side * spread, y: spread ? -6 : -13, turn: 30 } },
      'out',
    )
    s.key(from + span * 0.5, span * 0.45, { [foot]: { x: s.home(foot), y: 0, turn: 0 } })
  }
}
const REACH = {
  near: { x: -40, y: -50, turn: 336, bend: -1 },
  far: { x: 42, y: -50, turn: 24, bend: 1 },
}
/** The proof: thumb up, held long enough to be read. */
function thumbsUp(s: Score, t: number, both = false) {
  s.hands(t, { near: both ? 'thumbsUp' : 'fist', far: 'thumbsUp' })
  s.key(t, 0.14, { far: { x: 30, y: 16, turn: 60, bend: 1 }, body: { lean: -5 } }, 'out')
  s.key(t + 0.14, 0.26, { far: { x: 41, y: -24, turn: 6 }, body: { lean: 0 } }, 'back')
  s.key(
    t,
    0.4,
    { near: both ? { x: -42, y: -20, turn: 352, bend: -1 } : { x: -8, y: 34, turn: 130, bend: 1 } },
    'back',
  )
  s.key(t, 0.3, { face: { gx: 0.2, gy: 0, brow: 5, lid: 0.05, shut: 0 } })
  s.hold(t + 1.35)
}

/** One full turn in the air, facing the same way again. */
function spin(s: Score, from: number, to: number, turns = 1) {
  s.at(from, (p) => (p.orbit = 1))
  s.key(from, to - from, { yaw: 35 + 360 * turns }, 'io')
  s.around += turns
}

export const right: Clip[] = [
  // The classic: big jump, full turn, confetti, thumb up.
  (s) => {
    s.mouth(0, 'grin')
    const up = crouch(s, 0, 0.24)
    const down = s.jump(up, 92)
    s.key(
      up,
      0.14,
      { body: { sq: 0.15, y: -3, lean: 0 }, face: { brow: 9, lid: 0, gy: -0.3 } },
      'out',
    )
    s.key(up, 0.2, REACH, 'out')
    s.hands(up, { near: 'open', far: 'open' })
    s.mouth(up, 'laugh')
    spin(s, up + 0.04, down - 0.05)
    tuck(s, up, down)
    s.fx(up + 0.2, cheer(20))
    s.key(up + 0.2, down - up - 0.2, { body: { sq: 0.04 } })
    s.land(down, 1.2)
    s.key(down - 0.1, 0.2, { near: { x: -46, y: 10, turn: 250 }, far: { x: 46, y: 10, turn: 110 } })
    thumbsUp(s, down + 0.24)
    s.mouth(down + 0.24, 'grin')
  },
  // A star: arms and legs out at the top.
  (s) => {
    s.mouth(0, 'determined')
    const up = crouch(s, 0, 0.28, 1.1)
    const down = s.jump(up, 98)
    s.key(up, 0.12, { body: { sq: 0.16, y: -4, lean: 0 } }, 'out')
    s.hands(up, { near: 'open', far: 'open' })
    s.mouth(up + 0.08, 'grin')
    spin(s, up + 0.02, up + (down - up) * 0.62)
    const top = up + (down - up) * 0.45
    s.key(
      up,
      top - up,
      { near: { x: -20, y: -52, turn: 356, bend: -1 }, far: { x: 20, y: -52, turn: 4, bend: 1 } },
      'out',
    )
    s.key(
      top,
      0.13,
      {
        near: { x: -62, y: -20, turn: 300 },
        far: { x: 62, y: -20, turn: 60 },
        body: { sq: -0.04 },
        face: { brow: 9, lid: 0 },
      },
      'back',
    )
    tuck(s, up, down, 22)
    s.fx(top, (fx, me) => {
      fx.confetti(me.x, me.lift - me.h * 0.7, 12, 0.9)
      fx.burst(me.x, me.lift - me.h * 0.55, 8, 330)
    })
    s.land(down, 1.25)
    thumbsUp(s, down + 0.26, true)
  },
  // A fist into the sky, spinning up like a screw.
  (s) => {
    s.mouth(0, 'determined')
    const up = crouch(s, 0, 0.3, 1.15)
    s.key(0, 0.3, { yaw: 12 }, 'out')
    const down = s.jump(up, 86)
    s.hands(0, { near: 'fist', far: 'fist' })
    s.key(
      up,
      0.14,
      {
        body: { sq: 0.17, y: -4, lean: 0 },
        far: { x: 22, y: -62, turn: 4, bend: 1 },
        near: { x: -8, y: 32, turn: 150, bend: 1 },
      },
      'out',
    )
    s.mouth(up, 'laugh')
    s.shut(up + 0.05, down + 0.1, 'happy')
    spin(s, up, down - 0.02, 1)
    tuck(s, up, down)
    s.fx(up + 0.12, cheer(12, 0.8))
    s.fx(up + 0.34, cheer(10, 1.1))
    s.land(down, 1.1)
    s.mouth(down + 0.22, 'grin')
    thumbsUp(s, down + 0.28)
  },
  // Three quick hops that grow, the last one with the turn.
  (s) => {
    s.mouth(0, 'grin')
    s.hands(0, { near: 'fist', far: 'fist' })
    let t = 0
    for (const height of [16, 28]) {
      s.key(t, 0.09, { body: { y: 9, sq: -0.09, lean: height > 20 ? 3 : -5 } }, 'out')
      const down = s.jump(t + 0.09, height)
      s.key(t + 0.09, 0.1, { body: { sq: 0.08, y: -2 } }, 'out')
      s.key(
        t + 0.05,
        0.2,
        { near: { x: -34, y: -28, turn: 344, bend: -1 }, far: { x: 34, y: 16, turn: 90, bend: 1 } },
        'out',
      )
      s.key(t + 0.25, 0.14, {
        near: { x: -34, y: 14, turn: 260 },
        far: { x: 34, y: -28, turn: 16 },
      })
      t = down
      s.fx(t, (fx, me) => fx.dust(me.x, -2, 2, 0.5))
    }
    const up = crouch(s, t, 0.16)
    const down = s.jump(up, 90)
    s.key(up, 0.12, { body: { sq: 0.15, y: -3, lean: 0 } }, 'out')
    s.key(up, 0.2, REACH, 'out')
    s.hands(up, { near: 'open', far: 'open' })
    s.mouth(up, 'laugh')
    spin(s, up + 0.03, down - 0.05)
    tuck(s, up, down)
    s.fx(up + 0.24, cheer(20))
    s.land(down, 1.2)
    thumbsUp(s, down + 0.24)
    s.mouth(down + 0.24, 'tongueOut')
  },
  // Can't believe it, then jumps for joy and claps.
  (s) => {
    s.mouth(0, 'o')
    s.key(
      0,
      0.12,
      { body: { sq: 0.1, y: -3, lean: -6 }, face: { brow: 11, lid: 0, gx: 0.2 } },
      'out',
    )
    s.hands(0, { near: 'open', far: 'open' })
    s.key(
      0,
      0.18,
      { near: { x: -40, y: 0, turn: 300, bend: -1 }, far: { x: 40, y: 0, turn: 60, bend: 1 } },
      'back',
    )
    s.mouth(0.42, 'grin')
    const up = crouch(s, 0.36, 0.2)
    const down = s.jump(up, 88)
    s.key(up, 0.12, { body: { sq: 0.15, y: -3, lean: 0 } }, 'out')
    s.key(up, 0.2, REACH, 'out')
    s.shut(up, down + 0.2, 'happy')
    s.mouth(up, 'laugh')
    spin(s, up + 0.03, down - 0.05)
    tuck(s, up, down)
    s.fx(up + 0.2, cheer(18))
    s.land(down, 1.15)
    thumbsUp(s, down + 0.24)
    s.mouth(down + 0.3, 'smile')
  },
]

/** Four beats of dancing: hips and arms from side to side, feet tapping. Returns its end. */
function dance(s: Score, t0: number, beats: number, beat = 0.27) {
  s.hands(t0, { near: 'fist', far: 'fist' })
  let t = t0
  for (let i = 0; i < beats; i++) {
    const side = i % 2 ? 1 : -1
    s.key(t, beat * 0.6, { body: { x: side * 9, lean: side * 7, y: 7, sq: -0.05 } })
    s.key(t + beat * 0.6, beat * 0.4, { body: { y: 0, sq: 0.03 } })
    s.key(t, beat, { yaw: side > 0 ? 35 : 14 })
    s.key(
      t,
      beat * 0.8,
      side > 0
        ? { near: { x: -28, y: 26, turn: 200, bend: 1 }, far: { x: 40, y: -38, turn: 18, bend: 1 } }
        : {
            near: { x: -40, y: -38, turn: 342, bend: -1 },
            far: { x: 28, y: 26, turn: 160, bend: -1 },
          },
      'back',
    )
    // The free foot taps on its toes.
    const free = side > 0 ? 'nf' : 'ff'
    s.key(t, beat * 0.5, { [free]: { turn: 30 } }, 'out')
    s.key(t + beat * 0.5, beat * 0.5, { [free]: { turn: 0 } })
    t += beat
  }
  return t
}
function twirl(s: Score, t: number, turns: number) {
  const up = crouch(s, t, 0.2)
  const down = s.jump(up, 70)
  s.key(up, 0.12, { body: { sq: 0.14, y: -3, lean: 0, x: 0 } }, 'out')
  s.key(
    up,
    0.18,
    { near: { x: -14, y: -56, turn: 2, bend: -1 }, far: { x: 14, y: -56, turn: -2, bend: 1 } },
    'out',
  )
  spin(s, up, down - 0.03, turns)
  tuck(s, up, down)
  s.fx(up + 0.1, (fx, me) => {
    for (let i = 0; i < 10; i++)
      fx.spawn({
        kind: 'spark',
        color: i % 2 ? '#f9b934' : '#fdf3dc',
        x: me.x,
        y: me.lift - 20 - i * 13,
        orbit: { r: 74, flat: 0.25, at: i / 10, speed: 1.2 },
        vy: -30,
        spin: 200,
        size: 1.1,
        life: 1.1,
      })
  })
  s.land(down, 1.1)
  return down + 0.24
}
/** 3, 5 and 10 in a row: a dance, then a spin with sparkles, then fireworks. */
export const streak: Clip = (s, { streak: size = 3 }) => {
  s.mouth(0, 'grin')
  s.key(0, 0.2, { face: { brow: 6, gx: 0.2, gy: 0, lower: 0.12 } })
  let t = dance(s, 0.1, 6)
  s.fx(t - 0.8, cheer(size === 3 ? 14 : 8, 0.9))
  if (size > 3) {
    s.mouth(t, 'laugh')
    t = twirl(s, t, 1)
    s.mouth(t, 'grin')
    t = dance(s, t + 0.05, size === 10 ? 4 : 2)
  }
  if (size === 10) {
    const fire = (at: number, dx: number, dy: number, color: string) =>
      s.fx(at, (fx, me) => {
        fx.burst(me.x + dx, me.lift - me.h * 0.75 - dy, 12, 300, 'star', color)
        fx.burst(me.x + dx, me.lift - me.h * 0.75 - dy, 8, 170, 'spark', '#fdf3dc')
      })
    s.key(t, 0.3, { face: { gy: -0.8, gx: -0.4 } })
    fire(t + 0.15, -86, 70, '#ff6a52')
    fire(t + 0.55, 88, 84, '#f9b934')
    s.key(t + 0.5, 0.2, { face: { gx: 0.7 } })
    fire(t + 0.95, 0, 118, '#1fae8c')
    s.mouth(t + 0.1, 'o')
    s.key(t, 0.35, { ...REACH, body: { x: 0, lean: 0 } }, 'back')
    s.hands(t, { near: 'open', far: 'open' })
    s.mouth(t + 0.6, 'laugh')
    t += 1.35
  }
  s.key(t, 0.3, { body: { x: 0 }, yaw: 35 })
  s.mouth(t + 0.1, 'grin')
  thumbsUp(s, t, true)
}

/** A small slump, then: next time! Kind to the student at every moment. */
export const wrong: Clip[] = [0, 1].map((v): Clip => (s) => {
  s.mouth(0, 'worried')
  s.key(0, 0.4, {
    body: { y: 7, sq: -0.05, lean: 4 },
    near: { x: -22, y: 46, turn: 184 },
    far: { x: 20, y: 48, turn: 176 },
  })
  s.key(0, 0.35, { face: { tilt: 14, brow: 1, gy: 0.5, gx: 0.2, lid: 0.2 } })
  // Up again: a breath, a nod, and the fist.
  s.key(
    0.85,
    0.3,
    { body: { y: -1, sq: 0.04, lean: -4 }, face: { tilt: 0, brow: 5, gy: 0, gx: 0.2, lid: 0.04 } },
    'back',
  )
  s.mouth(0.9, v ? 'smile' : 'determined')
  s.hands(0.85, { far: 'fist', near: 'fist' })
  s.key(0.85, 0.26, {
    far: { x: 34, y: 8, turn: 40, bend: 1 },
    near: { x: -8, y: 34, turn: 140, bend: 1 },
  })
  s.mouth(1.15, 'grin')
  for (let i = 0; i < 2; i++) {
    const t = 1.12 + i * 0.34
    s.key(t, 0.15, { far: { x: 36, y: -36, turn: 8 }, body: { sq: 0.05, y: -2, lean: 1 } }, 'back')
    s.key(t + 0.16, 0.16, { far: { x: 36, y: -8, turn: 20 }, body: { sq: -0.03, y: 5, lean: -2 } })
  }
  s.key(1.8, 0.2, { far: { x: 37, y: -32, turn: 8 }, body: { sq: 0, y: 0 } }, 'back')
  s.hold(2.6)
})

/** Speaks for a while, then listens: the face stays with the student. */
export const talk: Clip = (s) => {
  const words = 9 + Math.floor(s.rng() * 6)
  const shapes = ['talk', 'smile', 'o', 'talk', 'grin'] as const
  for (let i = 0; i < words; i++) s.mouth(0.1 + i * 0.13, shapes[Math.floor(s.rng() * 5)] ?? 'talk')
  s.mouth(0.1 + words * 0.13, 'smile')
  s.hands(0, { far: 'open' })
  s.key(
    0,
    0.35,
    {
      far: { x: 44, y: 4, turn: 56, bend: 1 },
      face: { gx: 0.15, gy: 0, brow: 5 },
      body: { lean: 1 },
    },
    'back',
  )
  s.key(0.6, 0.3, { far: { x: 48, y: -4, turn: 48 }, body: { lean: -2 } })
  s.key(1.1, 0.3, { far: { x: 42, y: 6, turn: 62 }, body: { lean: 1, y: 2 } })
  s.key(1.8, 0.4, { far: { x: 27, y: 40, turn: 174, bend: -1 }, body: { lean: -3, y: 0 } })
  s.hold(6 + s.rng() * 3)
}
