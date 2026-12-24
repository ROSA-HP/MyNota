import type { Pose } from '../rig/pose'
import { clamp, lerp, Spring } from '../rig/springs'
import type { Posture } from './postures'

export interface Look {
  /** Direction from the face, −1 … 1. */
  x: number
  y: number
  /** 0 nothing to see … 1 look there. */
  weight: number
}

/**
 * The life under every pose: breathing, blinks, weight on one foot or the other, small glances,
 * and eyes that find the pointer before head and body follow. It is added to a copy of the pose
 * and never repeats, because every pause has a random length.
 */
export class Idle {
  private time = 0
  private blink = -1
  private again = false
  private nextBlink = 1.5
  private shift = new Spring(0, 0.45, 1)
  private side = 0
  private nextShift = 3
  private gx = new Spring(0, 3.2, 0.85)
  private gy = new Spring(0, 3.2, 0.85)
  private glance = { x: 0, y: 0, on: 0 }
  private nextGlance = 2.4
  private turn = new Spring(0, 0.8, 0.8)
  private seen = new Spring(0, 2.5, 1)
  private calm = new Spring(1, 1.6, 1)

  constructor(private rng: () => number) {}
  private between = (a: number, b: number) => a + (b - a) * this.rng()

  /** `calm` 1 is standing around, 0 a big move that needs nothing on top. */
  apply(p: Pose, dt: number, calm: number, posture: Posture, asleep: boolean, look: Look) {
    this.time += dt
    const c = clamp(this.calm.step(calm, dt), 0, 1)
    const breath = Math.sin(this.time * (asleep ? 1.5 : 2.1))
    p.body.sq += breath * (asleep ? 0.022 : 0.012) * c
    p.a.y -= breath * 1.6 * c
    p.b.y -= breath * 1.6 * c

    // Weight on one foot, then on the other. The feet stay where they are.
    this.nextShift -= dt
    if (this.nextShift < 0) {
      this.side = this.side ? 0 : this.rng() < 0.5 ? -1 : 1
      this.nextShift = this.side ? this.between(2.5, 6) : this.between(3, 7)
    }
    const s = this.shift.step(posture === 'stand' ? this.side : 0, dt) * c
    p.body.x += s * 6
    p.body.lean += s * 2.2
    p.body.y += Math.abs(s) * 1.5

    this.nextGlance -= dt
    if (this.nextGlance < 0) {
      this.glance = this.glance.on
        ? { x: 0, y: 0, on: 0 }
        : { x: this.between(-0.9, 0.9), y: this.between(-0.5, 0.4), on: 1 }
      this.nextGlance = this.glance.on ? this.between(0.7, 1.7) : this.between(2.5, 6)
    }
    const seen = this.seen.step(look.weight, dt)
    const own = p.face.gx + (this.glance.on ? this.glance.x - p.face.gx * 0.6 : 0)
    const gx = this.gx.step(lerp(own, look.x, seen) - p.face.gx, dt)
    const gy = this.gy.step(lerp(p.face.gy + this.glance.y, look.y, seen) - p.face.gy, dt)
    p.face.gx += gx * c
    p.face.gy += gy * c
    // Head and body come after the eyes, slower and not as far.
    const turn = this.turn.step(look.x * look.weight, dt) * c
    p.yaw += turn * 13
    p.body.lean += turn * 1.8

    if (asleep || p.face.shut > 0.25) {
      this.blink = -1
      return
    }
    this.nextBlink -= dt
    if (this.nextBlink < 0) {
      this.blink = 0
      this.nextBlink = this.between(2, 6)
      this.again = this.rng() < 0.2
    }
    if (this.blink < 0) return
    this.blink += dt
    const closing = 0.06
    const whole = 0.17
    const v =
      this.blink < closing ? this.blink / closing : 1 - (this.blink - closing) / (whole - closing)
    p.face.lid = Math.max(p.face.lid, clamp(v, 0, 1))
    if (this.blink >= whole) {
      this.blink = -1
      if (this.again) this.nextBlink = 0.07
      this.again = false
    }
  }
}
