import type { StrokePoint } from './strokeCodec'
import { strokeBounds } from './strokeCodec'

export type RecognizedShape =
  | { kind: 'line'; points: StrokePoint[] }
  | { kind: 'arrow'; points: StrokePoint[] }
  | { kind: 'rect'; points: StrokePoint[] }
  | { kind: 'ellipse'; points: StrokePoint[] }
  | { kind: 'triangle'; points: StrokePoint[] }

function pathLength(pts: readonly StrokePoint[]): number {
  let len = 0
  for (let i = 1; i < pts.length; i++) {
    const cur = pts[i]
    const prev = pts[i - 1]
    if (cur && prev) len += Math.hypot(cur.x - prev.x, cur.y - prev.y)
  }
  return len
}

function distToSegment(p: StrokePoint, a: StrokePoint, b: StrokePoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  if (l2 < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function avgPressure(pts: readonly StrokePoint[]): number {
  if (pts.length === 0) return 0.5
  let sum = 0
  for (const pt of pts) sum += pt.p
  return Math.max(0.25, Math.min(1, sum / pts.length))
}

function polygonArea(pts: readonly StrokePoint[]): number {
  let area = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    if (a && b) area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area) / 2
}

/** Find salient corner indices by cumulative turning angle on resampled segments. */
function detectCorners(pts: readonly StrokePoint[], minTurnRad = 0.65): number[] {
  const step = Math.max(1, Math.floor(pts.length / 28))
  const sampled: Array<{ idx: number; pt: StrokePoint }> = []
  for (let i = 0; i < pts.length; i += step) {
    const pt = pts[i]
    if (pt) sampled.push({ idx: i, pt })
  }
  const endPt = pts[pts.length - 1]
  if (endPt && sampled.at(-1)?.idx !== pts.length - 1) {
    sampled.push({ idx: pts.length - 1, pt: endPt })
  }
  const corners: number[] = []
  const minGap = Math.max(12, Math.min(40, pathLength(pts) * 0.08))
  for (let i = 1; i < sampled.length - 1; i++) {
    const sa = sampled[i - 1]
    const sb = sampled[i]
    const sc = sampled[i + 1]
    if (!sa || !sb || !sc) continue
    const a = sa.pt
    const b = sb.pt
    const c = sc.pt
    const v1x = b.x - a.x
    const v1y = b.y - a.y
    const v2x = c.x - b.x
    const v2y = c.y - b.y
    const m1 = Math.hypot(v1x, v1y)
    const m2 = Math.hypot(v2x, v2y)
    if (m1 < 6 || m2 < 6) continue
    const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)))
    const turn = Math.acos(cos)
    if (turn >= minTurnRad) {
      const last = corners.at(-1)
      const lastPt = last !== undefined ? pts[last] : undefined
      if (!lastPt || Math.hypot(b.x - lastPt.x, b.y - lastPt.y) >= minGap) {
        corners.push(sb.idx)
      }
    }
  }
  return corners
}

export function buildRectPoints(x1: number, y1: number, x2: number, y2: number, p = 0.5): StrokePoint[] {
  const minX = Math.min(x1, x2)
  const minY = Math.min(y1, y2)
  const maxX = Math.max(x1, x2)
  const maxY = Math.max(y1, y2)
  return [
    { x: minX, y: minY, p },
    { x: maxX, y: minY, p },
    { x: maxX, y: maxY, p },
    { x: minX, y: maxY, p },
    { x: minX, y: minY, p },
  ]
}

export function buildEllipsePoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  p = 0.5,
  segments = 40,
): StrokePoint[] {
  const out: StrokePoint[] = []
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    out.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry, p })
  }
  return out
}

export function buildArrowPoints(
  start: StrokePoint,
  end: StrokePoint,
  p = 0.5,
): StrokePoint[] {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const len = Math.hypot(dx, dy)
  const head = Math.max(10, Math.min(26, len * 0.22))
  const angle = Math.atan2(dy, dx)
  const a1 = angle + Math.PI * 0.82
  const a2 = angle - Math.PI * 0.82
  return [
    { x: start.x, y: start.y, p },
    { x: end.x, y: end.y, p },
    { x: end.x + Math.cos(a1) * head, y: end.y + Math.sin(a1) * head, p },
    { x: end.x, y: end.y, p },
    { x: end.x + Math.cos(a2) * head, y: end.y + Math.sin(a2) * head, p },
  ]
}

export function buildTrianglePoints(
  a: StrokePoint,
  b: StrokePoint,
  c: StrokePoint,
  p = 0.5,
): StrokePoint[] {
  return [
    { x: a.x, y: a.y, p },
    { x: b.x, y: b.y, p },
    { x: c.x, y: c.y, p },
    { x: a.x, y: a.y, p },
  ]
}

/**
 * Pure geometric shape recogniser for noisy freehand strokes.
 * Returns null on plain curved strokes to avoid false positives.
 */
export function recognizeShape(rawPoints: readonly StrokePoint[]): RecognizedShape | null {
  if (rawPoints.length < 4) return null
  const len = pathLength(rawPoints)
  if (len < 24) return null

  const first = rawPoints[0]
  const last = rawPoints[rawPoints.length - 1]
  if (!first || !last) return null
  const p = avgPressure(rawPoints)
  const bounds = strokeBounds(rawPoints)
  const diag = Math.hypot(bounds.width, bounds.height)
  if (diag < 18) return null

  const endDist = Math.hypot(last.x - first.x, last.y - first.y)
  const isClosed = endDist <= Math.max(26, diag * 0.34) && len >= diag * 1.4

  // 1. Straight line check (open stroke, very low max deviation from chord).
  if (!isClosed && endDist >= 22) {
    let maxDev = 0
    for (let i = 1; i < rawPoints.length - 1; i++) {
      const pt = rawPoints[i]
      if (!pt) continue
      const d = distToSegment(pt, first, last)
      if (d > maxDev) maxDev = d
    }
    const ratio = len / Math.max(1, endDist)
    if (maxDev <= Math.max(6, endDist * 0.075) && ratio <= 1.12) {
      return {
        kind: 'line',
        points: [
          { x: first.x, y: first.y, p },
          { x: last.x, y: last.y, p },
        ],
      }
    }
  }

  // 2. Single-stroke arrow check (shaft + sharp reversal near end).
  if (!isClosed && rawPoints.length >= 8) {
    const corners = detectCorners(rawPoints, 1.35)
    if (corners.length >= 1 && corners.length <= 2) {
      const tipIdx = corners[0]
      const tip = tipIdx !== undefined ? rawPoints[tipIdx] : undefined
      if (tipIdx !== undefined && tip) {
        const shaftLen = Math.hypot(tip.x - first.x, tip.y - first.y)
        if (tipIdx / rawPoints.length >= 0.45 && shaftLen >= 30) {
          let shaftMaxDev = 0
          for (let i = 1; i < tipIdx; i++) {
            const pt = rawPoints[i]
            if (!pt) continue
            const d = distToSegment(pt, first, tip)
            if (d > shaftMaxDev) shaftMaxDev = d
          }
          const tailLen = pathLength(rawPoints.slice(tipIdx))
          if (shaftMaxDev <= Math.max(8, shaftLen * 0.1) && tailLen >= 10 && tailLen <= shaftLen * 0.75) {
            return {
              kind: 'arrow',
              points: buildArrowPoints(first, tip, p),
            }
          }
        }
      }
    }
  }

  if (!isClosed) return null

  const boxArea = Math.max(1, bounds.width * bounds.height)
  const polyA = polygonArea(rawPoints)
  const fillRatio = polyA / boxArea

  // 3. Rectangle check: high bounding-box fill ratio OR points hug box perimeter closely.
  const rectDistErr = (() => {
    let sum = 0
    for (const pt of rawPoints) {
      const dLeft = Math.abs(pt.x - bounds.minX)
      const dRight = Math.abs(pt.x - bounds.maxX)
      const dTop = Math.abs(pt.y - bounds.minY)
      const dBot = Math.abs(pt.y - bounds.maxY)
      sum += Math.min(dLeft, dRight, dTop, dBot)
    }
    return sum / rawPoints.length
  })()
  const rectThreshold = Math.max(8, Math.min(bounds.width, bounds.height) * 0.14)

  // 4. Ellipse check: points lie near normalized unit circle around bbox center.
  const cx = (bounds.minX + bounds.maxX) / 2
  const cy = (bounds.minY + bounds.maxY) / 2
  const rx = Math.max(1, bounds.width / 2)
  const ry = Math.max(1, bounds.height / 2)
  const ellipseErr = (() => {
    let sum = 0
    for (const pt of rawPoints) {
      const nx = (pt.x - cx) / rx
      const ny = (pt.y - cy) / ry
      const r = Math.hypot(nx, ny)
      sum += Math.abs(r - 1)
    }
    return sum / rawPoints.length
  })()

  // Prefer rectangle when bounding-box edge error is tiny and fill ratio is rectangular.
  if (
    bounds.width >= 18 &&
    bounds.height >= 18 &&
    rectDistErr <= rectThreshold &&
    fillRatio >= 0.72 &&
    ellipseErr > 0.13
  ) {
    return {
      kind: 'rect',
      points: buildRectPoints(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, p),
    }
  }

  // Prefer triangle when ~2 internal sharp corners divide a closed path into 3 straight sides.
  const closedCorners = detectCorners(rawPoints, 0.9)
  if (
    closedCorners.length >= 2 &&
    closedCorners.length <= 3 &&
    fillRatio >= 0.3 &&
    fillRatio <= 0.68 &&
    ellipseErr > 0.14
  ) {
    const cornerPts = closedCorners
      .slice(0, 2)
      .map((i) => rawPoints[i])
      .filter((pt): pt is StrokePoint => pt !== undefined)
    const v0 = first
    const v1 = cornerPts[0]
    const v2 = cornerPts[1]
    if (v1 && v2) {
      // Check sides are reasonably straight (not a heart or figure-8).
      const d0 = Math.hypot(v1.x - v0.x, v1.y - v0.y)
      const d1 = Math.hypot(v2.x - v1.x, v2.y - v1.y)
      const d2 = Math.hypot(v0.x - v2.x, v0.y - v2.y)
      if (Math.min(d0, d1, d2) >= diag * 0.25) {
        return {
          kind: 'triangle',
          points: buildTrianglePoints(v0, v1, v2, p),
        }
      }
    }
  }

  // Ellipse check (circle / oval).
  if (bounds.width >= 18 && bounds.height >= 18 && ellipseErr <= 0.16 && fillRatio >= 0.52) {
    return {
      kind: 'ellipse',
      points: buildEllipsePoints(cx, cy, rx, ry, p),
    }
  }

  // Fallback rectangle if tightly hugging box edges even with rounded corners.
  if (bounds.width >= 20 && bounds.height >= 20 && rectDistErr <= rectThreshold * 0.85 && fillRatio >= 0.65) {
    return {
      kind: 'rect',
      points: buildRectPoints(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, p),
    }
  }

  return null
}

/** Builds a clean curly brace polyline between two points (for brace shape tool). */
export function buildBracePoints(x1: number, y1: number, x2: number, y2: number, p = 0.5): StrokePoint[] {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy)
  const bulge = Math.max(10, Math.min(28, len * 0.18))
  const vertical = Math.abs(dy) >= Math.abs(dx)
  if (vertical) {
    const sy = Math.min(y1, y2)
    const ey = Math.max(y1, y2)
    const dir = x2 >= x1 ? 1 : -1
    const mid = (sy + ey) / 2
    const step = (ey - sy) / 4
    return [
      { x: x1, y: sy, p },
      { x: x1 + dir * bulge * 0.55, y: sy + step * 0.35, p },
      { x: x1 + dir * bulge * 0.55, y: mid - step * 0.45, p },
      { x: x1 + dir * bulge, y: mid, p },
      { x: x1 + dir * bulge * 0.55, y: mid + step * 0.45, p },
      { x: x1 + dir * bulge * 0.55, y: ey - step * 0.35, p },
      { x: x1, y: ey, p },
    ]
  }
  const sx = Math.min(x1, x2)
  const ex = Math.max(x1, x2)
  const dir = y2 >= y1 ? 1 : -1
  const mid = (sx + ex) / 2
  const step = (ex - sx) / 4
  return [
    { x: sx, y: y1, p },
    { x: sx + step * 0.35, y: y1 + dir * bulge * 0.55, p },
    { x: mid - step * 0.45, y: y1 + dir * bulge * 0.55, p },
    { x: mid, y: y1 + dir * bulge, p },
    { x: mid + step * 0.45, y: y1 + dir * bulge * 0.55, p },
    { x: ex - step * 0.35, y: y1 + dir * bulge * 0.55, p },
    { x: ex, y: y1, p },
  ]
}
