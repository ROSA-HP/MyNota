import type { StrokeRecord, StrokeTool } from '../annotations/schema'

/** One sampled pointer point: canvas px + normalized pressure [0..1]. */
export interface StrokePoint {
  x: number
  y: number
  p: number
}

/** Max points stored per stroke after RDP simplification. */
export const MAX_STROKE_POINTS = 4000
/** Soft warning threshold for total page ink size (bytes). */
export const PAGE_INK_WARN_BYTES = Math.floor(5 * 1024 * 1024 * 0.8) // 4 MB (80%)
/** Hard block threshold for total page ink size (bytes). */
export const PAGE_INK_LIMIT_BYTES = 5 * 1024 * 1024 // 5 MB (100%)
/** Keep every single commit safely under Postgres 4 MiB update cap. */
export const MAX_STROKE_COMMIT_BYTES = 3_500_000

const SCALE = 10 // 0.1 px integer precision

function encodeVarint(out: number[], unsigned: number): void {
  let n = unsigned >>> 0
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80)
    n >>>= 7
  }
  out.push(n)
}

function zigzagEncode(value: number): number {
  const v = value | 0
  return ((v << 1) ^ (v >> 31)) >>> 0
}

function zigzagDecode(value: number): number {
  return (value >>> 1) ^ -(value & 1)
}

function readVarint(bytes: Uint8Array, pos: number): [number, number] {
  let result = 0
  let shift = 0
  let idx = pos
  while (idx < bytes.length) {
    const b = bytes[idx++] ?? 0
    result |= (b & 0x7f) << shift
    if ((b & 0x80) === 0) break
    shift += 7
    if (shift > 35) break
  }
  return [result >>> 0, idx]
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64')
  }
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk)
    for (let j = 0; j < slice.length; j++) bin += String.fromCharCode(slice[j] ?? 0)
  }
  return btoa(bin)
}

function base64ToBytes(b64: string): Uint8Array {
  if (!b64) return new Uint8Array(0)
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64')
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  }
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Perpendicular distance from point P to segment AB. */
function pointToSegmentDist(p: StrokePoint, a: StrokePoint, b: StrokePoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/**
 * Iterative Ramer-Douglas-Peucker simplification keeping exact start & end points.
 * Caps output strictly at `maxPoints` (default 4,000).
 */
export function simplifyPoints(
  points: readonly StrokePoint[],
  tolerance = 0.65,
  maxPoints = MAX_STROKE_POINTS,
): StrokePoint[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }))

  const runRdp = (eps: number): StrokePoint[] => {
    const keep = new Uint8Array(points.length)
    keep[0] = 1
    keep[points.length - 1] = 1
    const stack: Array<[number, number]> = [[0, points.length - 1]]
    while (stack.length > 0) {
      const pair = stack.pop()
      if (!pair) break
      const [start, end] = pair
      if (end - start <= 1) continue
      const a = points[start]
      const b = points[end]
      if (!a || !b) continue
      let maxDist = -1
      let maxIdx = -1
      for (let i = start + 1; i < end; i++) {
        const pt = points[i]
        if (!pt) continue
        const d = pointToSegmentDist(pt, a, b)
        if (d > maxDist) {
          maxDist = d
          maxIdx = i
        }
      }
      if (maxDist > eps && maxIdx > start && maxIdx < end) {
        keep[maxIdx] = 1
        stack.push([start, maxIdx], [maxIdx, end])
      }
    }
    const res: StrokePoint[] = []
    for (let i = 0; i < points.length; i++) {
      const pt = points[i]
      if (keep[i] && pt) res.push({ ...pt })
    }
    return res
  }

  let out = runRdp(tolerance)
  if (out.length <= maxPoints) return out

  // Escalate tolerance if still above cap while always preserving endpoints.
  let eps = Math.max(tolerance * 2, 1.0)
  for (let attempt = 0; attempt < 6 && out.length > maxPoints; attempt++) {
    out = runRdp(eps)
    eps *= 2
  }
  if (out.length <= maxPoints) return out

  // Hard deterministic stride fallback preserving first and last point.
  const firstPt = out[0]
  const lastPt = out[out.length - 1]
  if (!firstPt || !lastPt) return out
  const capped: StrokePoint[] = [firstPt]
  const innerTarget = Math.max(0, maxPoints - 2)
  if (innerTarget > 0) {
    const step = (out.length - 2) / innerTarget
    for (let i = 0; i < innerTarget; i++) {
      const idx = Math.min(out.length - 2, 1 + Math.floor(i * step))
      const pt = out[idx]
      if (pt) capped.push(pt)
    }
  }
  capped.push(lastPt)
  return capped
}

/** Packs StrokePoint[] into a compact delta-encoded integer base64 string (<0.1 px error). */
export function encodeStrokePoints(points: readonly StrokePoint[]): string {
  if (points.length === 0) return ''
  const bytes: number[] = []
  encodeVarint(bytes, points.length)
  let prevX = 0
  let prevY = 0
  for (let i = 0; i < points.length; i++) {
    const pt = points[i]
    if (!pt) continue
    const ix = Math.round(pt.x * SCALE)
    const iy = Math.round(pt.y * SCALE)
    const ip = Math.max(0, Math.min(255, Math.round((Number.isFinite(pt.p) ? pt.p : 0.5) * 255)))
    encodeVarint(bytes, zigzagEncode(ix - prevX))
    encodeVarint(bytes, zigzagEncode(iy - prevY))
    bytes.push(ip)
    prevX = ix
    prevY = iy
  }
  return bytesToBase64(new Uint8Array(bytes))
}

/** Decodes a compact delta-encoded base64 point string back to StrokePoint[]. */
export function decodeStrokePoints(encoded: string): StrokePoint[] {
  if (!encoded) return []
  let bytes: Uint8Array
  try {
    bytes = base64ToBytes(encoded)
  } catch {
    return []
  }
  if (bytes.length === 0) return []
  const [count, startPos] = readVarint(bytes, 0)
  const safeCount = Math.min(count, MAX_STROKE_POINTS * 2)
  const out: StrokePoint[] = []
  let pos = startPos
  let x = 0
  let y = 0
  for (let i = 0; i < safeCount && pos < bytes.length; i++) {
    const [dxRaw, p1] = readVarint(bytes, pos)
    if (p1 >= bytes.length) break
    const [dyRaw, p2] = readVarint(bytes, p1)
    if (p2 >= bytes.length) break
    const pByte = bytes[p2] ?? 128
    pos = p2 + 1
    x += zigzagDecode(dxRaw)
    y += zigzagDecode(dyRaw)
    out.push({ x: x / SCALE, y: y / SCALE, p: pByte / 255 })
  }
  return out
}

export function createStrokeRecord(params: {
  id?: string
  tool: StrokeTool
  color: string
  size: number
  points: readonly StrokePoint[]
  simplify?: boolean
  tolerance?: number
  t?: number
}): StrokeRecord {
  const simplified =
    params.simplify === false
      ? params.points.slice(0, MAX_STROKE_POINTS)
      : simplifyPoints(params.points, params.tolerance ?? 0.65, MAX_STROKE_POINTS)
  return {
    id: params.id ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `st-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
    tool: params.tool,
    color: params.color,
    size: params.size,
    pts: encodeStrokePoints(simplified),
    t: params.t ?? Date.now(),
  }
}

/** Approximate encoded byte weight of a single StrokeRecord. */
export function strokeByteSize(stroke: StrokeRecord): number {
  return stroke.pts.length + stroke.id.length + stroke.color.length + stroke.tool.length + 40
}

/** Total approximate byte size of an array of strokes. */
export function totalInkBytes(strokes: readonly StrokeRecord[]): number {
  let total = 0
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i]
    if (s) total += strokeByteSize(s)
  }
  return total
}

export type InkQuotaStatus = 'ok' | 'warn' | 'blocked'

export function checkInkQuota(bytes: number): InkQuotaStatus {
  if (bytes >= PAGE_INK_LIMIT_BYTES) return 'blocked'
  if (bytes >= PAGE_INK_WARN_BYTES) return 'warn'
  return 'ok'
}

export interface StrokeBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
}

export function strokeBounds(points: readonly StrokePoint[], pad = 0): StrokeBounds {
  if (points.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < points.length; i++) {
    const pt = points[i]
    if (!pt) continue
    if (pt.x < minX) minX = pt.x
    if (pt.y < minY) minY = pt.y
    if (pt.x > maxX) maxX = pt.x
    if (pt.y > maxY) maxY = pt.y
  }
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
    width: maxX - minX + pad * 2,
    height: maxY - minY + pad * 2,
  }
}
