import getStroke from 'perfect-freehand'
import type { StrokeRecord, StrokeTool } from '../annotations/schema'
import { resolveInkCss } from '../annotations/schema'
import { decodeStrokePoints, strokeBounds, type StrokePoint } from './strokeCodec'

const GEOMETRIC_TOOLS = new Set<StrokeTool>(['line', 'arrow', 'rect', 'ellipse', 'triangle', 'brace'])

/** Converts a closed polygon outline from `perfect-freehand` into a smooth quadratic SVG path. */
export function getSvgPathFromStroke(points: number[][]): string {
  const len = points.length
  if (len === 0) return ''
  const first = points[0]
  if (!first || first[0] === undefined || first[1] === undefined) return ''
  if (len === 1) return `M ${first[0].toFixed(1)},${first[1].toFixed(1)} Z`
  const d: string[] = [`M ${first[0].toFixed(1)},${first[1].toFixed(1)} Q`]
  for (let i = 0; i < len; i++) {
    const p0 = points[i]
    const p1 = points[(i + 1) % len]
    if (!p0 || !p1 || p0[0] === undefined || p0[1] === undefined || p1[0] === undefined || p1[1] === undefined) continue
    const mx = (p0[0] + p1[0]) / 2
    const my = (p0[1] + p1[1]) / 2
    d.push(`${p0[0].toFixed(1)},${p0[1].toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`)
  }
  d.push('Z')
  return d.join(' ')
}

/** Polyline path for snapped geometric shapes & highlighter flat strokes. */
export function getPolylinePath(points: readonly StrokePoint[]): string {
  if (points.length === 0) return ''
  const first = points[0]
  if (!first) return ''
  if (points.length === 1) return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)} L ${(first.x + 0.1).toFixed(1)} ${first.y.toFixed(1)}`
  const parts: string[] = [`M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`]
  for (let i = 1; i < points.length; i++) {
    const pt = points[i]
    if (pt) parts.push(`L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
  }
  return parts.join(' ')
}

export interface StrokeVisualStyle {
  mode: 'fill' | 'stroke'
  opacity: number
  mixBlendMode?: 'multiply'
  strokeLinecap?: 'round' | 'butt'
  strokeLinejoin?: 'round' | 'miter'
  strokeWidth: number
  colorCss: string
}

export function styleForTool(tool: StrokeTool, colorToken: string, size: number): StrokeVisualStyle {
  const colorCss = resolveInkCss(colorToken)
  if (tool === 'highlighter') {
    return {
      mode: 'stroke',
      opacity: 0.4,
      mixBlendMode: 'multiply',
      strokeLinecap: 'butt',
      strokeLinejoin: 'round',
      strokeWidth: Math.max(10, size * 4.2),
      colorCss,
    }
  }
  if (GEOMETRIC_TOOLS.has(tool)) {
    return {
      mode: 'stroke',
      opacity: 0.96,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      strokeWidth: Math.max(1.5, size),
      colorCss,
    }
  }
  if (tool === 'pencil') {
    return {
      mode: 'fill',
      opacity: 0.68,
      strokeWidth: size * 0.9,
      colorCss,
    }
  }
  if (tool === 'marker') {
    return {
      mode: 'fill',
      opacity: 0.88,
      strokeWidth: size * 2.1,
      colorCss,
    }
  }
  return {
    mode: 'fill',
    opacity: 0.98,
    strokeWidth: size,
    colorCss,
  }
}

export function buildStrokeOutlinePath(
  points: readonly StrokePoint[],
  tool: StrokeTool,
  size: number,
  last = true,
): string {
  if (points.length === 0) return ''
  if (tool === 'highlighter' || GEOMETRIC_TOOLS.has(tool)) {
    return getPolylinePath(points)
  }
  const input = points.map((pt) => [pt.x, pt.y, pt.p] as [number, number, number])
  const outline = getStroke(input, {
    size: tool === 'marker' ? size * 2.1 : tool === 'pencil' ? size * 0.9 : size,
    thinning: tool === 'marker' ? 0.12 : tool === 'pencil' ? 0.68 : 0.48,
    smoothing: tool === 'marker' ? 0.65 : 0.52,
    streamline: tool === 'pencil' ? 0.35 : 0.5,
    simulatePressure: true,
    last,
  })
  return getSvgPathFromStroke(outline)
}

interface CachedStrokePath {
  key: string
  path: string
  points: StrokePoint[]
  style: StrokeVisualStyle
}

const MAX_CACHE_ENTRIES = 6000
const pathCache = new Map<string, CachedStrokePath>()

export function getCachedStrokeRender(stroke: StrokeRecord): CachedStrokePath {
  const key = `${stroke.id}:${stroke.tool}:${stroke.color}:${stroke.size}:${stroke.pts.length}:${stroke.t}`
  const hit = pathCache.get(key)
  if (hit) return hit
  const points = decodeStrokePoints(stroke.pts)
  const path = buildStrokeOutlinePath(points, stroke.tool, stroke.size, true)
  const style = styleForTool(stroke.tool, stroke.color, stroke.size)
  const entry: CachedStrokePath = { key, path, points, style }
  if (pathCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = pathCache.keys().next().value
    if (firstKey !== undefined) pathCache.delete(firstKey)
  }
  pathCache.set(key, entry)
  return entry
}

export function clearStrokeRenderCache(): void {
  pathCache.clear()
}

/** Threshold above which DrawingCanvas switches rendered committed strokes to a 2D bitmap cache. */
export const BITMAP_CACHE_THRESHOLD = 1500

/** Paint committed strokes onto a 2D canvas context (used for >1,500 strokes & PNG export). */
export function renderStrokesToCanvas(
  ctx: CanvasRenderingContext2D,
  strokes: readonly StrokeRecord[],
  width: number,
  height: number,
  opts?: {
    background?: string
    colorResolver?: (token: string) => string
    offsetX?: number
    offsetY?: number
  },
): void {
  ctx.save()
  ctx.clearRect(0, 0, width, height)
  if (opts?.background && opts.background !== 'transparent') {
    ctx.fillStyle = opts.background
    ctx.fillRect(0, 0, width, height)
  }
  if (opts?.offsetX || opts?.offsetY) {
    ctx.translate(opts.offsetX ?? 0, opts.offsetY ?? 0)
  }
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i]
    if (!s) continue
    const rendered = getCachedStrokeRender(s)
    if (!rendered.path) continue
    const color = opts?.colorResolver ? opts.colorResolver(s.color) : rendered.style.colorCss
    const path2d = typeof Path2D !== 'undefined' ? new Path2D(rendered.path) : null
    if (!path2d) continue
    ctx.save()
    ctx.globalAlpha = rendered.style.opacity
    if (rendered.style.mixBlendMode === 'multiply') {
      ctx.globalCompositeOperation = 'multiply'
    }
    if (rendered.style.mode === 'fill') {
      ctx.fillStyle = color
      ctx.fill(path2d)
    } else {
      ctx.strokeStyle = color
      ctx.lineWidth = rendered.style.strokeWidth
      ctx.lineCap = rendered.style.strokeLinecap ?? 'round'
      ctx.lineJoin = rendered.style.strokeLinejoin ?? 'round'
      ctx.stroke(path2d)
    }
    ctx.restore()
  }
  ctx.restore()
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Pure SVG serializer for an inline drawing or sketch page export. */
export function strokesToSvg(
  strokes: readonly StrokeRecord[],
  opts?: {
    width?: number
    height?: number
    bgColor?: string
    alt?: string
    colorResolver?: (token: string) => string
    pad?: number
  },
): string {
  const pad = opts?.pad ?? 24
  let minX = 0
  let minY = 0
  let width = opts?.width ?? 720
  let height = opts?.height ?? 320

  if (strokes.length > 0 && (opts?.width === undefined || opts?.height === undefined)) {
    let gx1 = Infinity
    let gy1 = Infinity
    let gx2 = -Infinity
    let gy2 = -Infinity
    for (const s of strokes) {
      const b = strokeBounds(decodeStrokePoints(s.pts), s.size * 2)
      if (b.minX < gx1) gx1 = b.minX
      if (b.minY < gy1) gy1 = b.minY
      if (b.maxX > gx2) gx2 = b.maxX
      if (b.maxY > gy2) gy2 = b.maxY
    }
    if (Number.isFinite(gx1)) {
      minX = gx1 - pad
      minY = gy1 - pad
      width = opts?.width ?? Math.max(120, Math.ceil(gx2 - gx1 + pad * 2))
      height = opts?.height ?? Math.max(100, Math.ceil(gy2 - gy1 + pad * 2))
    }
  }

  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" role="img"${opts?.alt ? ` aria-label="${escapeXml(opts.alt)}"` : ''}>`,
  ]
  if (opts?.alt) lines.push(`<title>${escapeXml(opts.alt)}</title>`)
  if (opts?.bgColor && opts.bgColor !== 'transparent') {
    lines.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${escapeXml(opts.bgColor)}" />`)
  }
  for (const s of strokes) {
    const rendered = getCachedStrokeRender(s)
    if (!rendered.path) continue
    const color = escapeXml(opts?.colorResolver ? opts.colorResolver(s.color) : rendered.style.colorCss)
    if (rendered.style.mode === 'fill') {
      lines.push(
        `<path d="${rendered.path}" fill="${color}" fill-opacity="${rendered.style.opacity.toFixed(2)}" />`,
      )
    } else {
      const blend = rendered.style.mixBlendMode ? ` style="mix-blend-mode:${rendered.style.mixBlendMode}"` : ''
      lines.push(
        `<path d="${rendered.path}" fill="none" stroke="${color}" stroke-width="${rendered.style.strokeWidth.toFixed(1)}" stroke-linecap="${rendered.style.strokeLinecap ?? 'round'}" stroke-linejoin="${rendered.style.strokeLinejoin ?? 'round'}" stroke-opacity="${rendered.style.opacity.toFixed(2)}"${blend} />`,
      )
    }
  }
  lines.push('</svg>')
  return lines.join('\n')
}

export function drawingToSvg(
  drawing: { strokes: readonly StrokeRecord[]; width?: number; height?: number; bgColor?: string; alt?: string },
): string {
  return strokesToSvg(drawing.strokes, {
    width: drawing.width,
    height: drawing.height,
    bgColor: drawing.bgColor,
    alt: drawing.alt,
  })
}

export function pageStrokesToSvg(
  page: { strokes: readonly StrokeRecord[]; width?: number; height?: number; bgColor?: string; title?: string },
): string {
  return strokesToSvg(page.strokes, {
    width: page.width,
    height: page.height,
    bgColor: page.bgColor,
    alt: page.title,
  })
}

/** Resolves CSS token variable into a concrete hex/rgb color using computed styles for standalone SVG/PNG export. */
export function resolveCssColorForExport(token: string, element?: HTMLElement | null): string {
  if (typeof window === 'undefined' || typeof getComputedStyle === 'undefined') {
    return '#121c1b'
  }
  const host = element ?? document.documentElement
  const rawVar = resolveInkCss(token)
  const match = /var\((--[^,)]+)(?:,\s*([^)]+))?\)/.exec(rawVar)
  if (!match) return rawVar
  const varName = match[1]
  if (!varName) return rawVar
  const val = getComputedStyle(host).getPropertyValue(varName).trim()
  return val || match[2]?.trim() || '#121c1b'
}
