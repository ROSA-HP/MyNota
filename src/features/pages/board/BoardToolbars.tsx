import { type ReactNode } from 'react'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  BringToFront,
  Copy,
  Hand,
  ImagePlus,
  Lock,
  LockOpen,
  Map as MapIcon,
  Maximize,
  Minus,
  MousePointer2,
  MoveUpRight,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  ScanSearch,
  SendToBack,
  Sticker,
  StickyNote,
  StretchVertical,
  Trash2,
  Type,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import type { AlignMode } from './boardGeometry'
import {
  CARD_BACKGROUNDS,
  CARD_BORDERS,
  CARD_PADDINGS,
  hasText,
  type BoardItem,
  type BoardItemPatch,
} from './boardModel'

function ToolButton({
  icon: Icon,
  label,
  active,
  disabled,
  danger,
  onClick,
  onPointerDown,
}: {
  icon: LucideIcon
  label: string
  active?: boolean
  disabled?: boolean
  danger?: boolean
  onClick?: () => void
  onPointerDown?: (e: React.PointerEvent) => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={onPointerDown}
      className={cn(
        'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors disabled:cursor-default disabled:opacity-35 sm:size-8',
        active ? 'bg-selected text-selected-ink' : 'text-ink hover:bg-paper-sunken',
        danger && 'text-danger',
      )}
    >
      <Icon size={16} aria-hidden />
    </button>
  )
}

const Divider = () => <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-line-subtle" />

function Bar({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className={cn(
        'mynota-pages-scroll flex max-w-full items-center gap-0.5 overflow-x-auto rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow',
        className,
      )}
    >
      {children}
    </div>
  )
}

export type BoardTool = 'select' | 'hand' | 'text' | 'arrow' | 'pen'

export function BoardToolbar({
  tool,
  onTool,
  onAddText,
  onDragNew,
  onAddNote,
  onAddSticker,
  onAddImage,
  onUndo,
  onRedo,
}: {
  tool: BoardTool
  onTool: (tool: BoardTool) => void
  onAddText: () => void
  /** Press and drag a tool onto the board. */
  onDragNew: (kind: 'text' | 'note', e: React.PointerEvent) => void
  onAddNote: () => void
  onAddSticker: () => void
  onAddImage?: () => void
  onUndo: () => void
  onRedo: () => void
}) {
  const { t } = useTranslation()
  return (
    <Bar label={t('pages.board.tools')}>
      <ToolButton
        icon={MousePointer2}
        label={t('pages.board.select')}
        active={tool === 'select'}
        onClick={() => onTool('select')}
      />
      <ToolButton
        icon={Hand}
        label={t('pages.board.hand')}
        active={tool === 'hand'}
        onClick={() => onTool('hand')}
      />
      <Divider />
      <ToolButton
        icon={Type}
        label={`${t('pages.board.text')} (Ctrl+Alt+T)`}
        onClick={onAddText}
        onPointerDown={(e) => onDragNew('text', e)}
      />
      <ToolButton
        icon={StickyNote}
        label={t('pages.board.note')}
        onClick={onAddNote}
        onPointerDown={(e) => onDragNew('note', e)}
      />
      {onAddImage && (
        <ToolButton icon={ImagePlus} label={t('pages.board.image')} onClick={onAddImage} />
      )}
      <ToolButton icon={Sticker} label={t('pages.board.sticker')} onClick={onAddSticker} />
      <ToolButton
        icon={MoveUpRight}
        label={t('pages.board.arrow')}
        active={tool === 'arrow'}
        onClick={() => onTool(tool === 'arrow' ? 'select' : 'arrow')}
      />
      <ToolButton
        icon={PenTool}
        label={t('pages.ink.pen')}
        active={tool === 'pen'}
        onClick={() => onTool(tool === 'pen' ? 'select' : 'pen')}
      />
      <Divider />
      <ToolButton icon={Undo2} label={t('pages.board.undo')} onClick={onUndo} />
      <ToolButton icon={Redo2} label={t('pages.ink.redo')} onClick={onRedo} />
    </Bar>
  )
}

const ALIGN_ICONS: Array<[AlignMode, LucideIcon]> = [
  ['left', AlignStartVertical],
  ['centre', AlignCenterVertical],
  ['right', AlignEndVertical],
  ['top', AlignStartHorizontal],
  ['middle', AlignCenterHorizontal],
  ['bottom', AlignEndHorizontal],
]

export function SelectionBar({
  items,
  canDelete,
  onPatch,
  onEdit,
  onDuplicate,
  onDelete,
  onFront,
  onBack,
  onAlign,
  onDistribute,
}: {
  items: BoardItem[]
  canDelete: boolean
  onPatch: (patch: BoardItemPatch, filter?: (i: BoardItem) => boolean) => void
  onEdit?: () => void
  onDuplicate: () => void
  onDelete: () => void
  onFront: () => void
  onBack: () => void
  onAlign: (mode: AlignMode) => void
  onDistribute: (axis: 'x' | 'y') => void
}) {
  const { t } = useTranslation()
  const texts = items.filter(hasText)
  const first = texts[0]
  const locked = items.every((i) => i.locked)
  return (
    <Bar label={t('pages.board.cardTools')}>
      {onEdit && <ToolButton icon={Pencil} label={`${t('pages.board.edit')} (Enter)`} onClick={onEdit} />}
      {first && (
        <>
          <div role="group" aria-label={t('pages.board.background')} className="flex items-center gap-0.5 px-1">
            {CARD_BACKGROUNDS.map((bg) => (
              <button
                key={bg}
                type="button"
                aria-label={t(`pages.board.backgrounds.${bg}`)}
                title={t(`pages.board.backgrounds.${bg}`)}
                aria-pressed={(first.bg ?? 'paper') === bg}
                onClick={() => onPatch({ bg }, hasText)}
                className={cn(
                  'size-5 shrink-0 cursor-pointer rounded-full border',
                  (first.bg ?? 'paper') === bg
                    ? 'border-line ring-2 ring-brand'
                    : 'border-line-soft',
                )}
                style={{
                  background:
                    bg === 'none'
                      ? 'linear-gradient(135deg, transparent 46%, currentColor 46% 54%, transparent 54%)'
                      : bg === 'paper'
                        ? 'var(--nb-paper, #fff)'
                        : `var(--ch-${bg})`,
                }}
              />
            ))}
          </div>
          <select
            aria-label={t('pages.board.border')}
            value={first.border ?? 'line'}
            onChange={(e) =>
              onPatch({ border: CARD_BORDERS.find((b) => b === e.target.value) ?? 'line' }, hasText)
            }
            className="h-8 cursor-pointer rounded-md border border-line-soft bg-paper px-1 text-xs font-bold"
          >
            {CARD_BORDERS.map((b) => (
              <option key={b} value={b}>
                {t(`pages.board.borders.${b}`)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('pages.board.padding')}
            value={first.pad ?? 'normal'}
            onChange={(e) =>
              onPatch({ pad: CARD_PADDINGS.find((b) => b === e.target.value) ?? 'normal' }, hasText)
            }
            className="h-8 cursor-pointer rounded-md border border-line-soft bg-paper px-1 text-xs font-bold"
          >
            {CARD_PADDINGS.map((b) => (
              <option key={b} value={b}>
                {t(`pages.board.paddings.${b}`)}
              </option>
            ))}
          </select>
          <ToolButton
            icon={StretchVertical}
            label={t('pages.board.fixedHeight')}
            active={Boolean(first.fixedH)}
            onClick={() => onPatch({ fixedH: first.fixedH ? undefined : true }, hasText)}
          />
          <Divider />
        </>
      )}
      {items.length > 1 && (
        <>
          {ALIGN_ICONS.map(([mode, Icon]) => (
            <ToolButton
              key={mode}
              icon={Icon}
              label={t(`pages.board.align.${mode}`)}
              onClick={() => onAlign(mode)}
            />
          ))}
          <ToolButton
            icon={AlignHorizontalDistributeCenter}
            label={t('pages.board.spreadX')}
            disabled={items.length < 3}
            onClick={() => onDistribute('x')}
          />
          <ToolButton
            icon={AlignVerticalDistributeCenter}
            label={t('pages.board.spreadY')}
            disabled={items.length < 3}
            onClick={() => onDistribute('y')}
          />
          <Divider />
        </>
      )}
      <ToolButton icon={BringToFront} label={t('pages.board.front')} onClick={onFront} />
      <ToolButton icon={SendToBack} label={t('pages.board.back')} onClick={onBack} />
      <ToolButton
        icon={locked ? Lock : LockOpen}
        label={locked ? t('pages.board.unlock') : t('pages.board.lock')}
        active={locked}
        onClick={() => onPatch({ locked: !locked })}
      />
      <ToolButton
        icon={Copy}
        label={`${t('pages.board.duplicate')} (Ctrl+D)`}
        disabled={!canDelete}
        onClick={onDuplicate}
      />
      <ToolButton
        icon={Trash2}
        label={t('common.delete')}
        danger
        disabled={!canDelete}
        onClick={onDelete}
      />
    </Bar>
  )
}

export function ZoomBar({
  scale,
  hasSelection,
  minimap,
  onZoom,
  onReset,
  onFitAll,
  onFitSelection,
  onMinimap,
}: {
  scale: number
  hasSelection: boolean
  minimap: boolean
  onZoom: (factor: number) => void
  onReset: () => void
  onFitAll: () => void
  onFitSelection: () => void
  onMinimap: () => void
}) {
  const { t } = useTranslation()
  return (
    <Bar label={t('pages.header.zoom')}>
      <ToolButton icon={Minus} label={t('pages.header.zoomOut')} onClick={() => onZoom(1 / 1.2)} />
      <button
        type="button"
        onClick={onReset}
        title={t('pages.header.zoomReset')}
        className="min-w-12 cursor-pointer rounded-md px-1 font-mono text-[11px] font-bold tabular-nums hover:bg-paper-sunken"
      >
        {Math.round(scale * 100)}%
      </button>
      <ToolButton icon={Plus} label={t('pages.header.zoomIn')} onClick={() => onZoom(1.2)} />
      <Divider />
      <ToolButton icon={Maximize} label={t('pages.board.fitAll')} onClick={onFitAll} />
      <ToolButton
        icon={ScanSearch}
        label={t('pages.board.fitSelection')}
        disabled={!hasSelection}
        onClick={onFitSelection}
      />
      <span className="hidden sm:inline-flex">
        <ToolButton
          icon={MapIcon}
          label={t('pages.board.minimap')}
          active={minimap}
          onClick={onMinimap}
        />
      </span>
    </Bar>
  )
}
