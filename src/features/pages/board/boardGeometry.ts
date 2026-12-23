import { A4_HEIGHT_PX } from '../notebook/settings'

/** Pure board maths. Board units are pixels at 100 % zoom; screen units are relative to the viewport. */

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export interface Placed extends Box {
  id: string
}
export interface Point {
  x: number
  y: number
}
/** `x`/`y`: where board point 0,0 sits on screen. `k`: scale (1 = 100 %). */
export interface View {
  x: number
  y: number
  k: number
}

export const BOARD_ZOOM_MIN = 0.1
export const BOARD_ZOOM_MAX = 4
/** Below this the paper pattern would only be noise. */
export const PATTERN_MIN_ZOOM = 0.25
export const MAX_LIVE_CARDS = 40
const A4_W = 794

export function clampScale(k: number): number {
  if (!Number.isFinite(k)) return 1
  return Math.min(BOARD_ZOOM_MAX, Math.max(BOARD_ZOOM_MIN, k))
}

export function screenToBoard(p: Point, v: View): Point {
  return { x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k }
}

export function boardToScreen(p: Point, v: View): Point {
  return { x: p.x * v.k + v.x, y: p.y * v.k + v.y }
}

/** Zooms so that the board point under `at` (screen) stays under it. */
export function zoomAt(v: View, at: Point, nextScale: number): View {
  const k = clampScale(nextScale)
  const p = screenToBoard(at, v)
  return { k, x: at.x - p.x * k, y: at.y - p.y * k }
}

export function panBy(v: View, dx: number, dy: number): View {
  return { ...v, x: v.x + dx, y: v.y + dy }
}

export function boundsOf(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null
  let x1 = Infinity
  let y1 = Infinity
  let x2 = -Infinity
  let y2 = -Infinity
  for (const b of boxes) {
    x1 = Math.min(x1, b.x)
    y1 = Math.min(y1, b.y)
    x2 = Math.max(x2, b.x + b.w)
    y2 = Math.max(y2, b.y + b.h)
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

export function padBox(b: Box, by: number): Box {
  return { x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2 }
}

export function boxesIntersect(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

/** The view that shows `box` centred, never closer than 100 %. */
export function fitView(box: Box | null, vw: number, vh: number, margin = 48): View {
  if (!box || vw <= 0 || vh <= 0) return { x: margin, y: margin, k: 1 }
  const k = clampScale(
    Math.min(
      1,
      Math.max(1, vw - margin * 2) / Math.max(1, box.w),
      Math.max(1, vh - margin * 2) / Math.max(1, box.h),
    ),
  )
  return { k, x: (vw - box.w * k) / 2 - box.x * k, y: (vh - box.h * k) / 2 - box.y * k }
}

export function visibleBox(v: View, vw: number, vh: number): Box {
  const tl = screenToBoard({ x: 0, y: 0 }, v)
  return { x: tl.x, y: tl.y, w: vw / v.k, h: vh / v.k }
}

/**
 * Which cards to draw. Cards within one screen of the view are drawn; of those, the closest to the
 * middle (at most `maxLive`) get an editor view and the rest a light static one.
 */
export function cullItems(
  items: readonly Placed[],
  v: View,
  vw: number,
  vh: number,
  opts: { keep?: ReadonlySet<string>; maxLive?: number } = {},
): { live: Set<string>; light: Set<string> } {
  const seen = visibleBox(v, vw, vh)
  const area: Box = { x: seen.x - seen.w, y: seen.y - seen.h, w: seen.w * 3, h: seen.h * 3 }
  const cx = seen.x + seen.w / 2
  const cy = seen.y + seen.h / 2
  const near: Array<{ id: string; rank: number }> = []
  for (const it of items) {
    if (opts.keep?.has(it.id)) near.push({ id: it.id, rank: -1 })
    else if (boxesIntersect(it, area)) {
      const dx = Math.max(it.x - cx, 0, cx - (it.x + it.w))
      const dy = Math.max(it.y - cy, 0, cy - (it.y + it.h))
      near.push({ id: it.id, rank: dx * dx + dy * dy })
    }
  }
  near.sort((a, b) => a.rank - b.rank)
  const max = opts.maxLive ?? MAX_LIVE_CARDS
  return {
    live: new Set(near.slice(0, max).map((n) => n.id)),
    light: new Set(near.slice(max).map((n) => n.id)),
  }
}

export interface SnapGuide {
  axis: 'x' | 'y'
  /** Board coordinate of the line. */
  at: number
  from: number
  to: number
}

/** Moves `box` onto the edges and centres of nearby items when it is within `tolerance`. */
export function snapBox(
  box: Box,
  others: readonly Box[],
  tolerance: number,
): { dx: number; dy: number; guides: SnapGuide[] } {
  const xs = [box.x, box.x + box.w / 2, box.x + box.w]
  const ys = [box.y, box.y + box.h / 2, box.y + box.h]
  let bx: { d: number; at: number; o: Box } | null = null
  let by: { d: number; at: number; o: Box } | null = null
  for (const o of others) {
    for (const at of [o.x, o.x + o.w / 2, o.x + o.w])
      for (const x of xs) {
        const d = at - x
        if (Math.abs(d) <= tolerance && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, at, o }
      }
    for (const at of [o.y, o.y + o.h / 2, o.y + o.h])
      for (const y of ys) {
        const d = at - y
        if (Math.abs(d) <= tolerance && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, at, o }
      }
  }
  const dx = bx?.d ?? 0
  const dy = by?.d ?? 0
  const guides: SnapGuide[] = []
  if (bx)
    guides.push({
      axis: 'x',
      at: bx.at,
      from: Math.min(box.y + dy, bx.o.y),
      to: Math.max(box.y + dy + box.h, bx.o.y + bx.o.h),
    })
  if (by)
    guides.push({
      axis: 'y',
      at: by.at,
      from: Math.min(box.x + dx, by.o.x),
      to: Math.max(box.x + dx + box.w, by.o.x + by.o.w),
    })
  return { dx, dy, guides }
}

export const ALIGN_MODES = ['left', 'centre', 'right', 'top', 'middle', 'bottom'] as const
export type AlignMode = (typeof ALIGN_MODES)[number]

export function alignItems(items: readonly Placed[], mode: AlignMode): Map<string, Point> {
  const b = boundsOf(items)
  const out = new Map<string, Point>()
  if (!b || items.length < 2) return out
  for (const it of items) {
    const p = { x: it.x, y: it.y }
    if (mode === 'left') p.x = b.x
    else if (mode === 'centre') p.x = b.x + (b.w - it.w) / 2
    else if (mode === 'right') p.x = b.x + b.w - it.w
    else if (mode === 'top') p.y = b.y
    else if (mode === 'middle') p.y = b.y + (b.h - it.h) / 2
    else p.y = b.y + b.h - it.h
    out.set(it.id, p)
  }
  return out
}

/** Equal gaps between items along one axis; the first and last stay where they are. */
export function distributeItems(items: readonly Placed[], axis: 'x' | 'y'): Map<string, Point> {
  const out = new Map<string, Point>()
  if (items.length < 3) return out
  const size = axis === 'x' ? 'w' : 'h'
  const sorted = [...items].sort((a, b) => a[axis] - b[axis])
  const first = sorted[0]
  const last = sorted.at(-1)
  if (!first || !last) return out
  const space = last[axis] + last[size] - first[axis]
  const gap = (space - sorted.reduce((n, i) => n + i[size], 0)) / (sorted.length - 1)
  let at = first[axis]
  for (const it of sorted) {
    out.set(it.id, axis === 'x' ? { x: at, y: it.y } : { x: it.x, y: at })
    at += it[size] + gap
  }
  return out
}

/**
 * Reading order: top to bottom, then from the start side. Cards whose tops are close together
 * count as one row.
 */
export function readingOrder<T extends Placed>(items: readonly T[], rtl = false): T[] {
  const byTop = [...items].sort((a, b) => a.y - b.y || a.x - b.x)
  const rows: T[][] = []
  for (const it of byTop) {
    const row = rows.at(-1)
    const head = row?.[0]
    if (row && head && it.y - head.y < Math.min(40, Math.min(head.h, it.h) / 2)) row.push(it)
    else rows.push([it])
  }
  return rows.flatMap((row) =>
    row.sort((a, b) => (rtl ? b.x + b.w - (a.x + a.w) : a.x - b.x) || a.y - b.y),
  )
}

export function boxFromPoints(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  }
}

/** A4 tiles (at 100 %) that cover `box`, row by row. */
export function a4Tiles(box: Box): Box[] {
  const cols = Math.max(1, Math.ceil(box.w / A4_W))
  const rows = Math.max(1, Math.ceil(box.h / A4_HEIGHT_PX))
  const out: Box[] = []
  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1)
      out.push({ x: box.x + c * A4_W, y: box.y + r * A4_HEIGHT_PX, w: A4_W, h: A4_HEIGHT_PX })
  return out
}

/** Corner nearest the start of an empty spot for a new card, stepping down until nothing is hit. */
export function freeSpot(box: Box, others: readonly Box[], step = 24): Point {
  const p = { x: box.x, y: box.y }
  for (let i = 0; i < 60; i += 1) {
    if (!others.some((o) => Math.abs(o.x - p.x) < 12 && Math.abs(o.y - p.y) < 12)) break
    p.x += step
    p.y += step
  }
  return p
}
