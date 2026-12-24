/**
 * Where Nota may stand. Screens name good places (`data-buddy-perch`) and what has to stay free
 * (`data-buddy-avoid`); this file only chooses among them. Pure numbers in screen pixels.
 */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}
/**
 * edge: on top of the element, like on a shelf. margin: in the empty strip beside it. corner: in
 * one of its lower corners.
 */
export type PerchKind = 'edge' | 'margin' | 'corner'
export interface Perch {
  kind: PerchKind
  box: Box
}
export interface Scene {
  w: number
  h: number
  rtl: boolean
  perches: Perch[]
  /** Toolbars, menus, rails, dialogs, the caret: never covered. */
  hard: Box[]
  /** Text and cards: better not covered. */
  soft: Box[]
  /** Buttons, links and fields: a peeking head looks for a gap between them. */
  controls?: Box[]
  /** Height of Nota in pixels. */
  size: number
}
export interface Spot {
  /** Middle of Nota, and the ground it stands on. */
  x: number
  y: number
  /** Only the head looks over an edge; below `clip` nothing is drawn. */
  peek: boolean
  clip: number | null
  /** Which perch it is, if it stands on an element that may scroll away. */
  perch: number | null
}

/** Nota's width compared with its height, with arms and chair. */
const WIDE = 0.8
/** Head room for a jump is not counted, only the figure itself. */
export const bodyBox = (x: number, y: number, size: number): Box => ({
  x: x - (size * WIDE) / 2,
  y: y - size,
  w: size * WIDE,
  h: size,
})
/** A peeking Nota is drawn smaller, and this share of it shows. */
export const PEEK_SIZE = 0.8
export const PEEK_SHOWS = 0.5

export const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

const touches = (box: Box, others: Box[], grace = 2) => {
  const inner = { x: box.x + grace, y: box.y + grace, w: box.w - 2 * grace, h: box.h - 2 * grace }
  return others.some((o) => overlap(inner, o) > 0)
}
/** Share of the figure that lies over content, 0 … 1. */
const covered = (box: Box, soft: Box[]) =>
  Math.min(1, soft.reduce((n, o) => n + overlap(box, o), 0) / (box.w * box.h))

/** More than this share over text or cards is too much. */
const MOST = 0.12

/** What Nota shows at a spot. */
export function spotBox(s: Pick<Spot, 'x' | 'y' | 'peek' | 'clip'>, size: number): Box {
  if (!s.peek) return bodyBox(s.x, s.y, size)
  const h = size * PEEK_SIZE
  const shows = h * PEEK_SHOWS
  const w = h * 0.62
  return { x: s.x - w / 2, y: (s.clip ?? s.y) - shows, w, h: shows }
}

/** Is Nota in the way here? Menus and carets always count, content only at a place it chose. */
export function inTheWay(spot: Spot, scene: Scene, chosenByStudent: boolean): boolean {
  const box = spotBox(spot, scene.size)
  if (touches(box, scene.hard)) return true
  return !chosenByStudent && !spot.peek && covered(box, scene.soft) > MOST
}

const outside = (b: Box, s: Scene) => b.x < 0 || b.y < 0 || b.x + b.w > s.w || b.y + b.h > s.h

function candidates(p: Perch, i: number, s: Scene): Spot[] {
  const half = (s.size * WIDE) / 2
  const { x, y, w, h } = p.box
  const at = (px: number, py: number): Spot => ({
    x: px,
    y: py,
    peek: false,
    clip: null,
    perch: p.kind === 'edge' ? i : null,
  })
  // In reading direction the end comes first: that is where screens are emptier.
  const order = (start: Spot, end: Spot) => (s.rtl ? [start, end] : [end, start])
  if (p.kind === 'edge') {
    const [l, r] = order(at(x + half + 8, y), at(x + w - half - 8, y)) as [Spot, Spot]
    return w < half * 2 ? [] : [l, r, at(x + w / 2, y)]
  }
  const ground = Math.min(s.h, y + h) - 6
  if (p.kind === 'corner') return order(at(x + half + 6, ground), at(x + w - half - 6, ground))
  const floor = s.h - 8
  return order(at(x - half - 8, floor), at(x + w + half + 8, floor))
}

/** A head over the lower edge of the screen, or over the bar that is attached there. */
function peekAt(s: Scene): Spot {
  const h = s.size * PEEK_SIZE
  const half = h * 0.31
  const xs = [s.w - half - 14, half + 14, s.w * 0.78, s.w * 0.22, s.w * 0.6, s.w * 0.4]
  if (s.rtl)
    [xs[0], xs[1], xs[2], xs[3]] = [xs[1], xs[0], xs[3], xs[2]] as number[] as [
      number,
      number,
      number,
      number,
    ]
  const spots = xs.map((x): Spot => {
    // Bars at the bottom become the edge it looks over, as long as they are bars and not rails.
    let edge = s.h
    for (const b of [...s.hard].sort((a, b) => b.y + b.h - (a.y + a.h)))
      if (b.x < x + half && b.x + b.w > x - half && b.y + b.h > edge - 28 && b.h < s.h * 0.25)
        edge = Math.min(edge, b.y)
    return { x, y: edge + h * (1 - PEEK_SHOWS), peek: true, clip: edge, perch: null }
  })
  const cost = (p: Spot, i: number) => {
    const box = spotBox(p, s.size)
    return (
      (touches(box, s.hard) ? 10 : 0) +
      (touches(box, s.controls ?? []) ? 2 : 0) +
      covered(box, s.soft) +
      i * 0.02
    )
  }
  return spots.map((p, i) => ({ p, c: cost(p, i) })).sort((a, b) => a.c - b.c)[0]?.p as Spot
}

const RANK: Record<PerchKind, number> = { edge: 0, margin: 0.04, corner: 0.08 }

/** The best free place, or a head peeking from the edge if there is none. */
export function choose(s: Scene): Spot {
  let best: { spot: Spot; cost: number } | null = null
  let n = 0
  s.perches.forEach((p, i) => {
    for (const spot of candidates(p, i, s)) {
      const box = bodyBox(spot.x, spot.y, s.size)
      n++
      if (outside(box, s) || touches(box, s.hard)) continue
      const over = covered(box, s.soft)
      if (over > MOST) continue
      // An edge is better than a margin, a margin better than a corner, then the first one; a
      // little overlap weighs more than all of that.
      const cost = over * 4 + RANK[p.kind] + n * 0.0001
      if (!best || cost < best.cost) best = { spot, cost }
    }
  })
  return (best as { spot: Spot } | null)?.spot ?? peekAt(s)
}

/** Where the student put Nota, as shares of the window, so that it fits any window. */
export interface Kept {
  fx: number
  fy: number
}
export const keep = (x: number, y: number, s: Pick<Scene, 'w' | 'h'>): Kept => ({
  fx: Math.min(1, Math.max(0, x / s.w)),
  fy: Math.min(1, Math.max(0, y / s.h)),
})
export function keptSpot(k: Kept, s: Pick<Scene, 'w' | 'h' | 'size'>): Spot {
  const half = (s.size * WIDE) / 2
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), v))
  return {
    x: clamp(k.fx * s.w, half, s.w - half),
    y: clamp(k.fy * s.h, s.size, s.h - 4),
    peek: false,
    clip: null,
    perch: null,
  }
}

/** On the way to another spot: on foot along the same ground, else in one leap. */
export function wayTo(
  from: Spot,
  to: Spot,
  s: Pick<Scene, 'hard' | 'size'>,
): 'stay' | 'walk' | 'hop' {
  const [dx, dy] = [Math.abs(from.x - to.x), Math.abs(from.y - to.y)]
  if (from.peek === to.peek && dx < 6 && dy < 3) return 'stay'
  if (from.peek || to.peek || dy > 3) return 'hop'
  const half = s.size * 0.3
  const swept: Box = {
    x: Math.min(from.x, to.x) - half,
    y: to.y - s.size,
    w: dx + half * 2,
    h: s.size,
  }
  return touches(swept, s.hard) ? 'hop' : 'walk'
}

/**
 * The bubble: above Nota if there is room, else beside it, always inside the window. `tail` is
 * where Nota is, measured along the lower edge.
 */
export function placeBubble(
  nota: Box,
  bubble: { w: number; h: number },
  view: Box,
): { x: number; y: number; side: 'above' | 'left' | 'right' | 'over'; tail: number } {
  const pad = 8
  const fit = (v: number, size: number, from: number, span: number) =>
    Math.max(from + pad, Math.min(v, from + span - size - pad))
  const mid = nota.x + nota.w / 2
  const top = nota.y - bubble.h - 14
  const x = fit(mid - bubble.w / 2, bubble.w, view.x, view.w)
  const tail = Math.max(22, Math.min(bubble.w - 22, mid - x))
  if (top >= view.y + pad) return { x, y: top, side: 'above', tail }
  const y = fit(nota.y + nota.h * 0.3 - bubble.h / 2, bubble.h, view.y, view.h)
  const right = nota.x + nota.w + 10
  const left = nota.x - bubble.w - 10
  const fits = { left: left >= view.x + pad, right: right + bubble.w <= view.x + view.w - pad }
  if (fits.left && (!fits.right || mid > view.x + view.w / 2))
    return { x: left, y, side: 'left', tail: 0 }
  if (fits.right) return { x: right, y, side: 'right', tail: 0 }
  return { x, y: fit(top, bubble.h, view.y, view.h), side: 'over', tail }
}
