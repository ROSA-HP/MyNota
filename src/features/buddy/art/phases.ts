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

/** The corners of the book at three-quarter angle; the bottom of the near edge is the origin's height. */
export function frame({ w, h, d }: Build) {
  const l = -w / 2 + d * 0.36
  const r = l + w
  const up = w * 0.05
  const back = d * 0.52
  return {
    l,
    r,
    nearTop: { x: l, y: -h },
    farTop: { x: r, y: -h - up },
    farBottom: { x: r - 1, y: -w * 0.065 },
    nearBottom: { x: l, y: 0 },
    backTop: { x: l - d, y: -h - back },
    backFar: { x: r - d * 0.94, y: -h - up - back },
    backBottom: { x: l - d, y: -d * 0.3 },
  }
}
