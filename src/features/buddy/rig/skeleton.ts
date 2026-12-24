import { solveLimb, type Pt } from '../art/geometry'
import { BUILD, frame, viewOf, type Build, type Frame, type Phase, type View } from '../art/phases'
import {
  ANKLE,
  armScale,
  hipHeight,
  type ArmPose,
  type FootPose,
  type Limb,
  type Pose,
} from './pose'

export interface Bone {
  from: Pt
  joint: Pt
  end: Pt
  /** How far the wanted place was out of reach. */
  miss: number
}
export interface Skeleton {
  phase: Phase
  build: Build
  view: View
  frame: Frame
  near: Limb
  arms: Record<Limb, Bone>
  legs: Record<Limb, Bone>
  /** Degrees each sneaker is turned on screen. */
  shoes: Record<Limb, number>
  toes: Record<Limb, number>
  /** Degrees each glove is turned on screen, and 1 … −1 as it is carried round. */
  gloves: Record<Limb, number>
  round: number
  /** The point of each sole that stays on the ground. */
  contact: Record<Limb, Pt>
  /** Root of the book: matrix (a b c d e f) for its drawing, which may be mirrored. */
  body: [number, number, number, number, number, number]
  /** From the drawing of the book to the world. */
  at: (x: number, y: number) => Pt
}

const rad = (deg: number) => (deg * Math.PI) / 180
/** Gloves keep this far from their shoulders. */
const CLEAR = 26
export const legLength = (b: Build) => b.leg * 0.62 + 4

/** Shoulders and hips in the drawing of the book, for its near and its far side. */
export function joints(b: Build, f: Frame) {
  const { l, r, W, D, t, e } = f
  return {
    nearShoulder: { x: l - D * (0.55 - 0.05 * e), y: -b.h * 0.42 },
    farShoulder: { x: r - 3 * t * (1 - e) - D * 0.5 * e, y: -b.h * (0.42 + 0.01 * t * (1 - e)) },
    nearHip: { x: l + W * (0.27 - 0.03 * t) - D * 0.5 * e, y: -9 + t * (1 - e) },
    farHip: { x: l + W * (0.73 - 0.03 * t) - D * 0.5 * e, y: -9 - t * (1 - e) },
  }
}

/**
 * 1 while the front is towards us, −1 for the back: which way a limb goes that is swung round.
 * In a spin (`orbit`) limbs circle evenly; a mere look sideways leaves them where they are.
 */
export const roundOf = (yaw: number, orbit = 0) => {
  const cos = Math.cos(rad(yaw))
  const wave = (v: number) => Math.sin((Math.max(-1, Math.min(1, v)) * Math.PI) / 2)
  const still = wave(cos / 0.4)
  return still + (Math.max(-1, Math.min(1, cos / 0.8)) - still) * orbit
}
/** A glove's angle after the arm was carried round: only its sideways part changes. */
export function roundTurn(turn: number, k: number) {
  if (k === 1) return turn
  const [s, c] = [Math.sin(rad(turn)), Math.cos(rad(turn))]
  return (Math.atan2(s * k, c) * 180) / Math.PI
}

/** Ankle of a sneaker that turns on its toes or its heel, whichever is on the ground. */
function ankleOf(
  f: FootPose,
  lift: number,
  ends: number,
  middle: number,
  k: number,
  ahead: number,
) {
  // Halfway round, both feet point where Nota looks.
  const toe = f.toe * k + (1 - Math.abs(k)) * ahead
  const deg = f.turn * toe
  const pivot = { x: (f.turn >= 0 ? 27 : -13) * toe * ends, y: ANKLE * ends }
  const [c, s] = [Math.cos(rad(deg)), Math.sin(rad(deg))]
  const contact = { x: middle + (f.x - middle) * k + pivot.x, y: f.y + lift }
  return {
    deg,
    toe,
    contact,
    ankle: {
      x: contact.x - (pivot.x * c - pivot.y * s),
      y: contact.y - (pivot.x * s + pivot.y * c),
    },
  }
}

export function solve(phase: Phase, p: Pose): Skeleton {
  const build = BUILD[phase]
  const view = viewOf(p.yaw)
  const f = frame(build, view.angle)
  const near: Limb = view.panel === 'spine' ? 'a' : 'b'
  const far: Limb = near === 'a' ? 'b' : 'a'
  const j = joints(build, f)

  const sy = 1 + p.body.sq
  const sx = view.mirror / sy
  const [c, s] = [Math.cos(rad(p.body.lean)), Math.sin(rad(p.body.lean))]
  const shear = Math.tan(rad(p.body.skew)) * sy
  const px = p.x + p.body.x
  let py = p.lift + p.body.y - hipHeight(phase)
  const matrix = (): Skeleton['body'] => [
    c * sx,
    s * sx,
    c * shear - s * sy,
    s * shear + c * sy,
    px,
    py,
  ]
  const at = (x: number, y: number): Pt => {
    const m = matrix()
    return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }
  }

  // A planted foot that is too far away pulls the book down, as knees do; in the air the foot
  // is pulled up instead.
  const k = roundOf(p.yaw, p.orbit)
  const round = 1 + (k - 1) * p.orbit
  const ahead = Math.sin(rad(p.yaw)) < 0 ? -1 : 1
  const feet = {
    a: ankleOf(p.fa, p.lift, build.ends, p.x, round, ahead),
    b: ankleOf(p.fb, p.lift, build.ends, p.x, round, ahead),
  }
  const leg = legLength(build)
  const reach = leg * 2 - 0.6
  const grounded = Math.max(0, Math.min(1, 1 + p.lift / 10))
  if (grounded > 0) {
    let drop = 0
    for (const side of [near, far]) {
      const hip = at(...xy(side === near ? j.nearHip : j.farHip))
      const { ankle } = feet[side]
      const dx = Math.min(Math.abs(ankle.x - hip.x), reach)
      const planted = Math.max(0, Math.min(1, 1 + (side === 'a' ? p.fa.y : p.fb.y) / 8))
      drop = Math.max(drop, (ankle.y - hip.y - Math.sqrt(reach * reach - dx * dx)) * planted)
    }
    py += Math.min(drop, build.leg * 0.9) * grounded
  }

  const arm = (side: Limb): Bone => {
    const from = at(...xy(side === near ? j.nearShoulder : j.farShoulder))
    const h: ArmPose = p[side]
    const z = armScale(phase)
    // A glove that would pass through its own shoulder goes round it, or the arm would flip.
    const x = h.x + (side === 'a' ? -1 : 1) * Math.max(0, CLEAR - Math.hypot(h.x, h.y))
    const to = { x: from.x + x * z * k, y: from.y + h.y * z }
    const { joint, end } = solveLimb(from, to, build.arm, build.arm, h.bend * k)
    return { from, joint, end, miss: Math.hypot(to.x - end.x, to.y - end.y) }
  }
  const legOf = (side: Limb): Bone => {
    const from = at(...xy(side === near ? j.nearHip : j.farHip))
    const { ankle } = feet[side]
    const bend = side === 'a' ? p.fa.bend : p.fb.bend
    const { joint, end } = solveLimb(from, ankle, leg, leg, bend * round)
    return { from, joint, end, miss: Math.hypot(ankle.x - end.x, ankle.y - end.y) }
  }
  return {
    phase,
    build,
    view,
    frame: f,
    near,
    arms: { a: arm('a'), b: arm('b') },
    legs: { a: legOf('a'), b: legOf('b') },
    shoes: { a: feet.a.deg, b: feet.b.deg },
    toes: { a: feet.a.toe, b: feet.b.toe },
    gloves: { a: roundTurn(p.a.turn, k), b: roundTurn(p.b.turn, k) },
    round: k,
    contact: { a: feet.a.contact, b: feet.b.contact },
    body: matrix(),
    at,
  }
}

const xy = (p: Pt): [number, number] => [p.x, p.y]
