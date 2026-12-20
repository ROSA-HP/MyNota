import type { StrokeRecord } from '../annotations/schema'
import { decodeStrokePoints, strokeBounds, type StrokePoint } from './strokeCodec'

function distToSegment(px: number, py: number, a: StrokePoint, b: StrokePoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  if (l2 < 1e-6) return Math.hypot(px - a.x, py - a.y)
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2))
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy))
}

/** Checks whether a point (x, y) hits a stroke within zoom-scaled tolerance. */
export function hitTestStroke(
  stroke: StrokeRecord,
  x: number,
  y: number,
  opts?: { radius?: number; zoom?: number },
): boolean {
  const zoom = Math.max(0.25, opts?.zoom ?? 1)
  const baseRadius = opts?.radius ?? 10
  const toolPad = stroke.tool === 'highlighter' ? stroke.size * 2.1 : stroke.size * 0.75
  const tol = baseRadius / zoom + toolPad
  const pts = decodeStrokePoints(stroke.pts)
  if (pts.length === 0) return false
  const b = strokeBounds(pts, tol)
  if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) return false
  const first = pts[0]
  if (pts.length === 1 && first) return Math.hypot(x - first.x, y - first.y) <= tol
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    if (a && b && distToSegment(x, y, a, b) <= tol) return true
  }
  return false
}

/** Finds IDs of all strokes hit by a point (topmost first). */
export function hitTestStrokes(
  strokes: readonly StrokeRecord[],
  x: number,
  y: number,
  opts?: { radius?: number; zoom?: number },
): string[] {
  const hits: string[] = []
  for (let i = strokes.length - 1; i >= 0; i--) {
    const s = strokes[i]
    if (s && hitTestStroke(s, x, y, opts)) hits.push(s.id)
  }
  return hits
}

/** Ray-casting point-in-polygon check for lasso selection. */
export function pointInPolygon(x: number, y: number, poly: readonly StrokePoint[]): boolean {
  if (poly.length < 3) return false
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i]
    const pj = poly[j]
    if (!pi || !pj) continue
    const xi = pi.x
    const yi = pi.y
    const xj = pj.x
    const yj = pj.y
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Returns IDs of strokes whose points mostly fall inside the lasso polygon. */
export function strokesInLasso(
  strokes: readonly StrokeRecord[],
  lasso: readonly StrokePoint[],
): string[] {
  if (lasso.length < 3) return []
  const lb = strokeBounds(lasso)
  const out: string[] = []
  for (const s of strokes) {
    const pts = decodeStrokePoints(s.pts)
    if (pts.length === 0) continue
    const sb = strokeBounds(pts)
    if (sb.maxX < lb.minX || sb.minX > lb.maxX || sb.maxY < lb.minY || sb.minY > lb.maxY) continue
    let inside = 0
    for (const pt of pts) {
      if (pointInPolygon(pt.x, pt.y, lasso)) inside++
    }
    if (inside / pts.length >= 0.45) out.push(s.id)
  }
  return out
}
