/** The five ages of Nota. Each has its own build, so the outline alone tells them apart. */
export type Phase = 1 | 2 | 3 | 4 | 5
export const PHASES: Phase[] = [1, 2, 3, 4, 5]

export interface Build {
  /** Front cover width and height, and how thick the book is. */
  w: number
  h: number
  d: number
  /** Roundness of the cover's corners. */
  r: number
  /** How far the sides swell. */
  bow: number
  leg: number
  arm: number
  /** Limb thickness at the body. */
  limb: number
  /** Face size, and how high it sits (share of the cover's height). */
  face: number
  faceY: number
  /** Size of gloves and sneakers. */
  ends: number
  kind: 'notebook' | 'paperback' | 'hardcover' | 'tome' | 'grimoire'
}

export const BUILD: Record<Phase, Build> = {
  1: {
    w: 96,
    h: 100,
    d: 9,
    r: 17,
    bow: 2.4,
    leg: 20,
    arm: 27,
    limb: 11,
    face: 1.02,
    faceY: 0.62,
    ends: 0.8,
    kind: 'notebook',
  },
  2: {
    w: 86,
    h: 130,
    d: 13,
    r: 7,
    bow: -1.2,
    leg: 34,
    arm: 35,
    limb: 11,
    face: 0.94,
    faceY: 0.66,
    ends: 0.88,
    kind: 'paperback',
  },
  3: {
    w: 104,
    h: 132,
    d: 31,
    r: 9,
    bow: 1.4,
    leg: 34,
    arm: 37,
    limb: 12.5,
    face: 1,
    faceY: 0.63,
    ends: 0.95,
    kind: 'hardcover',
  },
  4: {
    w: 114,
    h: 136,
    d: 46,
    r: 9,
    bow: 2,
    leg: 27,
    arm: 38,
    limb: 13.5,
    face: 1.02,
    faceY: 0.67,
    ends: 0.98,
    kind: 'tome',
  },
  5: {
    w: 112,
    h: 146,
    d: 42,
    r: 6,
    bow: 1.6,
    leg: 34,
    arm: 41,
    limb: 13.5,
    face: 1.04,
    faceY: 0.62,
    ends: 1,
    kind: 'grimoire',
  },
}

/** The angle of the approved artwork: how far the book is turned from facing us. */
export const ART = 35

/** Which sides of the book we see. `mirror` −1 means that the drawing is laid out the other way. */
export interface View {
  /** 0 the cover faces us … 90 we look at the narrow side. */
  angle: number
  side: 'front' | 'back'
  /** The narrow side in view: the spine, or the edges of the pages opposite. */
  panel: 'spine' | 'pages'
  mirror: 1 | -1
}

/** Yaw in degrees: 0 faces us, 90 shows the spine, 180 the back cover, 270 the page edges. */
export function viewOf(yaw: number): View {
  const a = ((yaw % 360) + 360) % 360
  if (a < 90) return { angle: a, side: 'front', panel: 'spine', mirror: 1 }
  if (a < 180) return { angle: 180 - a, side: 'back', panel: 'spine', mirror: -1 }
  if (a < 270) return { angle: a - 180, side: 'back', panel: 'pages', mirror: 1 }
  return { angle: 360 - a, side: 'front', panel: 'pages', mirror: -1 }
}

const rad = (deg: number) => (deg * Math.PI) / 180

/**
 * The corners of the book seen at `angle`; the bottom of the near edge is the origin's height.
 * W and D are the widths at which cover and narrow side appear. `t` runs from 0 (facing us) to 1
 * (the artwork's angle), `e` on from there to 1 (seen from the side).
 */
export function frame({ w, h, d }: Build, angle = ART) {
  const s = Math.sin(rad(angle)) / Math.sin(rad(ART))
  const c = Math.max(0, Math.cos(rad(angle)) / Math.cos(rad(ART)))
  const t = Math.min(1, angle / ART)
  const e = Math.max(0, (angle - ART) / (90 - ART))
  const W = angle < ART ? w * (1 + 0.06 * (1 - t * t)) : w * c
  const D = d * s
  const l = -W / 2 + D * (0.36 + 0.14 * e)
  const r = l + W
  const up = W * 0.05 * s
  const back = d * 0.52 * c
  return {
    W,
    D,
    t,
    e,
    l,
    r,
    nearTop: { x: l, y: -h },
    farTop: { x: r, y: -h - up },
    farBottom: { x: r - t * Math.min(1, W / w), y: -W * 0.065 * s },
    nearBottom: { x: l, y: 0 },
    backTop: { x: l - D, y: -h - back },
    backFar: { x: r - D * 0.94, y: -h - up - back },
    backBottom: { x: l - D, y: -d * 0.3 * c },
  }
}
export type Frame = ReturnType<typeof frame>
