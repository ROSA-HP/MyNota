import type { AnchorSide, ArrowCurve } from './schema'

export interface RectBox {
  x: number
  y: number
  w: number
  h: number
}

export interface Point2D {
  x: number
  y: number
}

export function anchorPoint(rect: RectBox, side: AnchorSide, dx = 0, dy = 0): Point2D {
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  switch (side) {
    case 'top':
      return { x: cx + dx, y: rect.y + dy }
    case 'bottom':
      return { x: cx + dx, y: rect.y + rect.h + dy }
    case 'left':
      return { x: rect.x + dx, y: cy + dy }
    case 'right':
      return { x: rect.x + rect.w + dx, y: cy + dy }
    default:
      return { x: cx + dx, y: cy + dy }
  }
}

export function bestAnchorSides(from: RectBox, to: RectBox): { from: AnchorSide; to: AnchorSide } {
  const fcx = from.x + from.w / 2
  const fcy = from.y + from.h / 2
  const tcx = to.x + to.w / 2
  const tcy = to.y + to.h / 2
  const dx = tcx - fcx
  const dy = tcy - fcy
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { from: 'right', to: 'left' } : { from: 'left', to: 'right' }
  }
  return dy >= 0 ? { from: 'bottom', to: 'top' } : { from: 'top', to: 'bottom' }
}

export function buildArrowPath(
  p1: Point2D,
  p2: Point2D,
  curve: ArrowCurve = 'auto',
  fromSide: AnchorSide = 'right',
  toSide: AnchorSide = 'left',
): { d: string; mid: Point2D } {
  if (curve === 'straight') {
    return {
      d: `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`,
      mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
    }
  }
  if (curve === 'elbow') {
    const mx = (p1.x + p2.x) / 2
    const my = (p1.y + p2.y) / 2
    const horiz = fromSide === 'left' || fromSide === 'right'
    const d = horiz
      ? `M ${p1.x} ${p1.y} L ${mx} ${p1.y} L ${mx} ${p2.y} L ${p2.x} ${p2.y}`
      : `M ${p1.x} ${p1.y} L ${p1.x} ${my} L ${p2.x} ${my} L ${p2.x} ${p2.y}`
    return { d, mid: { x: mx, y: my } }
  }
  if (curve === 'loop') {
    const lift = Math.max(48, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.45)
    const c1 = { x: p1.x + lift * 0.7, y: p1.y - lift }
    const c2 = { x: p2.x + lift * 0.7, y: p2.y - lift }
    return {
      d: `M ${p1.x} ${p1.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`,
      mid: { x: (p1.x + p2.x) / 2 + lift * 0.55, y: (p1.y + p2.y) / 2 - lift * 0.75 },
    }
  }

  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y)
  const pull = Math.min(110, Math.max(36, dist * 0.35))
  const ctrl = (p: Point2D, side: AnchorSide): Point2D => {
    switch (side) {
      case 'left':
        return { x: p.x - pull, y: p.y }
      case 'right':
        return { x: p.x + pull, y: p.y }
      case 'top':
        return { x: p.x, y: p.y - pull }
      case 'bottom':
        return { x: p.x, y: p.y + pull }
      default:
        return { x: p.x + pull * 0.5, y: p.y }
    }
  }
  const c1 = ctrl(p1, fromSide)
  const c2 = ctrl(p2, toSide)
  const mid = {
    x: 0.125 * p1.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * p2.x,
    y: 0.125 * p1.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * p2.y,
  }
  return {
    d: `M ${p1.x} ${p1.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`,
    mid,
  }
}

export function dashArrayFor(dash: 'solid' | 'dashed' | 'dotted'): string | undefined {
  if (dash === 'dashed') return '7 5'
  if (dash === 'dotted') return '2 5'
  return undefined
}
