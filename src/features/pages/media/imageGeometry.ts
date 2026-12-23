import { MAX_COVER_POINTS, type Crop, type ImageCover, type ImageLabel, type Rotation } from './mediaTypes'

/**
 * Labels and covers are stored as fractions of the original picture. What a person sees is a
 * cropped and then turned piece of it; these functions go back and forth.
 */
export interface Pt {
  x: number
  y: number
}
export interface Rect extends Pt {
  w: number
  h: number
}

const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 }
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** Original → what is shown. Values outside 0–1 are cropped away. */
export function toShown(p: Pt, crop: Crop | null, rot: Rotation): Pt {
  const c = crop ?? FULL
  const u = (p.x - c.x) / c.w
  const v = (p.y - c.y) / c.h
  if (rot === 90) return { x: 1 - v, y: u }
  if (rot === 180) return { x: 1 - u, y: 1 - v }
  if (rot === 270) return { x: v, y: 1 - u }
  return { x: u, y: v }
}

/** Shown → original. */
export function toOriginal(p: Pt, crop: Crop | null, rot: Rotation): Pt {
  const c = crop ?? FULL
  let u = p.x
  let v = p.y
  if (rot === 90) [u, v] = [p.y, 1 - p.x]
  else if (rot === 180) [u, v] = [1 - p.x, 1 - p.y]
  else if (rot === 270) [u, v] = [1 - p.y, p.x]
  return { x: c.x + u * c.w, y: c.y + v * c.h }
}

export function rectToShown(r: Rect, crop: Crop | null, rot: Rotation): Rect {
  return rectFrom(toShown(r, crop, rot), toShown({ x: r.x + r.w, y: r.y + r.h }, crop, rot))
}

export function rectToOriginal(r: Rect, crop: Crop | null, rot: Rotation): Rect {
  const a = toOriginal(r, crop, rot)
  const b = toOriginal({ x: r.x + r.w, y: r.y + r.h }, crop, rot)
  return rectFrom({ x: clamp01(a.x), y: clamp01(a.y) }, { x: clamp01(b.x), y: clamp01(b.y) })
}

export function rectFrom(a: Pt, b: Pt): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

/** Width ÷ height of what is shown. */
export function shownAspect(nw: number, nh: number, crop: Crop | null, rot: Rotation): number {
  const c = crop ?? FULL
  const a = (nw * c.w) / Math.max(1, nh * c.h)
  return rot === 90 || rot === 270 ? 1 / a : a
}

/** A crop drawn on the picture as shown, as a crop of the original. */
export function cropFromShown(r: Rect, crop: Crop | null, rot: Rotation): Crop | null {
  const next = rectToOriginal(r, crop, rot)
  if (next.w < 0.02 || next.h < 0.02) return crop
  if (next.x < 0.002 && next.y < 0.002 && next.w > 0.996 && next.h > 0.996) return null
  return next
}

/** Ramer–Douglas–Peucker, loosened until the outline has at most `max` points. */
export function simplifyPolygon(points: readonly Pt[], max = MAX_COVER_POINTS): Pt[] {
  if (points.length <= 3) return [...points]
  const keep = (from: number, to: number, eps: number, out: Set<number>) => {
    let far = -1
    let best = eps
    const a = points[from]
    const b = points[to]
    if (!a || !b) return
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    for (let i = from + 1; i < to; i++) {
      const p = points[i]
      if (!p) continue
      const d = len < 1e-9
        ? Math.hypot(p.x - a.x, p.y - a.y)
        : Math.abs((b.y - a.y) * p.x - (b.x - a.x) * p.y + b.x * a.y - b.y * a.x) / len
      if (d > best) {
        best = d
        far = i
      }
    }
    if (far < 0) return
    out.add(far)
    keep(from, far, eps, out)
    keep(far, to, eps, out)
  }
  for (let eps = 0.002; ; eps *= 1.5) {
    const out = new Set([0, points.length - 1])
    keep(0, points.length - 1, eps, out)
    if (out.size <= max) return [...out].sort((a, b) => a - b).flatMap((i) => points[i] ?? [])
  }
}

export function polygonBox(pts: readonly Pt[]): Rect {
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** Numbered labels count 1, 2, 3 … in the order they were added, without gaps. */
export function renumber(labels: readonly ImageLabel[]): Map<string, number> {
  const out = new Map<string, number>()
  labels
    .filter((l) => l.style === 'number')
    .sort((a, b) => (a.n ?? 1e9) - (b.n ?? 1e9) || a.id.localeCompare(b.id))
    .forEach((l, i) => out.set(l.id, i + 1))
  return out
}

/** Top to bottom in rows, then start to end; as the picture is shown. */
export function coverOrder(
  covers: readonly ImageCover[],
  crop: Crop | null,
  rot: Rotation,
  rtl = false,
): ImageCover[] {
  const placed = covers.map((c) => {
    const r = rectToShown(c, crop, rot)
    return { c, x: r.x + r.w / 2, y: r.y + r.h / 2, top: r.y, bottom: r.y + r.h }
  })
  placed.sort((a, b) => a.top - b.top)
  const rows: (typeof placed)[] = []
  for (const p of placed) {
    const row = rows.at(-1)
    const last = row?.[0]
    if (row && last && p.y < last.bottom) row.push(p)
    else rows.push([p])
  }
  return rows.flatMap((row) => row.sort((a, b) => (rtl ? b.x - a.x : a.x - b.x)).map((p) => p.c))
}

/** A gently bent line from the text to the spot it names, in shown fractions times `w`×`h`. */
export function leaderPath(from: Pt, to: Pt): string {
  const mx = (from.x + to.x) / 2
  const my = (from.y + to.y) / 2
  const dx = to.x - from.x
  const dy = to.y - from.y
  const bend = 0.12
  return `M ${r1(from.x)} ${r1(from.y)} Q ${r1(mx - dy * bend)} ${r1(my + dx * bend)} ${r1(to.x)} ${r1(to.y)}`
}
const r1 = (n: number) => Math.round(n * 10) / 10

/** Where a label's words (or its number) are, as shown. */
export function labelSpot(l: ImageLabel, crop: Crop | null, rot: Rotation): Pt {
  return toShown(l.style === 'box' || l.style === 'number' ? l : { x: l.tx, y: l.ty }, crop, rot)
}

/** A cover over the words of a label. Words stay upright, so the size is worked out as shown. */
export function coverForLabel(
  l: ImageLabel,
  id: string,
  crop: Crop | null,
  rot: Rotation,
  aspect: number,
): ImageCover {
  const scale = l.size === 'small' ? 0.8 : l.size === 'large' ? 1.4 : 1
  const chars = l.style === 'number' ? 1.5 : Math.max(2, l.text.length)
  const w = Math.min(0.5, (0.035 + chars * 0.0165) * scale)
  const h = Math.min(0.5, 0.055 * scale * aspect * Math.ceil(chars / 28))
  const at = labelSpot(l, crop, rot)
  const x = Math.max(0, Math.min(1 - w, at.x - w / 2))
  const y = Math.max(0, Math.min(1 - h, at.y - h / 2))
  return { id, shape: 'rect', ...rectToOriginal({ x, y, w, h }, crop, rot), fill: 'solid', opacity: 1 }
}

const holds = (c: ImageCover, p: Pt) => p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h

/** Labels whose words lie under one of these covers. */
export function labelsUnder(labels: readonly ImageLabel[], covers: readonly ImageCover[]): Set<string> {
  return new Set(
    labels
      .filter((l) => {
        const at = l.style === 'box' || l.style === 'number' ? l : { x: l.tx, y: l.ty }
        return covers.some((c) => holds(c, at))
      })
      .map((l) => l.id),
  )
}
