import { useEffect, useRef, useState } from 'react'
import { mergeAttributes, Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Maximize2, Download, Trash2, PenTool } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { Dialog } from '@/components/ui'
import { cn } from '@/lib/cn'
import { usePreferences } from '@/features/settings/preferencesStore'
import type { StrokeRecord } from '../annotations/schema'
import { DrawingCanvas, type DrawingCanvasHandle } from './DrawingCanvas'
import { DrawingToolbar, type CanvasTool } from './DrawingToolbar'
import {
  appendDrawingStroke,
  deleteDrawingStrokes,
  getDrawingStrokesArray,
  readDrawingStrokes,
  totalPageDocInkBytes,
} from './inkDoc'

let activeDrawingYDocGetter: (() => Y.Doc | null) | null = null

export function setDrawingYDocGetter(fn: (() => Y.Doc | null) | null): void {
  activeDrawingYDocGetter = fn
}

export type DrawingBackground = 'transparent' | 'paper' | 'grid'

function DrawingNodeView({ node, updateAttributes, editor, deleteNode }: NodeViewProps) {
  const { t } = useTranslation()
  const canvasRef = useRef<DrawingCanvasHandle>(null)
  const fullCanvasRef = useRef<DrawingCanvasHandle>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  const prefStylusOnly = usePreferences((s) => s.stylusOnly)
  const prefSnapShapes = usePreferences((s) => s.snapShapes)
  const prefPenSize = usePreferences((s) => s.defaultPenSize)

  const drawingId = typeof node.attrs.id === 'string' && node.attrs.id ? node.attrs.id : 'default'
  const height = Math.max(120, Math.min(900, Number(node.attrs.height) || 260))
  const bg = (
    node.attrs.bg === 'paper' || node.attrs.bg === 'grid' ? node.attrs.bg : 'transparent'
  ) as DrawingBackground
  const alt = typeof node.attrs.alt === 'string' ? node.attrs.alt : ''

  const [strokes, setStrokes] = useState<StrokeRecord[]>([])
  const [totalBytes, setTotalBytes] = useState(0)
  const [width, setWidth] = useState(660)
  const [tool, setTool] = useState<CanvasTool>('pen')
  const [color, setColor] = useState('palette')
  const [size, setSize] = useState<number>(prefPenSize)
  const [snapShapes, setSnapShapes] = useState<boolean>(prefSnapShapes)
  const [active, setActive] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)

  const canEdit = editor.isEditable
  const yDoc = activeDrawingYDocGetter?.() ?? null

  useEffect(() => {
    if (!yDoc) return
    const sync = () => {
      setStrokes(readDrawingStrokes(yDoc, drawingId))
      setTotalBytes(totalPageDocInkBytes(yDoc))
    }
    const arr = getDrawingStrokesArray(yDoc, drawingId)
    sync()
    arr.observe(sync)
    return () => arr.unobserve(sync)
  }, [yDoc, drawingId])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const updateWidth = () => {
      const next = Math.max(240, Math.floor(el.clientWidth))
      setWidth(next)
    }
    updateWidth()
    const ro = new ResizeObserver(updateWidth)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const handleAddStroke = (stroke: StrokeRecord) => {
    if (!canEdit) return
    if (yDoc) {
      appendDrawingStroke(yDoc, drawingId, stroke)
    } else {
      setStrokes((prev) => [...prev, stroke])
    }
  }

  const handleDeleteStrokes = (ids: string[]) => {
    if (!canEdit || !ids.length) return
    const set = new Set(ids)
    if (yDoc) {
      deleteDrawingStrokes(yDoc, drawingId, set)
    } else {
      setStrokes((prev) => prev.filter((s) => !set.has(s.id)))
    }
  }

  const startResize = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!canEdit) return
    e.preventDefault()
    e.stopPropagation()
    const startY = e.clientY
    const startH = height
    const onMove = (mv: PointerEvent) => {
      const nextH = Math.max(120, Math.min(900, Math.round(startH + (mv.clientY - startY))))
      updateAttributes({ height: nextH })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <NodeViewWrapper
      className={cn(
        'mynota-drawing-block group relative my-4 rounded-neo-lg border-2 border-line-subtle bg-transparent',
        active && 'border-[var(--nb-a,#0f766e)]',
      )}
      data-drawing-id={drawingId}
      onClick={() => setActive(true)}
    >
      {/* Subtle header bar */}
      <div
        contentEditable={false}
        className="mynota-print-hide flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-paper/60 px-2.5 py-1.5 text-xs"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <PenTool size={13} aria-hidden className="text-[var(--nb-a,#0f766e)]" />
          {canEdit ? (
            <input
              type="text"
              dir="auto"
              value={alt}
              placeholder={t('pages.ink.altPlaceholder')}
              aria-label={t('pages.ink.altLabel')}
              onChange={(e) => updateAttributes({ alt: e.target.value.slice(0, 140) })}
              className="w-40 bg-transparent text-xs font-semibold text-ink placeholder:text-ink-faint focus:outline-none sm:w-56"
            />
          ) : (
            <span dir="auto" className="truncate font-semibold text-ink-muted">
              {alt || t('pages.ink.drawingTitle')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {canEdit && (
            <select
              aria-label={t('pages.ink.background')}
              value={bg}
              onChange={(e) => updateAttributes({ bg: e.target.value as DrawingBackground })}
              className="h-6 cursor-pointer rounded border border-line-soft bg-surface px-1 text-[11px] font-bold"
            >
              <option value="transparent">{t('pages.ink.bgs.transparent')}</option>
              <option value="paper">{t('pages.ink.bgs.paper')}</option>
              <option value="grid">{t('pages.ink.bgs.grid')}</option>
            </select>
          )}
          <button
            type="button"
            title={t('pages.ink.exportSvg')}
            aria-label={t('pages.ink.exportSvg')}
            onClick={() => canvasRef.current?.exportSvg(`drawing-${drawingId.slice(0, 6)}.svg`)}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <Download size={13} aria-hidden />
          </button>
          <button
            type="button"
            title={t('pages.ink.fullscreen')}
            aria-label={t('pages.ink.fullscreen')}
            onClick={() => setFullscreen(true)}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <Maximize2 size={13} aria-hidden />
          </button>
          {canEdit && (
            <button
              type="button"
              title={t('ws.delete')}
              aria-label={t('ws.delete')}
              onClick={() => deleteNode()}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-danger hover:bg-danger-soft"
            >
              <Trash2 size={13} aria-hidden />
            </button>
          )}
        </div>
      </div>

      {canEdit && active && (
        <div contentEditable={false} className="mynota-print-hide border-b border-line-subtle bg-paper/40 p-1.5">
          <DrawingToolbar
            tool={tool}
            color={color}
            size={size}
            snapShapes={snapShapes}
            onToolChange={setTool}
            onColorChange={setColor}
            onSizeChange={setSize}
            onToggleSnap={() => setSnapShapes((s) => !s)}
            onExportPng={() => canvasRef.current?.exportPng(`drawing-${drawingId.slice(0, 6)}.png`)}
            onExportSvg={() => canvasRef.current?.exportSvg(`drawing-${drawingId.slice(0, 6)}.svg`)}
          />
        </div>
      )}

      <div ref={wrapRef} contentEditable={false} className="w-full overflow-hidden rounded-b-neo-lg">
        <DrawingCanvas
          ref={canvasRef}
          strokes={strokes}
          tool={tool}
          color={color}
          size={size}
          snapShapes={snapShapes}
          stylusOnly={prefStylusOnly}
          canEdit={canEdit}
          width={width}
          height={height}
          background={bg}
          alt={alt}
          totalPageInkBytes={totalBytes}
          onAddStroke={handleAddStroke}
          onDeleteStrokes={handleDeleteStrokes}
        />
      </div>

      {canEdit && (
        <button
          type="button"
          contentEditable={false}
          aria-label={t('pages.ink.resizeHeight')}
          onPointerDown={startResize}
          className="mynota-print-hide flex h-3 w-full cursor-ns-resize items-center justify-center rounded-b-neo-lg bg-transparent opacity-0 transition-opacity hover:bg-paper-sunken/70 group-hover:opacity-100"
        >
          <span className="h-1 w-10 rounded-full bg-line-soft" aria-hidden />
        </button>
      )}

      <Dialog
        open={fullscreen}
        onClose={() => setFullscreen(false)}
        title={alt || t('pages.ink.drawingTitle')}
        className="max-w-5xl"
      >
        <div className="space-y-3">
          {canEdit && (
            <DrawingToolbar
              tool={tool}
              color={color}
              size={size}
              snapShapes={snapShapes}
              onToolChange={setTool}
              onColorChange={setColor}
              onSizeChange={setSize}
              onToggleSnap={() => setSnapShapes((s) => !s)}
              onExportPng={() => fullCanvasRef.current?.exportPng(`drawing-${drawingId.slice(0, 6)}.png`)}
              onExportSvg={() => fullCanvasRef.current?.exportSvg(`drawing-${drawingId.slice(0, 6)}.svg`)}
            />
          )}
          <div className="overflow-auto rounded-neo border-2 border-line bg-surface">
            <DrawingCanvas
              ref={fullCanvasRef}
              strokes={strokes}
              tool={tool}
              color={color}
              size={size}
              snapShapes={snapShapes}
              stylusOnly={prefStylusOnly}
              canEdit={canEdit}
              width={920}
              height={540}
              background={bg}
              alt={alt}
              totalPageInkBytes={totalBytes}
              onAddStroke={handleAddStroke}
              onDeleteStrokes={handleDeleteStrokes}
            />
          </div>
        </div>
      </Dialog>
    </NodeViewWrapper>
  )
}

export const DrawingNode = Node.create({
  name: 'drawing',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-drawing-id'),
        renderHTML: (attrs) => (attrs.id ? { 'data-drawing-id': String(attrs.id) } : {}),
      },
      height: {
        default: 260,
        parseHTML: (el) => Number(el.getAttribute('data-height')) || 260,
        renderHTML: (attrs) => ({ 'data-height': String(attrs.height ?? 260) }),
      },
      bg: {
        default: 'transparent',
        parseHTML: (el) => el.getAttribute('data-bg') ?? 'transparent',
        renderHTML: (attrs) => ({ 'data-bg': String(attrs.bg ?? 'transparent') }),
      },
      alt: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-alt') ?? '',
        renderHTML: (attrs) => (attrs.alt ? { 'data-alt': String(attrs.alt) } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="drawing"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'drawing' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(DrawingNodeView)
  },
})
