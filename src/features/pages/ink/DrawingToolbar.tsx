import {
  ChevronDown,
  ChevronUp,
  Download,
  Eraser,
  Hand,
  Highlighter,
  Lasso,
  Minus,
  MoveUpRight,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelTop,
  PenTool,
  Pencil,
  Redo2,
  Shapes,
  Square,
  Circle,
  Triangle,
  Sparkles,
  StickyNote,
  Sticker,
  Type,
  Undo2,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import type { ToolbarDock } from '../layoutPrefs'
import {
  HIGHLIGHTER_COLORS,
  INK_COLORS,
  resolveInkCss,
  type StrokeTool,
} from '../annotations/schema'

export type CanvasTool = 'pen' | 'pencil' | 'marker' | 'highlighter' | 'eraser' | 'lasso' | 'hand' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'triangle' | 'brace'

export const SIZE_STEPS = [2, 4, 7] as const

interface DrawingToolbarProps {
  tool: CanvasTool
  color: string
  size: number
  snapShapes: boolean
  canUndo?: boolean
  canRedo?: boolean
  collapsed?: boolean
  dock?: ToolbarDock
  onDockChange?: (dock: ToolbarDock) => void
  onToggleCollapse?: () => void
  onToolChange: (tool: CanvasTool) => void
  onColorChange: (color: string) => void
  onSizeChange: (size: number) => void
  onToggleSnap: () => void
  onUndo?: () => void
  onRedo?: () => void
  onAddLabel?: () => void
  onAddNote?: () => void
  onAddSticker?: () => void
  onExportPng?: () => void
  onExportSvg?: () => void
  onClose?: () => void
  className?: string
}

export function DrawingToolbar({
  tool,
  color,
  size,
  snapShapes,
  canUndo = false,
  canRedo = false,
  collapsed = false,
  dock = 'top',
  onDockChange,
  onToggleCollapse,
  onToolChange,
  onColorChange,
  onSizeChange,
  onToggleSnap,
  onUndo,
  onRedo,
  onAddLabel,
  onAddNote,
  onAddSticker,
  onExportPng,
  onExportSvg,
  onClose,
  className,
}: DrawingToolbarProps) {
  const isVertical = dock === 'start' || dock === 'end'
  const dockCycle: Record<ToolbarDock, ToolbarDock> = {
    top: 'bottom',
    bottom: 'start',
    start: 'end',
    end: 'top',
  }
  const DockIcon =
    dock === 'top' ? PanelTop : dock === 'bottom' ? PanelBottom : dock === 'start' ? PanelLeft : PanelRight
  const { t } = useTranslation()
  const [shapesOpen, setShapesOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  const isShapeTool = (['line', 'arrow', 'rect', 'ellipse', 'triangle', 'brace'] as CanvasTool[]).includes(tool)
  const swatches = tool === 'highlighter' ? HIGHLIGHTER_COLORS : INK_COLORS

  const btn = (active: boolean) =>
    cn(
      'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-xs font-bold transition-colors sm:size-8',
      active ? 'bg-selected text-selected-ink' : 'text-ink hover:bg-paper-sunken',
    )

  if (collapsed) {
    return (
      <div
        className={cn(
          'mynota-print-hide inline-flex items-center gap-1 rounded-full border-2 border-line bg-surface-overlay p-1 neo-shadow',
          className,
        )}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={t('pages.ink.expandToolbar')}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-bold text-ink hover:bg-paper-sunken"
        >
          <PenTool size={14} aria-hidden />
          <span>{t('pages.ink.pen')}</span>
          <ChevronDown size={13} aria-hidden />
        </button>
      </div>
    )
  }

  const primaryTools: Array<{ id: CanvasTool; Icon: typeof PenTool; labelKey: string }> = [
    { id: 'lasso', Icon: Lasso, labelKey: 'pages.ink.tools.lasso' },
    { id: 'hand', Icon: Hand, labelKey: 'pages.ink.tools.hand' },
    { id: 'pen', Icon: PenTool, labelKey: 'pages.ink.tools.pen' },
    { id: 'pencil', Icon: Pencil, labelKey: 'pages.ink.tools.pencil' },
    { id: 'marker', Icon: Sparkles, labelKey: 'pages.ink.tools.marker' },
    { id: 'highlighter', Icon: Highlighter, labelKey: 'pages.ink.tools.highlighter' },
    { id: 'eraser', Icon: Eraser, labelKey: 'pages.ink.tools.eraser' },
  ]

  const shapeTools: Array<{ id: StrokeTool; Icon: typeof Minus; labelKey: string }> = [
    { id: 'line', Icon: Minus, labelKey: 'pages.ink.shapes.line' },
    { id: 'arrow', Icon: MoveUpRight, labelKey: 'pages.ink.shapes.arrow' },
    { id: 'rect', Icon: Square, labelKey: 'pages.ink.shapes.rect' },
    { id: 'ellipse', Icon: Circle, labelKey: 'pages.ink.shapes.ellipse' },
    { id: 'triangle', Icon: Triangle, labelKey: 'pages.ink.shapes.triangle' },
    { id: 'brace', Icon: Shapes, labelKey: 'pages.ink.shapes.brace' },
  ]

  return (
    <div
      role="toolbar"
      aria-label={t('pages.ink.toolbarLabel')}
      data-dock={dock}
      className={cn(
        'mynota-print-hide relative flex w-fit max-w-full items-center gap-1 rounded-neo border-2 border-line bg-surface-overlay p-1.5 text-ink neo-shadow',
        isVertical ? 'max-h-full flex-col flex-wrap overflow-y-auto' : 'flex-wrap',
        className,
      )}
    >
      {primaryTools.map(({ id, Icon, labelKey }) => (
        <button
          key={id}
          type="button"
          className={btn(tool === id)}
          aria-pressed={tool === id}
          aria-label={t(labelKey as 'pages.ink.tools.pen')}
          title={t(labelKey as 'pages.ink.tools.pen')}
          onClick={() => {
            onToolChange(id)
            setShapesOpen(false)
          }}
        >
          <Icon size={15} aria-hidden />
        </button>
      ))}

      {/* Shapes dropdown */}
      <div className="relative">
        <button
          type="button"
          className={btn(isShapeTool || shapesOpen)}
          aria-expanded={shapesOpen}
          aria-label={t('pages.ink.shapes.menu')}
          title={t('pages.ink.shapes.menu')}
          onClick={() => setShapesOpen((o) => !o)}
        >
          <Shapes size={15} aria-hidden />
        </button>
        {shapesOpen && (
          <div className="absolute start-0 top-10 z-[var(--z-popover,40)] flex items-center gap-1 rounded-neo border-2 border-line bg-surface-overlay p-1 neo-shadow">
            {shapeTools.map(({ id, Icon, labelKey }) => (
              <button
                key={id}
                type="button"
                className={btn(tool === id)}
                aria-label={t(labelKey as 'pages.ink.shapes.line')}
                title={t(labelKey as 'pages.ink.shapes.line')}
                onClick={() => {
                  onToolChange(id)
                  setShapesOpen(false)
                }}
              >
                <Icon size={15} aria-hidden />
              </button>
            ))}
          </div>
        )}
      </div>

      <span aria-hidden className={cn('bg-line-subtle', isVertical ? 'my-0.5 h-px w-5' : 'mx-0.5 h-5 w-px')} />

      {/* Color swatches */}
      <div className={cn('flex items-center gap-1', isVertical && 'flex-col')}>
        {swatches.map((sw) => (
          <button
            key={sw}
            type="button"
            aria-label={sw}
            title={sw}
            onClick={() => onColorChange(sw)}
            style={{ backgroundColor: resolveInkCss(sw) }}
            className={cn(
              'size-6 cursor-pointer rounded-full border transition-transform hover:scale-110 sm:size-5',
              color === sw ? 'border-line ring-2 ring-brand ring-offset-1' : 'border-line-soft',
            )}
          />
        ))}
      </div>

      <span aria-hidden className={cn('bg-line-subtle', isVertical ? 'my-0.5 h-px w-5' : 'mx-0.5 h-5 w-px')} />

      {/* 3 size steps */}
      <div className={cn('flex items-center gap-0.5', isVertical && 'flex-col')} role="group" aria-label={t('pages.ink.size')}>
        {SIZE_STEPS.map((st, idx) => (
          <button
            key={st}
            type="button"
            aria-pressed={size === st}
            aria-label={`${t('pages.ink.size')} ${idx + 1}`}
            onClick={() => onSizeChange(st)}
            className={btn(size === st)}
          >
            <span
              className="rounded-full bg-current"
              style={{ width: st * 2 + 2, height: st * 2 + 2 }}
              aria-hidden
            />
          </button>
        ))}
      </div>

      <button
        type="button"
        aria-pressed={snapShapes}
        title={t('pages.ink.snapShapes')}
        onClick={onToggleSnap}
        className={cn(
          'inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-bold transition-colors',
          snapShapes
            ? 'border-line bg-brand-soft text-ink'
            : 'border-line-soft bg-surface text-ink-muted hover:bg-paper-sunken',
        )}
      >
        <Sparkles size={12} aria-hidden />
        <span className="hidden md:inline">{t('pages.ink.snap')}</span>
      </button>

      {(onAddLabel || onAddNote || onAddSticker) && (
        <>
          <span aria-hidden className="mx-0.5 h-5 w-px bg-line-subtle" />
          {onAddLabel && (
            <button type="button" className={btn(false)} title={t('pages.ann.types.label')} onClick={onAddLabel}>
              <Type size={14} aria-hidden />
            </button>
          )}
          {onAddNote && (
            <button type="button" className={btn(false)} title={t('pages.ann.types.note')} onClick={onAddNote}>
              <StickyNote size={14} aria-hidden />
            </button>
          )}
          {onAddSticker && (
            <button type="button" className={btn(false)} title={t('pages.ann.types.sticker')} onClick={onAddSticker}>
              <Sticker size={14} aria-hidden />
            </button>
          )}
        </>
      )}

      {(onUndo || onRedo) && (
        <>
          <span aria-hidden className="mx-0.5 h-5 w-px bg-line-subtle" />
          {onUndo && (
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label={t('study.undo')}
              className={cn(btn(false), 'disabled:opacity-35')}
            >
              <Undo2 size={14} aria-hidden />
            </button>
          )}
          {onRedo && (
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              aria-label={t('pages.ink.redo')}
              className={cn(btn(false), 'disabled:opacity-35')}
            >
              <Redo2 size={14} aria-hidden />
            </button>
          )}
        </>
      )}

      {(onExportPng || onExportSvg) && (
        <div className="relative">
          <button
            type="button"
            className={btn(exportOpen)}
            aria-label={t('pages.ink.export')}
            title={t('pages.ink.export')}
            onClick={() => setExportOpen((o) => !o)}
          >
            <Download size={14} aria-hidden />
          </button>
          {exportOpen && (
            <div className="absolute end-0 top-10 z-[var(--z-popover,40)] w-36 rounded-neo border-2 border-line bg-surface-overlay p-1 neo-shadow">
              {onExportPng && (
                <button
                  type="button"
                  onClick={() => {
                    onExportPng()
                    setExportOpen(false)
                  }}
                  className="flex min-h-8 w-full cursor-pointer items-center rounded px-2 text-start text-xs font-bold hover:bg-paper-sunken"
                >
                  {t('pages.ink.exportPng')}
                </button>
              )}
              {onExportSvg && (
                <button
                  type="button"
                  onClick={() => {
                    onExportSvg()
                    setExportOpen(false)
                  }}
                  className="flex min-h-8 w-full cursor-pointer items-center rounded px-2 text-start text-xs font-bold hover:bg-paper-sunken"
                >
                  {t('pages.ink.exportSvg')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {onDockChange && (
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.ink.dockPosition')}
          title={t('pages.ink.dockPosition')}
          onClick={() => onDockChange(dockCycle[dock])}
        >
          <DockIcon size={14} aria-hidden />
        </button>
      )}
      {onToggleCollapse && (
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.ink.collapseToolbar')}
          onClick={onToggleCollapse}
        >
          <ChevronUp size={14} aria-hidden />
        </button>
      )}
      {onClose && (
        <button
          type="button"
          className={btn(false)}
          aria-label={t('common.close')}
          onClick={onClose}
        >
          <X size={14} aria-hidden />
        </button>
      )}
    </div>
  )
}
