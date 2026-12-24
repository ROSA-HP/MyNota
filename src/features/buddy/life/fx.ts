import { C } from '../art/palette'

/** Small things that fly about: confetti, dust, bubbles … A fixed number, so nothing piles up. */
export const FX_SLOTS = 60

const STAR =
  'M0-12C1.8-5 4-2.6 11-2.2C5.4 1 4 3.4 5.6 10C1 6-1.6 6-6.4 9.8C-4.4 3.4-6 .6-11.4-3C-4.4-2.8-1.8-5.4 0-12Z'
/** `d` with fill, outline and how it is born and dies. */
const LOOK = {
  strip: { d: 'M-3-7C0-8 2-7 3-6C1-2 1 2 4 6C2 8-1 8-3 7C-5 3-5-3-3-7Z', width: 1.6 },
  square: { d: 'M-5-4C-2-5 2-5 5-4C6-1 5 2 4 5C1 5.6-2 5.4-5 4C-5.6 1-5.6-1-5-4Z', width: 1.6 },
  star: { d: STAR, width: 2.2 },
  spark: { d: 'M0-11C1-3 3-1 11 0C3 1 1 3 0 11C-1 3-3 1-11 0C-3-1-1-3 0-11Z', width: 1.4 },
  puff: { d: 'M-9 4C-13 1-10-6-4-5C-2-10 6-9 6-4C12-4 13 4 8 5C4 8-6 8-9 4Z', width: 2.2 },
  bubble: { d: 'M0-12A12 12 0 1 1-.1-12ZM-7-2C-7-5-5-7-2-8', width: 1.8 },
  z: { d: 'M-7-8L7-8L-7 8L7 8', width: 5 },
  sheet: {
    d: 'M-13-17C-4-19 5-18 13-16C12-5 12 6 14 17C5 16-5 17-13 18C-14 6-14-6-13-17Z',
    width: 2.4,
  },
  drop: { d: 'M0-9C4-3 6 0 5 4C3 9-3 9-5 4C-6 0-4-3 0-9Z', width: 1.8 },
  note: { d: 'M-3 7C-8 5-9 11-4 11C-1 11 0 9 0 6L0-9C4-8 8-6 8-1', width: 3.4 },
} as const
export type FxKind = keyof typeof LOOK

export interface Particle {
  kind: FxKind
  color: string
  x: number
  y: number
  vx: number
  vy: number
  /** Pull down, in units per second². */
  g: number
  drag: number
  /** Sideways drifting: width and swings per second. */
  sway: number
  rate: number
  turn: number
  spin: number
  size: number
  age: number
  life: number
  /** Circles round this point instead of flying: radius, height of the circle, turns per second. */
  orbit?: { r: number; flat: number; at: number; speed: number }
  /** Drawn behind Nota. */
  behind: boolean
}

export const fxLook = (kind: FxKind, color: string) => {
  const { d, width } = LOOK[kind]
  const open = kind === 'z' || kind === 'note'
  return {
    d,
    fill: open ? 'none' : kind === 'bubble' ? 'none' : color,
    stroke: open ? color : C.ink,
    width,
  }
}

export class Fx {
  readonly slots: Array<Particle | null> = Array.from({ length: FX_SLOTS }, () => null)
  private next = 0
  constructor(private rng: () => number) {}

  spawn(p: Partial<Particle> & Pick<Particle, 'kind' | 'x' | 'y'>) {
    // A free slot if there is one, else the oldest goes.
    let i = this.slots.indexOf(null)
    if (i < 0) i = this.next = (this.next + 1) % FX_SLOTS
    this.slots[i] = {
      color: C.gold,
      vx: 0,
      vy: 0,
      g: 0,
      drag: 0,
      sway: 0,
      rate: 1,
      turn: this.rng() * 360,
      spin: 0,
      size: 1,
      age: 0,
      life: 1,
      behind: false,
      ...p,
    }
  }

  private between = (a: number, b: number) => a + (b - a) * this.rng()

  confetti(x: number, y: number, count: number, force = 1) {
    const colors = [C.gold, C.coral, C.cream, C.cover, C.deep]
    for (let i = 0; i < count; i++) {
      const a = this.between(-Math.PI * 0.92, -Math.PI * 0.08)
      const v = this.between(190, 430) * force
      this.spawn({
        kind: i % 3 ? 'square' : 'strip',
        color: colors[i % colors.length] ?? C.gold,
        x: x + this.between(-14, 14),
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        g: 420,
        drag: 1.5,
        sway: this.between(6, 16),
        rate: this.between(0.8, 1.6),
        spin: this.between(-420, 420),
        size: this.between(0.8, 1.3),
        life: this.between(1.3, 2.1),
      })
    }
  }

  /** Little clouds to both sides where something hits the ground. */
  dust(x: number, y = -2, count = 4, force = 1) {
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1
      this.spawn({
        kind: 'puff',
        color: C.mist,
        x: x + side * this.between(26, 44),
        y: y - this.between(0, 5),
        vx: side * this.between(40, 90) * force,
        vy: -this.between(8, 30) * force,
        drag: 3,
        turn: this.between(-20, 20),
        size: this.between(0.55, 0.95) * Math.min(1.2, force),
        life: this.between(0.4, 0.65),
      })
    }
  }

  /** A ring of stars. */
  burst(x: number, y: number, count: number, speed: number, kind: FxKind = 'star', color?: string) {
    const colors = [C.gold, C.cream, C.coral]
    const from = this.rng() * Math.PI
    for (let i = 0; i < count; i++) {
      const a = from + (i / count) * Math.PI * 2
      this.spawn({
        kind,
        color: color ?? colors[i % 3] ?? C.gold,
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        g: 90,
        drag: 2.6,
        spin: this.between(-200, 200),
        size: this.between(0.7, 1.1),
        life: this.between(0.7, 1),
      })
    }
  }

  step(dt: number) {
    this.slots.forEach((p, i) => {
      if (!p) return
      p.age += dt
      if (p.age >= p.life) {
        this.slots[i] = null
        return
      }
      const keep = Math.exp(-p.drag * dt)
      p.vx *= keep
      p.vy = p.vy * keep + p.g * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.turn += p.spin * dt
      if (p.orbit) p.orbit.at += p.orbit.speed * dt
    })
  }

  clear() {
    this.slots.fill(null)
  }
}

/** Where a particle is drawn. It grows in, and shrinks away at the end instead of fading. */
export function placeParticle(p: Particle) {
  const born = Math.min(1, p.age / Math.min(0.12, p.life * 0.3))
  const left = Math.min(1, (p.life - p.age) / Math.min(0.35, p.life * 0.4))
  const pop = p.kind === 'bubble' ? (left < 1 ? 1 + (1 - left) * 0.25 : 1) : left
  let x = p.x + Math.sin(p.age * p.rate * Math.PI * 2) * p.sway * Math.min(1, p.age * 2)
  let y = p.y
  let behind = p.behind
  if (p.orbit) {
    const a = p.orbit.at * Math.PI * 2
    x += Math.cos(a) * p.orbit.r
    y += Math.sin(a) * p.orbit.r * p.orbit.flat
    behind = Math.sin(a) < 0
  }
  return { x, y, turn: p.turn, size: p.size * born * pop, behind }
}
