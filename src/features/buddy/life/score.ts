import { gsap } from 'gsap'
import type { MouthShape } from '../art/Face'
import type { HandPose } from '../art/Hand'
import { ART, BUILD, type Phase } from '../art/phases'
import {
  copyPose,
  hipHeight,
  ITEMS,
  legScale,
  sidesOf,
  type ItemName,
  type Limb,
  type Pose,
  type Side,
} from '../rig/pose'
import type { Fx } from './fx'
import { FLOOR } from './postures'

/** Slow in, slow out, and friends. Nothing in here is linear. */
const EASES = {
  io: 'sine.inOut',
  strong: 'power2.inOut',
  /** Falling and rising: a parabola. */
  in: 'power1.in',
  out: 'power1.out',
  /** Sets off softly, shoots a little past its end and comes back. */
  back: (p: number) => {
    const q = Math.min(1, p / 0.45)
    return (1 + 2.6 * (p - 1) ** 3 + 1.6 * (p - 1) ** 2) * q * q * (3 - 2 * q)
  },
  spring: 'elastic.out(1,0.55)',
  /** Steady in the middle, for things that go on at the next key. */
  carry: (p: number) => p - 0.04 * Math.sin(2 * Math.PI * p),
} as const
export type Ease = keyof typeof EASES

interface Arm {
  x?: number
  y?: number
  turn?: number
  bend?: number
  over?: number
}
interface Foot {
  x?: number
  y?: number
  turn?: number
  toe?: number
  bend?: number
}
interface Item {
  x?: number
  y?: number
  turn?: number
  size?: number
}
/** Written for a Nota of phase 3 that faces right; the score mirrors and scales it. */
export interface Keys {
  x?: number
  lift?: number
  yaw?: number
  body?: Partial<Pose['body']>
  near?: Arm
  far?: Arm
  nf?: Foot
  ff?: Foot
  face?: Partial<Pose['face']>
  items?: Partial<Record<ItemName, Item>>
  fan?: number
  riffle?: number
  chair?: number
  chairX?: number
  watch?: number
  rope?: number
  swing?: number
  glow?: number
  flash?: number
  loose?: number
}

/** Where Nota is while a score plays, for confetti and dust. */
export interface Me {
  x: number
  lift: number
  dir: Side
  h: number
  w: number
  hand: (which: 'near' | 'far') => { x: number; y: number }
}
export interface Cue {
  phase: Phase
  dir: Side
  /** Where it takes place. */
  x: number
  /** The pose everything returns to that a score does not mention. */
  rest: Pose
  /** The pose Nota is in right now. */
  now: Pose
  rng: () => number
  fx: (draw: (fx: Fx, me: Me) => void) => void
}

type Path = string
interface Key {
  t: number
  d: number
  v: number
  ease: Ease
}

export const read = (pose: Pose, path: Path): number =>
  path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], pose) as number
export const holder = (pose: Pose, path: Path): [Record<string, number>, string] => {
  const keys = path.split('.')
  const last = keys.pop() ?? ''
  const o = keys.reduce<unknown>((v, k) => (v as Record<string, unknown>)[k], pose)
  return [o as Record<string, number>, last]
}

const channels = (): Path[] => {
  const of = (at: string, ...names: string[]) => names.map((n) => `${at}.${n}`)
  return [
    'x',
    'lift',
    'yaw',
    ...of('body', 'x', 'y', 'lean', 'skew', 'sq'),
    ...['a', 'b'].flatMap((k) => of(k, 'x', 'y', 'turn', 'bend', 'over')),
    ...['fa', 'fb'].flatMap((k) => of(k, 'x', 'y', 'turn', 'toe', 'bend')),
    ...of('face', 'lid', 'lower', 'brow', 'tilt', 'gx', 'gy', 'shut'),
    ...ITEMS.flatMap((k) => of(`items.${k}`, 'x', 'y', 'turn', 'size')),
    ...['fan', 'riffle', 'chair', 'chairX', 'watch', 'rope', 'swing', 'glow', 'flash', 'loose'],
  ]
}
export const CHANNELS = channels()
/** Hidden things may be moved at once, nobody sees them. */
const HIDDEN: Record<string, (p: Pose) => boolean> = {
  riffle: (p) => p.fan < 0.02,
  swing: (p) => p.rope < 0.02,
  chairX: (p) => p.chair < 0.02,
}

/** Turns of a glove run past the outer side of the body, never through its face. */
export function outward(limb: Limb, turn: number) {
  const low = limb === 'a' ? 100 : -100
  return ((((turn - low) % 360) + 360) % 360) + low
}
/** The same view of the book, given within half a turn of `to`. */
const nearestYaw = (yaw: number, to: number) => yaw - 360 * Math.round((yaw - to) / 360)

const GRAVITY = 1900
/** Seconds of falling from a height. */
export const fallTime = (h: number) => Math.sqrt((2 * Math.max(0, h)) / GRAVITY)

/**
 * A choreography: keys on a time line, compiled to one GSAP timeline. It always sets out from the
 * pose Nota is in, so a new one can take over in the middle of any other.
 */
export class Score {
  readonly legs: number
  readonly jumpy: number
  /** Full turns made so far: `yaw` keys count on from there. */
  around = 0
  private keys = new Map<Path, Key[]>()
  private calls: Array<{ t: number; run: (p: Pose) => void }> = []
  private limb: { near: Limb; far: Limb }
  private end = 0
  /** Shift of everything, while Nota first has to land. */
  private offset = 0

  constructor(readonly cue: Cue) {
    this.legs = legScale(cue.phase)
    this.jumpy = 0.65 + 0.35 * this.legs
    this.limb = sidesOf(cue.dir)
  }

  get rng() {
    return this.cue.rng
  }
  /** How far the book sinks until it sits on its chair, in keys of `body.y`. */
  get seat() {
    return (hipHeight(this.cue.phase) * 0.36) / this.legs
  }
  /** The same for sitting on the floor. */
  get floor() {
    return (hipHeight(this.cue.phase) - FLOOR) / this.legs
  }
  /** Rest place of a foot, as a key. */
  home(foot: 'nf' | 'ff') {
    const limb = this.limb[foot === 'nf' ? 'near' : 'far']
    const { rest, x, dir } = this.cue
    return ((rest[`f${limb}`].x - x) * dir) / this.legs
  }

  private put(path: Path, t: number, d: number, v: number, ease: Ease) {
    const list = this.keys.get(path) ?? []
    list.push({ t, d, v, ease })
    this.keys.set(path, list)
    this.end = Math.max(this.end, t + Math.max(0, d))
  }

  /** Moves to these values from `t` on, for `d` seconds. */
  key(t: number, d: number, k: Keys, ease: Ease = 'io'): this {
    const { dir, x } = this.cue
    const put = (path: Path, v: number | undefined, scale = 1, add = 0) => {
      if (v !== undefined) this.put(path, t, d, v * scale + add, ease)
    }
    put('x', k.x, dir, x)
    put('lift', k.lift, this.jumpy)
    put('yaw', k.yaw === undefined ? undefined : k.yaw + 360 * this.around, dir)
    put('body.x', k.body?.x, dir)
    put('body.y', k.body?.y, this.legs)
    put('body.lean', k.body?.lean, dir)
    put('body.skew', k.body?.skew, dir)
    put('body.sq', k.body?.sq)
    for (const side of ['near', 'far'] as const) {
      const a = this.limb[side]
      const arm = k[side]
      put(`${a}.x`, arm?.x, dir)
      put(`${a}.y`, arm?.y)
      if (arm?.turn !== undefined) this.put(`${a}.turn`, t, d, outward(a, arm.turn * dir), ease)
      put(`${a}.bend`, arm?.bend, dir)
      put(`${a}.over`, arm?.over)
      const foot = side === 'near' ? k.nf : k.ff
      put(`f${a}.x`, foot?.x, dir * this.legs, x)
      put(`f${a}.y`, foot?.y, this.legs)
      put(`f${a}.turn`, foot?.turn)
      put(`f${a}.toe`, foot?.toe, dir)
      put(`f${a}.bend`, foot?.bend, dir)
    }
    const { gx, ...face } = k.face ?? {}
    put('face.gx', gx, dir)
    for (const [name, v] of Object.entries(face)) put(`face.${name}`, v)
    for (const [name, item] of Object.entries(k.items ?? {})) {
      put(`items.${name}.x`, item.x, dir)
      put(`items.${name}.y`, item.y)
      put(`items.${name}.turn`, item.turn, dir)
      put(`items.${name}.size`, item.size)
    }
    put('fan', k.fan)
    put('riffle', k.riffle)
    put('chair', k.chair)
    put('chairX', k.chairX, dir)
    put('watch', k.watch)
    put('rope', k.rope)
    put('swing', k.swing)
    put('glow', k.glow)
    put('flash', k.flash)
    put('loose', k.loose)
    return this
  }

  at(t: number, run: (p: Pose) => void): this {
    this.calls.push({ t, run })
    return this
  }
  mouth(t: number, mouth: MouthShape): this {
    return this.at(t, (p) => (p.mouth = mouth))
  }
  hands(t: number, h: { near?: HandPose; far?: HandPose }): this {
    return this.at(t, (p) => {
      if (h.near) p[`h${this.limb.near}`] = h.near
      if (h.far) p[`h${this.limb.far}`] = h.far
    })
  }
  /** Puts a thing into a hand (or lets go of it) while it is still hidden. */
  grip(t: number, item: ItemName, hand: 'near' | 'far' | null, at: Item = {}): this {
    return this.at(t, (p) => {
      Object.assign(p.items[item], {
        x: (at.x ?? 0) * this.cue.dir,
        y: at.y ?? 0,
        turn: (at.turn ?? 0) * this.cue.dir,
        grip: hand && this.limb[hand],
      })
    })
  }
  fx(t: number, draw: (fx: Fx, me: Me) => void): this {
    return this.at(t, () => this.cue.fx(draw))
  }
  /** Eyes closed as happy or sleepy arcs from `t` to `until`. */
  shut(t: number, until: number, as: 'happy' | 'sleep'): this {
    this.at(t, (p) => (p.shutAs = as))
    this.key(t, 0.09, { face: { shut: 1 } }, 'in')
    if (until < Infinity) this.key(until, 0.12, { face: { shut: 0 } }, 'out')
    return this
  }
  /** Moves a foot along the ground the only way feet can: through the air. */
  step(t: number, d: number, foot: 'nf' | 'ff', to: Foot, height = 9): this {
    const { y = 0, ...rest } = to
    this.key(t, d * 0.92, { [foot]: rest })
    this.key(t, d * 0.45, { [foot]: { y: Math.min(y, 0) - height } }, 'out')
    return this.key(t + d * 0.45, d * 0.55, { [foot]: { y } }, 'in')
  }
  /** Up and down again under gravity. Returns the moment of landing. */
  jump(t: number, height: number): number {
    const up = fallTime(height * this.jumpy)
    this.key(t, up, { lift: -height }, 'out')
    this.key(t + up, up, { lift: 0 }, 'in')
    return t + up * 2
  }
  /** Squash on landing, then a small stretch, then rest. Bends the knees as well. */
  land(t: number, force = 1, y = 0): this {
    this.key(t, 0.07, { body: { sq: -0.17 * force, y: y + 13 * force } }, 'out')
    this.key(t + 0.07, 0.15, { body: { sq: 0.06 * force, y: y - 1 } }, 'io')
    this.key(t + 0.22, 0.2, { body: { sq: 0, y } }, 'io')
    return this.fx(t, (fx, me) => fx.dust(me.x, -2, force > 0.7 ? 6 : 4, 0.6 + force * 0.4))
  }
  /** Nota and its feet stay where they are until a key moves them, instead of going to rest. */
  stay(): this {
    const { now } = this.cue
    // Less than no time: this one also counts while Nota first has to land.
    const hold = (path: Path) => this.put(path, 0, -1, read(now, path), 'io')
    hold('x')
    for (const k of ['a', 'b']) for (const v of ['x', 'toe', 'bend']) hold(`f${k}.${v}`)
    // Flat on the ground, in case it was rolling.
    for (const k of ['a', 'b']) this.put(`f${k}.turn`, 0, 0.12, 0, 'out')
    return this
  }
  hold(until: number): this {
    this.end = Math.max(this.end, until)
    return this
  }

  compile(pose: Pose, done: () => void): gsap.core.Timeline {
    const { rest } = this.cue
    this.prepare(pose)
    const tl = gsap.timeline({ paused: true, defaults: { lazy: false } })
    const groups = new Map<string, { o: object; at: number; vars: gsap.TweenVars }>()
    for (const path of CHANNELS) {
      const keys = (this.keys.get(path) ?? [])
        .map((k) => ({ ...k, t: Math.max(0, k.t + (k.d < 0 ? 0 : this.offset)) }))
        .sort((a, b) => a.t - b.t)
      const now = read(pose, path)
      const target = read(rest, path)
      const first = keys[0]
      // A thing keeps its place in the hand; only its size decides whether it is there.
      const kept = /^items\.\w+\.(x|y|turn)$/.test(path)
      if (!kept && (!first || first.t > 0.12) && Math.abs(now - target) > 1e-4) {
        const airborne = this.offset > 0 && /^f[ab]\./.test(path)
        const span = airborne
          ? Math.min(0.36, this.offset)
          : path.endsWith('.size') || path === 'chair' || path === 'watch'
            ? 0.22
            : 0.36
        const d = Math.min(first?.t ?? span, span)
        keys.unshift({ t: 0, d, v: target, ease: 'io' })
      }
      const [o, name] = holder(pose, path)
      keys.forEach((k, i) => {
        const next = keys[i + 1]
        // A key that is overtaken by the next one arrives earlier instead of fighting it.
        if (next && next.t - k.t < Math.max(0.004, Math.min(0.05, k.d * 0.35))) return
        const d = Math.max(0.001, next ? Math.min(k.d, next.t - k.t) : k.d)
        const id = `${path.slice(0, -name.length)}|${k.t}|${d}|${k.ease}`
        let g = groups.get(id)
        if (!g)
          groups.set(
            id,
            (g = { o, at: k.t, vars: { duration: d, ease: EASES[k.ease], overwrite: false } }),
          )
        g.vars[name] = k.v
      })
    }
    // In order of time: a tween reads where it starts from when its moment comes.
    for (const g of [...groups.values()].sort((a, b) => a.at - b.at)) tl.to(g.o, g.vars, g.at)
    const said = (t: number, run: (p: Pose) => void) => tl.call(() => run(pose), [], t)
    for (const c of [...this.calls].sort((a, b) => a.t - b.t)) said(c.t + this.offset, c.run)
    tl.call(done, [], Math.max(this.end + this.offset, 0.02))
    return tl
  }

  /** Whatever Nota was doing: come down, face the right way, put the feet back. */
  private prepare(pose: Pose) {
    const { rest, x, dir } = this.cue
    const has = (path: Path, before: number) =>
      (this.keys.get(path) ?? []).some((k) => k.t <= before)
    for (const [path, hidden] of Object.entries(HIDDEN))
      if (hidden(pose)) pose[path as 'riffle'] = rest[path as 'riffle']
    for (const name of ITEMS)
      if (pose.items[name].size < 0.02) Object.assign(pose.items[name], { grip: null })
    for (const k of ['a', 'b'] as const) pose[k].turn = outward(k, pose[k].turn)
    pose.yaw = nearestYaw(pose.yaw, rest.yaw)
    // What was in the hands and on the face goes back, unless the score says otherwise.
    const early = this.calls.filter((c) => c.t <= 0.02)
    const before = copyPose(rest)
    early.forEach((c) => c.run(before))
    this.calls = this.calls.filter((c) => c.t > 0.02 || !early.includes(c))
    Object.assign(pose, {
      mouth: before.mouth,
      shutAs: pose.face.shut > 0.5 ? pose.shutAs : before.shutAs,
    })
    Object.assign(pose, { ha: before.ha, hb: before.hb })
    for (const name of ITEMS)
      if (before.items[name].grip !== rest.items[name].grip)
        Object.assign(pose.items[name], before.items[name], { size: pose.items[name].size })

    const height = -pose.lift
    if (height > 1.5 && !has('lift', 0.05)) {
      this.offset = Math.max(0.1, fallTime(height))
      this.put('lift', -this.offset, this.offset, 0, 'in')
      if (height > 14) {
        const y = read(rest, 'body.y')
        this.put('body.sq', 0, 0.07, -0.12, 'out')
        this.put('body.sq', 0.07, 0.2, 0, 'io')
        this.put('body.y', 0, 0.07, y + 9 * this.legs, 'out')
        this.put('body.y', 0.07, 0.2, y, 'io')
      }
    } else if (Math.abs(pose.yaw - rest.yaw) > 80 && !has('yaw', 0.2)) {
      // Half a turn on the ground: with a little hop, so that the feet need not slide.
      this.offset = 0.34
      this.put('lift', -0.34, 0.15, -13, 'out')
      this.put('lift', -0.19, 0.17, 0, 'in')
      this.put('yaw', -0.34, 0.34, rest.yaw, 'io')
    }
    for (const [k, foot] of [
      [this.limb.near, 'nf'],
      [this.limb.far, 'ff'],
    ] as const) {
      const f = pose[`f${k}`]
      const to = rest[`f${k}`]
      const gap = Math.abs(f.x - to.x)
      if (gap < 1.2 || has(`f${k}.x`, 0.12)) continue
      if (this.offset || f.y < -3) continue
      const t = foot === 'nf' ? 0 : 0.14
      const first = Math.min(...(this.keys.get(`f${k}.x`) ?? []).map((key) => key.t), 9)
      if (first < t + 0.24) continue
      const place = { x: ((to.x - x) * dir) / this.legs, y: to.y / this.legs }
      this.step(
        t,
        0.24,
        foot,
        { ...place, toe: to.toe * dir, bend: to.bend * dir, turn: to.turn },
        7,
      )
    }
  }
}

export const facing = (dir: Side) => ART * dir
export const heightOf = (phase: Phase) => BUILD[phase].h + hipHeight(phase)
