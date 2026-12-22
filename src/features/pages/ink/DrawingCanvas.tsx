import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import type { StrokeRecord, StrokeTool } from '../annotations/schema'
import type { CanvasTool } from './DrawingToolbar'
import { hitTestStrokes, strokesInLasso } from './hitTest'
import {
  canvasTouchAction,
  createPalmRejectionState,
  decidePointerAction,
  releasePointer,
} from './palmRejection'
import {
  buildArrowPoints,
  buildBracePoints,
  buildEllipsePoints,
  buildRectPoints,
  buildTrianglePoints,
  recognizeShape,
} from './shapeRecognize'
import {
  checkInkQuota,
  createStrokeRecord,
  strokeBounds,
  totalInkBytes,
  type StrokePoint,
} from './strokeCodec'
import {
  BITMAP_CACHE_THRESHOLD,
  buildStrokeOutlinePath,
  getCachedStrokeRender,
  renderStrokesToCanvas,
  resolveCssColorForExport,
  strokesToSvg,
  styleForTool,
} from './strokeRender'

export interface DrawingCanvasHandle {
  exportSvg: (filename?: string) => void
  exportPng: (filename?: string) => void
  getSelectedIds: () => string[]
  clearSelection: () => void
}

interface DrawingCanvasProps {
  strokes: StrokeRecord[]
  tool: CanvasTool
  color: string
  size: number
  snapShapes: boolean
  stylusOnly?: boolean
  canEdit: boolean
  width: number
  height: number
  zoom?: number
  background?: 'transparent' | 'paper' | 'grid'
  alt?: string
  totalPageInkBytes?: number
  onAddStroke: (stroke: StrokeRecord) => void
  onDeleteStrokes: (ids: string[]) => void
  onStylusDetected?: () => void
  className?: string
}

const SHAPE_TOOLS = new Set<CanvasTool>(['line', 'arrow', 'rect', 'ellipse', 'triangle', 'brace'])
const SNAP_HOLD_MS = 600

export const DrawingCanvas = forwardRef<DrawingCanvasHandle, DrawingCanvasProps>(function DrawingCanvas(
  {
    strokes,
    tool,
    color,
    size,
    snapShapes,
    stylusOnly = false,
    canEdit,
    width,
    height,
    zoom = 1,
    background = 'transparent',
    alt,
    totalPageInkBytes,
    onAddStroke,
    onDeleteStrokes,
    onStylusDetected,
    className,
  },
  ref,
) {
  const { t } = useTranslation()
  const hostRef = useRef<HTMLDivElement>(null)
  const bitmapRef = useRef<HTMLCanvasElement>(null)

  const palmRef = useRef(createPalmRejectionState(stylusOnly))
  const [palmTouchAction, setPalmTouchAction] = useState<'none' | 'pan-x pan-y pinch-zoom'>('none')
  const [draftPoints, setDraftPoints] = useState<StrokePoint[]>([])
  const [snappedPreview, setSnappedPreview] = useState<StrokePoint[] | null>(null)
  const [lassoPoints, setLassoPoints] = useState<StrokePoint[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const draftRef = useRef<StrokePoint[]>([])
  const activeShapeStartRef = useRef<StrokePoint | null>(null)
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rafRef = useRef<number | null>(null)
  const penNotifiedRef = useRef(false)
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())

  useEffect(() => {
    palmRef.current = { ...palmRef.current, stylusOnly }
    setPalmTouchAction(canvasTouchAction(palmRef.current, canEdit && tool !== 'hand'))
  }, [stylusOnly, canEdit, tool])

  const fallbackBytes = useMemo(() => totalInkBytes(strokes), [strokes])
  const bytesUsed = totalPageInkBytes ?? fallbackBytes
  const quotaStatus = checkInkQuota(bytesUsed)
  const useBitmapCache = strokes.length >= BITMAP_CACHE_THRESHOLD

  // Render committed strokes to 2D bitmap cache when count exceeds ~1,500 strokes.
  useEffect(() => {
    if (!useBitmapCache || !bitmapRef.current) return
    const canvas = bitmapRef.current
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.max(1, Math.floor(width * dpr))
    canvas.height = Math.max(1, Math.floor(height * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    renderStrokesToCanvas(ctx, strokes, width, height, {
      colorResolver: (tok) => resolveCssColorForExport(tok, hostRef.current),
    })
  }, [useBitmapCache, strokes, width, height])

  const triggerDownload = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      exportSvg: (filename = 'drawing.svg') => {
        const bgColor = background === 'transparent' ? 'transparent' : '#ffffff'
        const svg = strokesToSvg(strokes, {
          width,
          height,
          bgColor,
          alt,
          colorResolver: (tok) => resolveCssColorForExport(tok, hostRef.current),
        })
        triggerDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), filename)
      },
      exportPng: (filename = 'drawing.png') => {
        const canvas = document.createElement('canvas')
        const scale = 2
        canvas.width = Math.max(1, Math.floor(width * scale))
        canvas.height = Math.max(1, Math.floor(height * scale))
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.scale(scale, scale)
        renderStrokesToCanvas(ctx, strokes, width, height, {
          background: background === 'transparent' ? 'transparent' : '#ffffff',
          colorResolver: (tok) => resolveCssColorForExport(tok, hostRef.current),
        })
        canvas.toBlob((blob) => {
          if (blob) triggerDownload(blob, filename)
        }, 'image/png')
      },
      getSelectedIds: () => selectedIds,
      clearSelection: () => setSelectedIds([]),
    }),
    [strokes, width, height, background, alt, selectedIds, triggerDownload],
  )

  const clearSnapTimer = () => {
    if (snapTimerRef.current) {
      clearTimeout(snapTimerRef.current)
      snapTimerRef.current = null
    }
  }

  const scheduleDraftFlush = useCallback(() => {
    if (rafRef.current !== null) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      setDraftPoints([...draftRef.current])
    })
  }, [])

  useEffect(() => {
    return () => {
      clearSnapTimer()
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const toCanvasPoint = (clientX: number, clientY: number, pressure: number): StrokePoint => {
    const rect = hostRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0, p: 0.5 }
    return {
      x: (clientX - rect.left) / Math.max(0.25, zoom),
      y: (clientY - rect.top) / Math.max(0.25, zoom),
      p: pressure > 0 ? pressure : 0.5,
    }
  }

  const buildShapeFor = (kind: CanvasTool, start: StrokePoint, end: StrokePoint, shift: boolean): StrokePoint[] => {
    let tx = end.x
    let ty = end.y
    if (shift && (kind === 'line' || kind === 'arrow')) {
      const dx = end.x - start.x
      const dy = end.y - start.y
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
      const len = Math.hypot(dx, dy)
      tx = start.x + Math.cos(angle) * len
      ty = start.y + Math.sin(angle) * len
    }
    if (kind === 'rect') return buildRectPoints(start.x, start.y, tx, ty, start.p)
    if (kind === 'ellipse') {
      const cx = (start.x + tx) / 2
      const cy = (start.y + ty) / 2
      const rx = Math.abs(tx - start.x) / 2
      const ry = Math.abs(ty - start.y) / 2
      return buildEllipsePoints(cx, cy, shift ? Math.max(rx, ry) : rx, shift ? Math.max(rx, ry) : ry, start.p)
    }
    if (kind === 'arrow') return buildArrowPoints(start, { x: tx, y: ty, p: end.p }, start.p)
    if (kind === 'triangle') {
      const top = { x: (start.x + tx) / 2, y: Math.min(start.y, ty), p: start.p }
      const bl = { x: Math.min(start.x, tx), y: Math.max(start.y, ty), p: start.p }
      const br = { x: Math.max(start.x, tx), y: Math.max(start.y, ty), p: start.p }
      return buildTrianglePoints(top, br, bl, start.p)
    }
    if (kind === 'brace') return buildBracePoints(start.x, start.y, tx, ty, start.p)
    return [start, { x: tx, y: ty, p: end.p }]
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (activePointersRef.current.size > 1) return

    const decision = decidePointerAction(
      palmRef.current,
      { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary },
      canEdit && tool !== 'hand',
    )
    palmRef.current = decision.nextState
    setPalmTouchAction(canvasTouchAction(palmRef.current, canEdit && tool !== 'hand'))

    if (e.pointerType === 'pen' && !penNotifiedRef.current) {
      penNotifiedRef.current = true
      onStylusDetected?.()
    }

    if (!decision.allowDraw || quotaStatus === 'blocked') return
    e.preventDefault()
    e.stopPropagation()

    const pt = toCanvasPoint(e.clientX, e.clientY, e.pressure)
    if (tool === 'eraser') {
      const hits = hitTestStrokes(strokes, pt.x, pt.y, { zoom })
      const top = hits[0]
      if (top) onDeleteStrokes([top])
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (tool === 'lasso') {
      setLassoPoints([pt])
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    setSelectedIds([])
    setSnappedPreview(null)
    if (SHAPE_TOOLS.has(tool)) {
      activeShapeStartRef.current = pt
      draftRef.current = [pt, pt]
      setDraftPoints([pt, pt])
    } else {
      draftRef.current = [pt]
      setDraftPoints([pt])
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    if (palmRef.current.activePointerId !== e.pointerId) return

    const native = e.nativeEvent as PointerEvent
    const events = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [native]

    if (tool === 'eraser') {
      for (const ev of events) {
        const pt = toCanvasPoint(ev.clientX, ev.clientY, ev.pressure)
        const hits = hitTestStrokes(strokes, pt.x, pt.y, { zoom })
        const top = hits[0]
        if (top) onDeleteStrokes([top])
      }
      return
    }
    if (tool === 'lasso') {
      const pt = toCanvasPoint(e.clientX, e.clientY, e.pressure)
      setLassoPoints((prev) => [...prev, pt])
      return
    }
    if (SHAPE_TOOLS.has(tool) && activeShapeStartRef.current) {
      const end = toCanvasPoint(e.clientX, e.clientY, e.pressure)
      draftRef.current = buildShapeFor(tool, activeShapeStartRef.current, end, e.shiftKey)
      scheduleDraftFlush()
      return
    }

    for (const ev of events) {
      draftRef.current.push(toCanvasPoint(ev.clientX, ev.clientY, ev.pressure))
    }
    scheduleDraftFlush()

    // Hold 0.6s at end of stroke to preview snapped clean shape.
    clearSnapTimer()
    if (snapShapes && !e.altKey && (tool === 'pen' || tool === 'pencil' || tool === 'marker')) {
      snapTimerRef.current = setTimeout(() => {
        const rec = recognizeShape(draftRef.current)
        if (rec) setSnappedPreview(rec.points)
      }, SNAP_HOLD_MS)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId)
    clearSnapTimer()
    if (palmRef.current.activePointerId !== e.pointerId) return
    palmRef.current = releasePointer(palmRef.current, e.pointerId)

    if (tool === 'lasso') {
      if (lassoPoints.length >= 3) {
        setSelectedIds(strokesInLasso(strokes, lassoPoints))
      } else {
        setSelectedIds([])
      }
      setLassoPoints([])
      return
    }
    if (tool === 'eraser') return

    const pts = draftRef.current
    draftRef.current = []
    setDraftPoints([])
    const preview = snappedPreview
    setSnappedPreview(null)
    activeShapeStartRef.current = null

    if (pts.length < 2) return
    if (quotaStatus === 'blocked') return

    let finalPts = pts
    let finalTool: StrokeTool = (
      tool === 'highlighter' || tool === 'pencil' || tool === 'marker' || SHAPE_TOOLS.has(tool)
        ? tool
        : 'pen'
    ) as StrokeTool

    if (preview) {
      finalPts = preview
      const rec = recognizeShape(pts)
      if (rec) finalTool = rec.kind
    } else if (snapShapes && e.shiftKey && !SHAPE_TOOLS.has(tool)) {
      const rec = recognizeShape(pts)
      if (rec) {
        finalPts = rec.points
        finalTool = rec.kind
      }
    }

    onAddStroke(
      createStrokeRecord({
        tool: finalTool,
        color,
        size,
        points: finalPts,
        simplify: !SHAPE_TOOLS.has(finalTool),
      }),
    )
  }

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const draftToolForStyle: StrokeTool = (
    tool === 'highlighter' || tool === 'pencil' || tool === 'marker' || SHAPE_TOOLS.has(tool)
      ? tool
      : 'pen'
  ) as StrokeTool
  const activeDraftPts = snappedPreview ?? draftPoints
  const activeDraftPath =
    activeDraftPts.length > 1
      ? buildStrokeOutlinePath(activeDraftPts, draftToolForStyle, size, Boolean(snappedPreview))
      : ''
  const activeDraftStyle = styleForTool(draftToolForStyle, color, size)

  const bgClass =
    background === 'grid'
      ? 'mynota-drawing-bg-grid'
      : background === 'paper'
        ? 'mynota-drawing-bg-paper'
        : 'bg-transparent'

  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={alt || t('pages.ink.canvasLabel')}
      className={cn(
        'mynota-drawing-canvas relative overflow-hidden select-none',
        bgClass,
        canEdit && tool !== 'hand' ? (tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair') : 'cursor-default',
        className,
      )}
      style={{ width, height, touchAction: palmTouchAction }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {useBitmapCache && (
        <canvas
          ref={bitmapRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        />
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        {!useBitmapCache &&
          strokes.map((s) => {
            const rendered = getCachedStrokeRender(s)
            if (!rendered.path) return null
            const isSel = selectedSet.has(s.id)
            const b = isSel ? strokeBounds(rendered.points, s.size + 4) : null
            return (
              <g key={s.id}>
                {rendered.style.mode === 'fill' ? (
                  <path
                    d={rendered.path}
                    fill={rendered.style.colorCss}
                    fillOpacity={rendered.style.opacity}
                  />
                ) : (
                  <path
                    d={rendered.path}
                    fill="none"
                    stroke={rendered.style.colorCss}
                    strokeWidth={rendered.style.strokeWidth}
                    strokeLinecap={rendered.style.strokeLinecap}
                    strokeLinejoin={rendered.style.strokeLinejoin}
                    strokeOpacity={rendered.style.opacity}
                    style={
                      rendered.style.mixBlendMode
                        ? { mixBlendMode: rendered.style.mixBlendMode }
                        : undefined
                    }
                  />
                )}
                {b && (
                  <rect
                    x={b.minX}
                    y={b.minY}
                    width={b.width}
                    height={b.height}
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                  />
                )}
              </g>
            )
          })}

        {activeDraftPath &&
          (activeDraftStyle.mode === 'fill' ? (
            <path
              d={activeDraftPath}
              fill={activeDraftStyle.colorCss}
              fillOpacity={activeDraftStyle.opacity}
            />
          ) : (
            <path
              d={activeDraftPath}
              fill="none"
              stroke={activeDraftStyle.colorCss}
              strokeWidth={activeDraftStyle.strokeWidth}
              strokeLinecap={activeDraftStyle.strokeLinecap}
              strokeLinejoin={activeDraftStyle.strokeLinejoin}
              strokeOpacity={activeDraftStyle.opacity}
              style={
                activeDraftStyle.mixBlendMode
                  ? { mixBlendMode: activeDraftStyle.mixBlendMode }
                  : undefined
              }
            />
          ))}

        {lassoPoints.length > 1 && (
          <polyline
            points={lassoPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="color-mix(in srgb, var(--brand) 12%, transparent)"
            stroke="var(--brand)"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
        )}
      </svg>

      {selectedIds.length > 0 && canEdit && (
        <div
          className="mynota-print-hide absolute end-2 top-2 z-[var(--z-panel,20)] flex items-center gap-1 rounded-neo border-2 border-line bg-surface-overlay px-2 py-1 text-xs font-bold neo-shadow"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span>{t('pages.ink.selectedCount', { count: selectedIds.length })}</span>
          <button
            type="button"
            onClick={() => {
              onDeleteStrokes(selectedIds)
              setSelectedIds([])
            }}
            className="cursor-pointer rounded bg-danger-soft px-1.5 py-0.5 text-danger hover:underline"
          >
            {t('ws.delete')}
          </button>
        </div>
      )}

      {quotaStatus !== 'ok' && (
        <div
          role="alert"
          className={cn(
            'mynota-print-hide absolute inset-x-2 bottom-2 z-[var(--z-panel,20)] flex items-center gap-2 rounded-neo border-2 px-3 py-1.5 text-xs font-bold',
            quotaStatus === 'blocked'
              ? 'border-danger bg-danger-soft text-danger'
              : 'border-warning bg-warning-soft text-ink',
          )}
        >
          <AlertTriangle size={14} aria-hidden />
          <span>
            {quotaStatus === 'blocked'
              ? t('pages.ink.quotaBlocked')
              : t('pages.ink.quotaWarn')}
          </span>
        </div>
      )}
    </div>
  )
})
