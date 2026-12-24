import { ART, BUILD, frame, type Phase } from '../art/phases'
import { hipHeight, legScale, restPose, sidesOf, type Pose, type Side } from '../rig/pose'
import { joints, legLength } from '../rig/skeleton'

/**
 * Feet of a sitting Nota, as keys: in front of its hips, as far as the legs of this age reach.
 * On the floor the toes point up, which draws the ankle back.
 */
export function seatedFeet(phase: Phase, kind: 'sit' | 'floor') {
  const b = BUILD[phase]
  const j = joints(b, frame(b))
  const out = legLength(b) * 2 * (kind === 'sit' ? 0.62 : 0.8) + (kind === 'sit' ? 0 : 24 * b.ends)
  return { near: (j.nearHip.x + out) / legScale(phase), far: (j.farHip.x + out) / legScale(phase) }
}

/** Sitting on the floor, leaning back a little, the lower edge is this far above the ground. */
export const FLOOR = 12

/** What Nota comes back to when a choreography does not say otherwise. */
export type Posture = 'stand' | 'sit' | 'floor' | 'dangle'

export function posture(kind: Posture, phase: Phase, x: number, dir: Side): Pose {
  const p = restPose(phase, x, dir)
  if (kind === 'stand') return p
  const { near, far } = sidesOf(dir)
  const legs = legScale(phase)
  const feet = (
    n: [x: number, y: number, turn: number],
    f: [x: number, y: number, turn: number],
  ) => {
    for (const [limb, [fx, y, turn]] of [
      [near, n],
      [far, f],
    ] as const)
      Object.assign(p[`f${limb}`], {
        x: x + fx * legs * dir,
        y: y * legs,
        turn,
        toe: dir,
        bend: -dir,
      })
  }
  const arms = (n: [number, number, number], f: [number, number, number]) => {
    Object.assign(p[near], { x: n[0] * dir, y: n[1], turn: n[2] * dir })
    Object.assign(p[far], { x: f[0] * dir, y: f[1], turn: f[2] * dir })
  }
  if (kind === 'sit') {
    p.chair = 1
    p.body.y = hipHeight(phase) * 0.36
    p.body.lean = -2 * dir
    const { near: n, far: r } = seatedFeet(phase, 'sit')
    feet([n, 0, 0], [r, -1, 0])
    arms([-14, 46, 176], [10, 46, 190])
    p.face.lid = 0.1
  } else if (kind === 'floor') {
    p.body.y = hipHeight(phase) - FLOOR
    p.body.lean = -5 * dir
    const { near: n, far: r } = seatedFeet(phase, 'floor')
    feet([n, 0, -52], [r, 0, -46])
    arms([-24, 28, 200], [20, 30, 162])
  } else {
    p.yaw = ART * dir
    p.body.lean = 0
    Object.assign(p.fa, { x: x - 13 * legs, y: 12 * legs, turn: 16 })
    Object.assign(p.fb, { x: x + 15 * legs, y: 10 * legs, turn: 16 })
    p.a = { x: -46, y: -14, turn: 300, bend: -1, over: 0 }
    p.b = { x: 46, y: -14, turn: 60, bend: 1, over: 0 }
    p.ha = p.hb = 'open'
    p.mouth = 'o'
    Object.assign(p.face, { brow: 8, lid: 0 })
    p.loose = 1
  }
  return p
}
