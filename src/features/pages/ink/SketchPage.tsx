import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Minus, Palette, Plus, Printer, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { Button } from '@/components/ui'
import { usePreferences } from '@/features/settings/preferencesStore'
import { cn } from '@/lib/cn'
import type { PageRow, PageSettings } from '@/lib/database.types'
import { PageUndoCoordinator } from '../annotations/annUndo'
import type { StrokeRecord } from '../annotations/schema'
import { normalizeNotebookSettings } from '../notebook/settings'
import { readToolbarDock, writeToolbarDock, type ToolbarDock } from '../layoutPrefs'
import { DrawingCanvas, type DrawingCanvasHandle } from './DrawingCanvas'
import { DrawingToolbar, type CanvasTool } from './DrawingToolbar'
import {
  appendSketchStroke,
  deleteSketchStrokes,
  getSketchStrokesArray,
  readSketchStrokes,
  totalPageDocInkBytes,
} from './inkDoc'
import { pageStrokesToSvg, renderStrokesToCanvas, resolveCssColorForExport } from './strokeRender'

const SHEET_W = 794
const SHEET_H = 1123 // A4 proportion
const INFINITE_W = 2400
const INFINITE_H = 1800

const SKETCH_ZOOM_MIN = 25
const SKETCH_ZOOM_MAX = 400

interface SketchPageProps {
  page: PageRow
  title: string
  yDoc: Y.Doc | null
  canEdit: boolean
  onTitleChange: (next: string) => void
  onTitleBlur: () => void
  onUpdateSettings: (patch: Partial<PageSettings>) => void
  onOpenStyle?: () => void
}

export function SketchPage({
  page,
  title,
  yDoc,
  canEdit,
  onTitleChange,
  onTitleBlur,
  onUpdateSettings,
  onOpenStyle,
}: SketchPageProps) {
  const { t } = useTranslation()
  const canvasRef = useRef<DrawingCanvasHandle>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const undoRef = useRef<PageUndoCoordinator | null>(null)

  const prefStylusOnly = usePreferences((s) => s.stylusOnly)
  const prefSnapShapes = usePreferences((s) => s.snapShapes)
  const prefPenSize = usePreferences((s) => s.defaultPenSize)

  const nb = normalizeNotebookSettings(page.settings)
  const canvasMode = nb.canvas === 'infinite' ? 'infinite' : 'paged'
  const pageCount = Math.max(1, Math.min(20, nb.pageCount ?? 1))

  const [strokes, setStrokes] = useState<StrokeRecord[]>([])
  const [totalBytes, setTotalBytes] = useState(0)
  const [undoState, setUndoState] = useState({ canUndo: false, canRedo: false })
  const [tool, setTool] = useState<CanvasTool>('pen')
  const [color, setColor] = useState('palette')
  const [size, setSize] = useState<number>(prefPenSize)
  const [snapShapes, setSnapShapes] = useState<boolean>(prefSnapShapes)
  const [zoom, setZoom] = useState(100)
  const [collapsed, setCollapsed] = useState(false)
  const [dock, setDock] = useState<ToolbarDock>(() => readToolbarDock())
  const [spacePan, setSpacePan] = useState(false)
  const panDragRef = useRef<{ x: number; y: number; sl: number; st: number } | null>(null)

  const handleDockChange = (next: ToolbarDock) => {
    setDock(next)
    writeToolbarDock(next)
  }

  useEffect(() => {
    if (!yDoc) return
    const coord = new PageUndoCoordinator(yDoc, {
      onTextUndo: () => false,
      onTextRedo: () => false,
    })
    undoRef.current = coord
    const sync = () => {
      setStrokes(readSketchStrokes(yDoc))
      setTotalBytes(totalPageDocInkBytes(yDoc))
      setUndoState({ canUndo: coord.canUndo, canRedo: coord.canRedo })
    }
    const arr = getSketchStrokesArray(yDoc)
    sync()
    arr.observe(sync)
    return () => {
      arr.unobserve(sync)
      coord.destroy()
      if (undoRef.current === coord) undoRef.current = null
    }
  }, [yDoc])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.code === 'Space') setSpacePan(true)
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        const c = undoRef.current
        if (!c) return
        if (e.shiftKey) c.redo()
        else c.undo()
        setUndoState({ canUndo: c.canUndo, canRedo: c.canRedo })
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePan(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  const totalHeight = canvasMode === 'infinite' ? INFINITE_H : SHEET_H * pageCount
  const totalWidth = canvasMode === 'infinite' ? INFINITE_W : SHEET_W
  const effectiveTool: CanvasTool = spacePan ? 'hand' : tool

  const handleAddStroke = (stroke: StrokeRecord) => {
    if (!canEdit) return
    if (yDoc) appendSketchStroke(yDoc, stroke)
    else setStrokes((prev) => [...prev, stroke])
  }

  const handleDeleteStrokes = (ids: string[]) => {
    if (!canEdit || !ids.length) return
    const set = new Set(ids)
    if (yDoc) deleteSketchStrokes(yDoc, set)
    else setStrokes((prev) => prev.filter((s) => !set.has(s.id)))
  }

  const handleExportSvg = () => {
    const svg = pageStrokesToSvg({
      strokes,
      width: totalWidth,
      height: totalHeight,
      bgColor: '#ffffff',
      title: title || t('pages.ink.sketchTitle'),
    })
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(title || 'sketch').replace(/\s+/g, '-')}.svg`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const handleExportPng = () => {
    const canvas = document.createElement('canvas')
    const scale = canvasMode === 'infinite' ? 1 : 2
    canvas.width = totalWidth * scale
    canvas.height = totalHeight * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(scale, scale)
    renderStrokesToCanvas(ctx, strokes, totalWidth, totalHeight, {
      background: '#ffffff',
      colorResolver: (tok) => resolveCssColorForExport(tok, scrollerRef.current),
    })
    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${(title || 'sketch').replace(/\s+/g, '-')}.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    }, 'image/png')
  }

  const paperClass = useMemo(() => {
    return nb.paper === 'blank' ? 'blank' : nb.paper
  }, [nb.paper])

  const startPan = (e: React.PointerEvent<HTMLDivElement>) => {
    if (effectiveTool !== 'hand' || !scrollerRef.current) return
    panDragRef.current = {
      x: e.clientX,
      y: e.clientY,
      sl: scrollerRef.current.scrollLeft,
      st: scrollerRef.current.scrollTop,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const movePan = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = panDragRef.current
    if (!d || !scrollerRef.current) return
    scrollerRef.current.scrollLeft = d.sl - (e.clientX - d.x)
    scrollerRef.current.scrollTop = d.st - (e.clientY - d.y)
  }

  const endPan = () => {
    panDragRef.current = null
  }

  const zoomScale = zoom / 100

  return (
    <div
      className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden"
      data-nb-palette={nb.palette}
    >
      {/* Row 1: Compact canvas header */}
      <div className="mynota-print-hide z-[var(--z-sticky,10)] flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-surface px-4 py-2 text-xs">
        <input
          type="text"
          dir="auto"
          readOnly={!canEdit}
          value={title}
          placeholder={t('pages.ink.sketchTitle')}
          aria-label={t('pages.titleLabel')}
          onChange={(e) => onTitleChange(e.target.value)}
          onBlur={onTitleBlur}
          className="min-w-0 flex-1 bg-transparent text-base font-bold text-ink focus:outline-none sm:max-w-xs"
        />

        <div className="flex flex-wrap items-center gap-1.5">
          {canEdit && onOpenStyle && (
            <button
              type="button"
              onClick={onOpenStyle}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-neo border border-line-soft px-2 font-bold hover:border-line"
            >
              <Palette size={14} aria-hidden />
              {t('pages.style.title')}
            </button>
          )}
          {canEdit && (
            <select
              aria-label={t('pages.ink.canvasMode')}
              value={canvasMode}
              onChange={(e) =>
                onUpdateSettings({ canvas: e.target.value === 'infinite' ? 'infinite' : 'paged' })
              }
              className="h-8 cursor-pointer rounded-neo border-2 border-line-soft bg-paper px-2 text-xs font-bold"
            >
              <option value="paged">{t('pages.ink.modes.paged')}</option>
              <option value="infinite">{t('pages.ink.modes.infinite')}</option>
            </select>
          )}

          {canEdit && canvasMode === 'paged' && (
            <div className="inline-flex items-center gap-1 rounded-neo border-2 border-line-soft bg-paper px-1.5 py-0.5">
              <span className="font-bold text-ink-muted">
                {t('pages.ink.pageCount', { count: pageCount })}
              </span>
              <button
                type="button"
                aria-label={t('pages.ink.addSheet')}
                onClick={() => onUpdateSettings({ pageCount: Math.min(20, pageCount + 1) })}
                className="inline-flex size-6 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken"
              >
                <Plus size={12} aria-hidden />
              </button>
              {pageCount > 1 && (
                <button
                  type="button"
                  aria-label={t('pages.ink.removeSheet')}
                  onClick={() => onUpdateSettings({ pageCount: Math.max(1, pageCount - 1) })}
                  className="inline-flex size-6 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken"
                >
                  <Trash2 size={12} aria-hidden />
                </button>
              )}
            </div>
          )}

          <div className="inline-flex items-center rounded-neo border-2 border-line-soft bg-paper">
            <button
              type="button"
              disabled={zoom <= SKETCH_ZOOM_MIN}
              onClick={() => setZoom((z) => Math.max(SKETCH_ZOOM_MIN, z - 25))}
              aria-label={t('pages.header.zoomOut')}
              className="inline-flex size-7 cursor-pointer items-center justify-center hover:bg-paper-sunken disabled:opacity-40"
            >
              <Minus size={12} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              className="px-1.5 font-mono text-[11px] font-bold tabular-nums"
            >
              {zoom}%
            </button>
            <button
              type="button"
              disabled={zoom >= SKETCH_ZOOM_MAX}
              onClick={() => setZoom((z) => Math.min(SKETCH_ZOOM_MAX, z + 25))}
              aria-label={t('pages.header.zoomIn')}
              className="inline-flex size-7 cursor-pointer items-center justify-center hover:bg-paper-sunken disabled:opacity-40"
            >
              <Plus size={12} aria-hidden />
            </button>
          </div>

          <Button size="sm" variant="secondary" icon={<Download size={13} aria-hidden />} onClick={handleExportSvg}>
            SVG
          </Button>
          <Button size="sm" variant="secondary" icon={<Printer size={13} aria-hidden />} onClick={() => window.print()}>
            {t('pages.header.print')}
          </Button>
        </div>
      </div>

      {/* Row 2: Canvas viewport (toolbar lives strictly inside this box) */}
      <div className="relative min-h-0 overflow-hidden">
        {canEdit && (
          <div
            className={cn(
              'mynota-print-hide pointer-events-none absolute z-[var(--z-toolbar,30)] flex',
              dock === 'top' && 'inset-x-3 top-3 justify-center',
              dock === 'bottom' && 'inset-x-3 bottom-3 justify-center',
              dock === 'start' && 'inset-y-3 start-3 items-center',
              dock === 'end' && 'inset-y-3 end-3 items-center',
            )}
          >
            <div className="pointer-events-auto max-h-full max-w-full">
              <DrawingToolbar
                tool={effectiveTool}
                color={color}
                size={size}
                snapShapes={snapShapes}
                collapsed={collapsed}
                dock={dock}
                onDockChange={handleDockChange}
                canUndo={undoState.canUndo}
                canRedo={undoState.canRedo}
                onToggleCollapse={() => setCollapsed((c) => !c)}
                onToolChange={setTool}
                onColorChange={setColor}
                onSizeChange={setSize}
                onToggleSnap={() => setSnapShapes((s) => !s)}
                onUndo={() => {
                  const c = undoRef.current
                  if (!c) return
                  c.undo()
                  setUndoState({ canUndo: c.canUndo, canRedo: c.canRedo })
                }}
                onRedo={() => {
                  const c = undoRef.current
                  if (!c) return
                  c.redo()
                  setUndoState({ canUndo: c.canUndo, canRedo: c.canRedo })
                }}
                onExportPng={handleExportPng}
                onExportSvg={handleExportSvg}
              />
            </div>
          </div>
        )}

        {/* Zoomable, pannable sketch surface */}
        <div
          ref={scrollerRef}
          className={cn(
            'mynota-nb-desk h-full w-full overflow-auto',
            dock === 'top' && 'px-6 pt-20 pb-8',
            dock === 'bottom' && 'px-6 pt-6 pb-24',
            dock === 'start' && 'ps-20 pe-6 py-6',
            dock === 'end' && 'ps-6 pe-20 py-6',
            effectiveTool === 'hand' && 'cursor-grab active:cursor-grabbing',
          )}
          onPointerDown={startPan}
          onPointerMove={movePan}
          onPointerUp={endPan}
          onPointerCancel={endPan}
        >
          <div
            className="mx-auto origin-top-left"
            style={{
              width: totalWidth * zoomScale,
              height: totalHeight * zoomScale,
            }}
          >
            <div
              className="mynota-sketch-surface relative overflow-hidden rounded-[10px] border border-line-soft shadow-md"
              data-nb-palette={nb.palette}
              data-nb-paper={paperClass}
              style={{
                width: totalWidth,
                height: totalHeight,
                transform: zoom !== 100 ? `scale(${zoomScale})` : undefined,
                transformOrigin: zoom !== 100 ? 'top left' : undefined,
                backgroundColor: 'var(--nb-paper, #fbfdfa)',
              }}
            >
              {/* SVG paper texture avoids Chromium tall-gradient tiling glitches */}
              {paperClass !== 'blank' && (
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <defs>
                    {(paperClass === 'ruled' || paperClass === 'margin' || paperClass === 'cornell') && (
                      <pattern
                        id={`sketch-paper-ruled-${page.id}`}
                        width="30"
                        height="30"
                        patternUnits="userSpaceOnUse"
                        patternTransform="translate(0,24)"
                      >
                        <line
                          x1="0"
                          y1="29.5"
                          x2="30"
                          y2="29.5"
                          stroke="var(--nb-line, #d4e8e1)"
                          strokeWidth="1"
                          shapeRendering="crispEdges"
                        />
                      </pattern>
                    )}
                    {paperClass === 'grid' && (
                      <pattern
                        id={`sketch-paper-grid-${page.id}`}
                        width="24"
                        height="24"
                        patternUnits="userSpaceOnUse"
                      >
                        <path
                          d="M 24 0 L 0 0 0 24"
                          fill="none"
                          stroke="var(--nb-line, #d4e8e1)"
                          strokeWidth="1"
                          shapeRendering="crispEdges"
                        />
                      </pattern>
                    )}
                    {paperClass === 'dot' && (
                      <pattern
                        id={`sketch-paper-dot-${page.id}`}
                        width="24"
                        height="24"
                        patternUnits="userSpaceOnUse"
                      >
                        <circle
                          cx="12"
                          cy="12"
                          r="1.15"
                          fill="color-mix(in srgb, var(--nb-ink, #121c1b) 22%, transparent)"
                        />
                      </pattern>
                    )}
                  </defs>
                  <rect width="100%" height="100%" fill="var(--nb-paper, #fbfdfa)" />
                  <rect
                    width="100%"
                    height="100%"
                    fill={
                      paperClass === 'grid'
                        ? `url(#sketch-paper-grid-${page.id})`
                        : paperClass === 'dot'
                          ? `url(#sketch-paper-dot-${page.id})`
                          : `url(#sketch-paper-ruled-${page.id})`
                    }
                  />
                </svg>
              )}
              {(paperClass === 'margin' || paperClass === 'cornell') && (
                <div
                  className="pointer-events-none absolute inset-y-0 start-14 w-[3px] border-s-[1.5px] border-e border-s-[var(--nb-margin,#e5989b)] border-e-[color-mix(in_srgb,var(--nb-margin,#e5989b)_45%,transparent)]"
                  aria-hidden="true"
                />
              )}
              {/* Visual page break lines when in paged mode */}
            {canvasMode === 'paged' &&
              Array.from({ length: pageCount }).map((_, idx) =>
                idx > 0 ? (
                  <div
                    key={idx}
                    className="mynota-sketch-page-break pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-line-soft"
                    style={{ top: idx * SHEET_H }}
                    aria-hidden="true"
                  />
                ) : null,
              )}

            <DrawingCanvas
              ref={canvasRef}
              strokes={strokes}
              tool={effectiveTool}
              color={color}
              size={size}
              snapShapes={snapShapes}
              stylusOnly={prefStylusOnly}
              canEdit={canEdit}
              width={totalWidth}
              height={totalHeight}
              zoom={zoomScale}
              background="transparent"
              alt={title || t('pages.ink.sketchTitle')}
              totalPageInkBytes={totalBytes}
              onAddStroke={handleAddStroke}
              onDeleteStrokes={handleDeleteStrokes}
            />
          </div>
        </div>
        </div>
      </div>
    </div>
  )
}
