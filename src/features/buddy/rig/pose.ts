import type { MouthShape } from '../art/Face'
import type { LetterName } from '../art/Extras'
import type { HandPose } from '../art/Hand'
import { ART, BUILD, type Phase } from '../art/phases'

/**
 * Everything about Nota that can move, as plain numbers in screen directions. Timelines tween
 * these numbers, the skeleton turns them into joints, the painter draws the result.
 *
 * Limbs are named by where they are attached: `a` on the side of the spine, `b` on the open side.
 * Which of the two is nearer to us depends on the way Nota faces (see `sidesOf`). Arms are given
 * as seen from the front; the skeleton carries them round when Nota turns its back.
 */
export type Limb = 'a' | 'b'

export interface ArmPose {
  /** The glove's place from its shoulder, for an arm 37 long (scaled to each phase). */
  x: number
  y: number
  /** Degrees; 0 is fingers up. */
  turn: number
  /** Side of the elbow, −1 … 1. */
  bend: number
  /** Above 0.5 the arm lies in front of the book even if its shoulder is on the far side. */
  over: number
}
export interface FootPose {
  /** Where it stands: `x` in the world, `y` above the ground (−) or 0. */
  x: number
  y: number
  /** Degrees: heel up (+, turning on the toes) or toes up (−, turning on the heel). */
  turn: number
  /** Where the toes point: 1 right, −1 left. */
  toe: number
  bend: number
}
export interface FacePose {
  lid: number
  lower: number
  brow: number
  tilt: number
  gx: number
  gy: number
  /** From 0.9 the eyes are drawn closed, as `shutAs` says. */
  shut: number
}
export const ITEMS = ['pencil', 'book', 'wand', 'a', 'ba', 'ae'] as const
export type ItemName = 'pencil' | 'book' | 'wand' | LetterName
export interface ItemPose {
  /** From Nota's place on the ground. */
  x: number
  y: number
  turn: number
  /** 0 hidden … 1 full size. */
  size: number
  /** The hand that holds it; `x` and `y` then count from there. */
  grip: Limb | null
}

export interface Pose {
  /** Place in the world. */
  x: number
  /** The whole figure above the ground (−). */
  lift: number
  /** Degrees: 0 faces us, 90 shows the spine, 180 the back cover. */
  yaw: number
  /** The book on its legs: moved, leaning, sheared, squashed (−) or stretched (+). */
  body: { x: number; y: number; lean: number; skew: number; sq: number }
  a: ArmPose
  b: ArmPose
  fa: FootPose
  fb: FootPose
  face: FacePose
  items: Record<ItemName, ItemPose>
  fan: number
  riffle: number
  chair: number
  /** How far the chair still is from its place. */
  chairX: number
  watch: number
  /** The bookmark as a skipping rope: how far it is out, and where in its circle (turns). */
  rope: number
  swing: number
  glow: number
  flash: number
  /** 1 while the feet go round with the book (in the air, or on one foot); 0 keeps them put. */
  orbit: number
  /** How much arms and gloves may trail behind the body (0 when they have to touch something). */
  loose: number
  mouth: MouthShape
  shutAs: 'happy' | 'sleep'
  ha: HandPose
  hb: HandPose
}

/** Ankle above the ground in a sneaker of full size. */
export const ANKLE = 28
/** Height of the book's lower edge when Nota stands. */
export const hipHeight = (phase: Phase) => ANKLE * BUILD[phase].ends + BUILD[phase].leg
/** Movements of the legs are written for phase 3 and scaled to the other ages. */
export const legScale = (phase: Phase) => BUILD[phase].leg / 34
export const armScale = (phase: Phase) => BUILD[phase].arm / 37

export type Side = 1 | -1
/** Near and far limb for the way Nota faces (1 right, −1 left). */
export const sidesOf = (dir: Side): { near: Limb; far: Limb } =>
  dir === 1 ? { near: 'a', far: 'b' } : { near: 'b', far: 'a' }

/** Standing relaxed. All values are for facing right; `restPose` mirrors them. */
export const REST = {
  body: { x: 0, y: 0, lean: -3, skew: 0, sq: 0 },
  near: { x: -30, y: 36, turn: 188, bend: 1, over: 0, pose: 'fist' as HandPose },
  far: { x: 27, y: 40, turn: 174, bend: -1, over: 0, pose: 'fist' as HandPose },
  nearFoot: { x: -24, y: 0, turn: 0, toe: -1, bend: 1 },
  farFoot: { x: 26, y: -2, turn: 0, toe: 1, bend: -1 },
  face: { lid: 0.06, lower: 0, brow: 2, tilt: 0, gx: 0.35, gy: 0.05, shut: 0 },
}

export function restPose(phase: Phase, x = 0, dir: Side = 1): Pose {
  const s = Math.max(0.85, legScale(phase))
  const arm = (r: typeof REST.near): ArmPose => ({
    x: r.x * dir,
    y: r.y,
    turn: r.turn * dir,
    bend: r.bend * dir,
    over: r.over,
  })
  const foot = (r: typeof REST.nearFoot): FootPose => ({
    x: x + r.x * s * dir,
    y: r.y,
    turn: 0,
    toe: r.toe * dir,
    bend: r.bend * dir,
  })
  const { near } = sidesOf(dir)
  const [n, f] = [REST.near, REST.far]
  const [nf, ff] = [REST.nearFoot, REST.farFoot]
  const isA = near === 'a'
  const item = (): ItemPose => ({ x: 0, y: 0, turn: 0, size: 0, grip: null })
  return {
    x,
    lift: 0,
    yaw: ART * dir,
    body: { ...REST.body, lean: REST.body.lean * dir },
    a: arm(isA ? n : f),
    b: arm(isA ? f : n),
    fa: foot(isA ? nf : ff),
    fb: foot(isA ? ff : nf),
    face: { ...REST.face, gx: REST.face.gx * dir },
    items: { pencil: item(), book: item(), wand: item(), a: item(), ba: item(), ae: item() },
    fan: 0,
    riffle: 0,
    chair: 0,
    chairX: 0,
    watch: 0,
    rope: 0,
    swing: 0,
    glow: 0,
    flash: 0,
    orbit: 0,
    loose: 1,
    mouth: 'smile',
    shutAs: 'happy',
    ha: 'fist',
    hb: 'fist',
  }
}

export function copyPose(p: Pose): Pose {
  return {
    ...p,
    body: { ...p.body },
    a: { ...p.a },
    b: { ...p.b },
    fa: { ...p.fa },
    fb: { ...p.fb },
    face: { ...p.face },
    items: Object.fromEntries(ITEMS.map((name) => [name, { ...p.items[name] }])) as Pose['items'],
  }
}
