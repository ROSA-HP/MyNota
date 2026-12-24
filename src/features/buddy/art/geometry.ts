export interface Pt {
  x: number
  y: number
}
/** A corner of a soft shape: position and how round it is. */
export type Corner = [x: number, y: number, r: number]

const n = (v: number) => Math.round(v * 100) / 100
const mix = (a: Pt, b: Pt, t: number): Pt => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y)

/**
 * A closed shape with round corners whose sides swell a little (`bow` px outward), so nothing
 * on Nota has a ruler-straight edge.
 */
export function soft(corners: Corner[], bow: number | number[] = 0): string {
  const count = corners.length
  const at = (i: number) => corners[(i + count) % count] as Corner
  const parts: string[] = []
  for (let i = 0; i < count; i++) {
    const [x, y, r] = at(i)
    const p = { x, y }
    const prev = { x: at(i - 1)[0], y: at(i - 1)[1] }
    const next = { x: at(i + 1)[0], y: at(i + 1)[1] }
    const into = mix(p, prev, Math.min(0.5, r / Math.max(1, dist(p, prev))))
    const out = mix(p, next, Math.min(0.5, r / Math.max(1, dist(p, next))))
    const [nx, ny, nr] = at(i + 1)
    const end = mix({ x: nx, y: ny }, p, Math.min(0.5, nr / Math.max(1, dist(p, next))))
    const swell = Array.isArray(bow) ? (bow[i] ?? 0) : bow
    const len = Math.max(1, dist(p, next))
    // Corners run clockwise on screen: outward is to the left of the walking direction.
    const mid = mix(out, end, 0.5)
    const ctrl = {
      x: mid.x + ((next.y - p.y) / len) * swell * 2,
      y: mid.y - ((next.x - p.x) / len) * swell * 2,
    }
    if (i === 0) parts.push(`M${n(into.x)} ${n(into.y)}`)
    parts.push(`Q${n(x)} ${n(y)} ${n(out.x)} ${n(out.y)}`)
    parts.push(`Q${n(ctrl.x)} ${n(ctrl.y)} ${n(end.x)} ${n(end.y)}`)
  }
  return `${parts.join('')}Z`
}

/**
 * Two-bone inverse kinematics: where the elbow (or knee) goes when the hand (or foot) is at
 * `to`. `bend` picks the side, −1 or 1; values between swing the elbow round towards us, so it
 * can change sides without a jump. A target out of reach is pulled in: a limb never tears off.
 */
export function solveLimb(from: Pt, to: Pt, upper: number, lower: number, bend: number) {
  // Eases may shoot a little past ±1; a bone that long does not exist.
  const side = Math.max(-1, Math.min(1, bend))
  const raw = dist(from, to)
  const reach = Math.min(Math.max(raw, Math.abs(upper - lower) + 0.5), upper + lower - 0.5)
  const dir = raw < 0.001 ? { x: 0, y: 1 } : { x: (to.x - from.x) / raw, y: (to.y - from.y) / raw }
  const end = { x: from.x + dir.x * reach, y: from.y + dir.y * reach }
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach)
  const off = Math.sqrt(Math.max(0, upper * upper - along * along)) * side
  const joint = {
    x: from.x + dir.x * along - dir.y * off,
    y: from.y + dir.y * along + dir.x * off,
  }
  return { joint, end }
}

const HOSE_STEPS = 14
/** How far the curve is pulled to the joint: the limb bends like a hose, not like a hinge. */
const PULL = 0.86

/** One smooth tapered hose from `from` to `end`, bending at `joint`; closed outline path. */
export function hose(from: Pt, joint: Pt, end: Pt, w0: number, w1: number): string {
  const c1 = mix(from, joint, PULL)
  const c2 = mix(end, joint, PULL)
  const left: Pt[] = []
  const right: Pt[] = []
  for (let i = 0; i <= HOSE_STEPS; i++) {
    const t = i / HOSE_STEPS
    const u = 1 - t
    const p = {
      x: u ** 3 * from.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * end.x,
      y: u ** 3 * from.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * end.y,
    }
    const d = {
      x: u * u * (c1.x - from.x) + 2 * u * t * (c2.x - c1.x) + t * t * (end.x - c2.x),
      y: u * u * (c1.y - from.y) + 2 * u * t * (c2.y - c1.y) + t * t * (end.y - c2.y),
    }
    const len = Math.hypot(d.x, d.y) || 1
    const half = (w0 + (w1 - w0) * t) / 2
    left.push({ x: p.x + (d.y / len) * half, y: p.y - (d.x / len) * half })
    right.push({ x: p.x - (d.y / len) * half, y: p.y + (d.x / len) * half })
  }
  // Round at the body end, so a shoulder lies on the cover like a sleeve and not like a cut pipe.
  return `${through(left, 'M')}${through(right.reverse(), 'L')}A${n(w0 / 2)} ${n(w0 / 2)} 0 0 1 ${n(left[0]?.x ?? 0)} ${n(left[0]?.y ?? 0)}Z`
}

/** A smooth curve through points (quadratic pieces that meet halfway). */
function through(points: Pt[], start: 'M' | 'L'): string {
  const [first, ...rest] = points
  if (!first) return ''
  let d = `${start}${n(first.x)} ${n(first.y)}`
  rest.forEach((p, i) => {
    const next = rest[i + 1]
    const to = next ? mix(p, next, 0.5) : p
    d += `Q${n(p.x)} ${n(p.y)} ${n(to.x)} ${n(to.y)}`
  })
  return d
}

/** Rotates a point around (0, 0) by degrees, then moves it. */
export function place(p: Pt, x: number, y: number, deg: number): Pt {
  const a = (deg * Math.PI) / 180
  return {
    x: x + p.x * Math.cos(a) - p.y * Math.sin(a),
    y: y + p.x * Math.sin(a) + p.y * Math.cos(a),
  }
}
