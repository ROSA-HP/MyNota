import type { Clip } from '.'
import type { Score } from '../score'
import { ART } from '../../art/phases'
import { sidesOf } from '../../rig/pose'
import { fallTime } from '../score'

/** Hands of a walk: the arm swings against the leg on its side. */
const FORWARD = { near: { x: 10, y: 42, turn: 168 }, far: { x: 40, y: 26, turn: 138 } }
const BACK = { near: { x: -44, y: 28, turn: 222 }, far: { x: -4, y: 42, turn: 190 } }

/** How each age walks: seconds per step, length of a step, waddle, bounce, lean. */
const GAIT = {
  1: { time: 0.23, step: 24, waddle: 7, bounce: 5, lean: 5, arms: 1 },
  2: { time: 0.29, step: 40, waddle: 3, bounce: 4, lean: 5, arms: 1 },
  3: { time: 0.32, step: 42, waddle: 2, bounce: 4, lean: 4, arms: 1 },
  4: { time: 0.38, step: 25, waddle: 1.5, bounce: 2.5, lean: 0, arms: 0.6 },
  5: { time: 0.36, step: 33, waddle: 1, bounce: 3, lean: 1, arms: 0.7 },
} as const

/**
 * A walk built from single steps. A foot that stands is not touched until it lifts, and the
 * length of the steps divides the way exactly, so feet cannot slide.
 */
export const walk: Clip = (s, { to = 0 }) => {
  const { phase, x, dir, now } = s.cue
  const gait = GAIT[phase]
  const way = Math.max(0, (to - x) * dir)
  const n = Math.max(1, Math.round(way / gait.step))
  const step = way / n
  const T = gait.time * (0.8 + 0.2 * Math.min(1, step / gait.step))
  const k = 1 / s.legs
  s.stay()

  // Look, wind up, hop round: only when it has to face the other way.
  let t: number
  const facing = now.yaw * dir - 360 * Math.round((now.yaw * dir - ART) / 360)
  if (Math.abs(facing - ART) > 60) {
    s.key(0, 0.12, { yaw: facing })
    s.key(0, 0.16, { face: { gx: 0.9 }, body: { sq: -0.09, y: 9, lean: -4 } }, 'out')
    s.key(0.16, 0.12, { body: { sq: 0.06, y: -2 } }, 'out')
    s.jump(0.16, 12)
    // The feet change places in the air.
    s.key(0.18, 0.18, {
      nf: { x: s.home('nf') - way * k, toe: -1 },
      ff: { x: s.home('ff') - way * k, toe: 1 },
    })
    s.key(0.14, 0.28, { yaw: 48 })
    t = 0.38
    s.key(t, 0.1, { body: { sq: -0.05, y: 5, lean: gait.lean } }, 'out')
  } else {
    // Anticipation: a small lean back before setting off.
    s.key(0, 0.14, { body: { lean: -6, y: 5, sq: -0.04 }, face: { gx: 0.7 } }, 'out')
    s.key(0.04, 0.3, { yaw: 48 })
    t = 0.12
  }
  s.key(t, 0.25, { face: { gx: 0.6, gy: 0, brow: 4 }, near: { bend: 1 }, far: { bend: 1 } })
  s.mouth(0, phase === 4 ? 'smile' : phase === 5 ? 'smirk' : 'grin')

  /** Where the body is when step `i` is over. */
  const at = (i: number) => (i <= 0 ? 0 : i > n ? way : (i - 0.5) * step)
  // In the middle of another walk the foot that is behind goes first.
  const { near, far } = sidesOf(dir)
  const spread = (now[`f${far}`].x - now[`f${near}`].x) * dir * k
  const feet =
    spread > s.home('ff') - s.home('nf') + 10 ? (['nf', 'ff'] as const) : (['ff', 'nf'] as const)
  for (let i = 1; i <= n + 1; i++) {
    const foot = feet[(i - 1) % 2] ?? 'ff'
    const other = feet[i % 2] ?? 'nf'
    const t0 = t + (i - 1) * T
    s.key(t0, T, { x: at(i) }, i === 1 ? 'in' : i === n + 1 ? 'out' : 'carry')
    const last = i === n + 1
    const place = last ? s.home(foot) : (at(i) + step / 2 + (foot === 'ff' ? 5 : -5)) * k
    const outwardToe = foot === 'ff' ? 1 : -1
    s.key(t0, T * 0.94, {
      [foot]: { x: place, toe: last ? outwardToe : 1, bend: last && foot === 'nf' ? 1 : -1 },
    })
    s.key(t0, T * 0.42, { [foot]: { y: last ? -8 : -13 } }, 'out')
    s.key(t0 + T * 0.42, T * 0.52, { [foot]: { y: 0 } }, 'in')
    s.key(t0, T * 0.8, { [foot]: { turn: last ? 0 : -17 } })
    if (!last) s.key(t0 + T * 0.96, 0.07, { [foot]: { turn: 0 } }, 'out')
    // The foot that is left behind rolls over its toes.
    if (i <= n && step > 14)
      s.key(t0 + T * 0.55, T * 0.45, { [other]: { turn: 26 * Math.min(1, step / 30) } }, 'in')
    // Up while passing, down on contact.
    const { bounce, waddle, lean } = gait
    s.key(t0, T * 0.5, {
      body: { y: -bounce * 0.5, sq: 0.025, lean: lean + (foot === 'ff' ? waddle : -waddle) },
    })
    s.key(t0 + T * 0.5, T * 0.5, { body: { y: bounce, sq: -0.02 } })
    if (!last) {
      const a = gait.arms
      const mix = (f: { x: number; y: number; turn: number }, b: typeof f) => ({
        x: b.x + ((f.x - b.x) * (1 + a)) / 2,
        y: b.y + ((f.y - b.y) * (1 + a)) / 2,
        turn: b.turn + ((f.turn - b.turn) * (1 + a)) / 2,
      })
      const forth = foot === 'ff'
      s.key(t0, T, {
        near: forth ? mix(FORWARD.near, BACK.near) : mix(BACK.near, FORWARD.near),
        far: forth ? mix(BACK.far, FORWARD.far) : mix(FORWARD.far, BACK.far),
      })
    }
  }
  // The other foot comes up beside the first, and the body settles.
  const end = t + (n + 1) * T
  const late = feet[(n + 1) % 2] ?? 'nf'
  s.key(end - T * 0.6, 0.4, { yaw: 35 })
  s.step(
    end,
    0.22,
    late,
    { x: s.home(late), toe: late === 'ff' ? 1 : -1, turn: 0, bend: late === 'nf' ? 1 : -1 },
    6,
  )
  s.key(end, 0.16, { body: { y: 6, sq: -0.05, lean: -1 } }, 'out')
  s.key(end + 0.16, 0.28, { body: { y: 0, sq: 0, lean: -3 } })
  s.key(end - T * 0.5, 0.5, {
    near: { x: -30, y: 36, turn: 188 },
    far: { x: 27, y: 40, turn: 174, bend: -1 },
    face: { gx: 0.35, brow: 2 },
  })
}

/** Wave: up, three swings, and a look at the student. */
export function waveAt(s: Score, t: number, swings = 3): number {
  s.hands(t, { far: 'wave' })
  s.key(t, 0.3, { far: { x: 46, y: -36, turn: 26, bend: 1 }, body: { lean: 2, sq: 0.03 } }, 'back')
  s.key(t, 0.25, { face: { gx: 0.1, gy: 0, brow: 6 } })
  let at = t + 0.3
  for (let i = 0; i < swings; i++) {
    s.key(at, 0.17, { far: { x: 39, y: -38, turn: -10 } })
    s.key(at + 0.17, 0.17, { far: { x: 50, y: -31, turn: 32 } })
    at += 0.34
  }
  return at
}

/** Hops in from the edge of the screen, lands with a squash, waves. */
export const enter: Clip = (s, { to = 0 }) => {
  const { x, dir } = s.cue
  const way = (to - x) * dir
  const hops = Math.max(2, Math.min(4, Math.round(way / 95)))
  s.stay()
  s.mouth(0, 'grin')
  let t = 0
  for (let i = 1; i <= hops; i++) {
    const last = i === hops
    const height = last ? 62 : 34
    s.key(t, 0.11, { body: { sq: -0.13, y: 14, lean: -4 } }, 'out')
    s.key(t, 0.11, { near: { x: -46, y: 14, turn: 240 }, far: { x: 30, y: 34, turn: 160 } }, 'out')
    const up = t + 0.11
    const down = s.jump(up, height)
    const span = down - up
    s.key(up, 0.12, { body: { sq: 0.12, y: -3, lean: 7 } }, 'out')
    s.key(up + 0.12, span - 0.16, { body: { sq: 0.02, lean: 1 } })
    s.key(up, span, { x: (way * i) / hops }, 'carry')
    for (const foot of ['nf', 'ff'] as const) {
      const place = last ? s.home(foot) : (way * i) / hops / s.legs + (foot === 'nf' ? -14 : 14)
      s.key(up, span, { [foot]: { x: place } }, 'carry')
      s.key(up, span * 0.45, { [foot]: { y: foot === 'nf' ? -7 : -13, turn: 24 } }, 'out')
      s.key(up + span * 0.45, span * 0.5, { [foot]: { y: 0, turn: 0 } }, 'io')
    }
    s.key(up, span * 0.6, {
      near: { x: -44, y: -34, turn: 320, bend: -1 },
      far: { x: 44, y: -34, turn: 40, bend: 1 },
    })
    s.key(up + span * 0.6, span * 0.5, {
      near: { x: -40, y: 20, turn: 220 },
      far: { x: 40, y: 20, turn: 140 },
    })
    s.fx(down, (fx, me) => fx.dust(me.x, -2, last ? 6 : 3, last ? 1 : 0.6))
    t = down
  }
  s.land(t, 1.15)
  s.key(t + 0.2, 0.3, {
    near: { x: -30, y: 36, turn: 188, bend: 1 },
    body: { lean: -3 },
  })
  const end = waveAt(s, t + 0.34)
  s.hold(end + 0.25)
}

/**
 * One leap to a place that cannot be walked to: over something, or onto something higher or lower.
 * Whoever owns the ground moves it while Nota is in the air (`air`).
 */
export const hop: Clip = (s, { to = 0, air }) => {
  const { x, dir } = s.cue
  const way = Math.max(0, (to - x) * dir)
  const height = Math.min(150, 70 + way * 0.12)
  s.stay()
  s.mouth(0, 'determined')
  s.key(0, 0.22, { body: { sq: -0.15, y: 15, lean: 5 }, face: { gx: 0.7, gy: -0.3 } }, 'out')
  s.key(0, 0.22, { near: { x: -48, y: 18, turn: 236, bend: 1 }, far: { x: 30, y: 34, turn: 160 } })
  const up = 0.24
  const down = s.jump(up, height)
  const span = down - up
  s.at(up, () => air?.(span))
  s.key(up, 0.14, { body: { sq: 0.13, y: -3, lean: 8 } }, 'out')
  s.key(up + 0.14, span - 0.18, { body: { sq: 0.02, lean: 0 } })
  s.key(up, span, { x: way }, 'carry')
  s.mouth(up, 'grin')
  for (const foot of ['nf', 'ff'] as const) {
    s.key(up, span, { [foot]: { x: s.home(foot) } }, 'carry')
    s.key(up, span * 0.4, { [foot]: { y: foot === 'nf' ? -8 : -14, turn: 26 } }, 'out')
    s.key(up + span * 0.5, span * 0.45, { [foot]: { y: 0, turn: 0 } })
  }
  s.key(up, span * 0.6, {
    near: { x: -44, y: -36, turn: 322, bend: -1 },
    far: { x: 44, y: -36, turn: 38, bend: 1 },
    face: { gx: 0.4, gy: 0.4 },
  })
  s.key(up + span * 0.6, span * 0.5, {
    near: { x: -42, y: 18, turn: 224 },
    far: { x: 42, y: 18, turn: 136 },
  })
  s.land(down, 1.1)
  s.key(down + 0.2, 0.3, {
    near: { x: -30, y: 36, turn: 188, bend: 1 },
    far: { x: 27, y: 40, turn: 174, bend: -1 },
    face: { gx: 0.35, gy: 0 },
  })
  s.hold(down + 0.5)
}

/** Let go: falls, squashes, shakes the dust off. */
export const drop: Clip = (s, { vx = 0 }) => {
  const { now, dir } = s.cue
  const height = -now.lift / s.jumpy
  const fall = Math.max(0.12, fallTime(-now.lift))
  s.stay()
  s.mouth(0, height > 40 ? 'o' : 'smile')
  s.hands(0, { near: 'open', far: 'open' })
  s.key(0, fall, { lift: 0 }, 'in')
  // Whatever speed the hand gave it carries on in the air.
  const drift = Math.max(-90, Math.min(90, vx * fall * 0.6)) * dir
  s.key(0, fall, { x: drift }, 'out')
  for (const foot of ['nf', 'ff'] as const) {
    s.key(0, fall, { [foot]: { x: drift / s.legs + s.home(foot), turn: 0 } }, 'out')
    s.key(
      0,
      fall,
      { [foot]: { y: 0, toe: foot === 'nf' ? -1 : 1, bend: foot === 'nf' ? 1 : -1 } },
      'in',
    )
  }
  s.key(0, fall * 0.8, {
    body: { sq: 0.09, y: 0, lean: 0, x: 0, skew: 0 },
    near: { x: -44, y: -44, turn: 330, bend: -1 },
    far: { x: 44, y: -44, turn: 30, bend: 1 },
    face: { brow: 10, lid: 0, gy: 0.6, gx: 0.1 },
  })
  const t = fall
  const force = Math.min(1.5, 0.6 + height / 160)
  s.land(t, force)
  s.key(t, 0.12, { near: { x: -50, y: 24, turn: 240 }, far: { x: 50, y: 24, turn: 120 } }, 'out')
  s.key(t, 0.1, { face: { shut: height > 40 ? 0.8 : 0, brow: 3 } }, 'out')
  s.key(t + 0.3, 0.2, { face: { shut: 0, brow: 4, gy: 0.4 } })
  if (height < 40) return void s.hold(t + 0.5)
  // Dusts itself off, left and right, and nods: all fine.
  s.mouth(t + 0.35, 'tongueOut')
  const d = t + 0.5
  s.key(d - 0.1, 0.24, {
    near: { x: -20, y: 14, turn: 160, bend: 1 },
    far: { x: 28, y: 36, turn: 170, bend: -1 },
  })
  s.key(d - 0.1, 0.24, { face: { gx: -0.7, gy: 0.5 } })
  for (let i = 0; i < 3; i++) {
    s.key(d + 0.14 + i * 0.2, 0.1, { near: { x: -26, y: 34 }, body: { lean: -5 } }, 'out')
    s.key(d + 0.24 + i * 0.2, 0.1, { near: { x: -18, y: 14 }, body: { lean: -2 } })
    s.fx(d + 0.2 + i * 0.2, (fx, me) => {
      const h = me.hand('near')
      fx.spawn({
        kind: 'puff',
        color: '#d5dcc3',
        x: h.x - 8 * me.dir,
        y: h.y + 8,
        vx: -46 * me.dir,
        vy: 14,
        drag: 3,
        turn: 0,
        size: 0.45,
        life: 0.45,
      })
    })
  }
  s.mouth(d + 0.8, 'smile')
  s.key(d + 0.78, 0.3, {
    near: { x: -30, y: 36, turn: 188 },
    far: { x: 27, y: 40, turn: 174 },
    face: { gx: 0.35, gy: 0, brow: 3 },
  })
  s.key(d + 0.8, 0.16, { body: { y: 5, lean: -2 } }, 'out')
  s.key(d + 0.96, 0.22, { body: { y: 0, lean: -3 } })
}

/** In the air on somebody's finger: legs kick, arms paddle. The swinging itself is physics. */
export const dangle: Clip = (s) => {
  const kick = 0.21
  s.stay()
  for (let i = 0; i < 6; i++) {
    const [n, f] = i % 2 ? [-1, 1] : [1, -1]
    const t = i * kick
    s.key(t, kick, {
      nf: { x: -15 + n * 9, y: 9 - n * 6, turn: 16 + n * 18 },
      ff: { x: 15 + f * 9, y: 9 - f * 6, turn: 16 + f * 18 },
      near: { x: -46, y: -10 + n * 14, turn: 290 + n * 14 },
      far: { x: 46, y: -10 + f * 14, turn: 70 - f * 14 },
      body: { sq: 0.05 + 0.02 * n },
    })
  }
  s.mouth(kick * 6 - 0.02, s.rng() < 0.5 ? 'o' : 'worried')
}
