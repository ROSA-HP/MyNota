import { useState, type ReactNode } from 'react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpRight,
  Captions,
  ChevronDown,
  Circle,
  Copy,
  CopyPlus,
  Crop as CropIcon,
  Download,
  EyeOff,
  Frame,
  GalleryHorizontalEnd,
  Lasso,
  ListOrdered,
  MapPin,
  MessageSquareText,
  RectangleHorizontal,
  RefreshCw,
  RotateCw,
  Square,
  StretchHorizontal,
  Tags,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { INK_COLORS, resolveInkCss } from '../annotations/schema'
import {
  COVER_FILLS,
  IMAGE_ALIGNS,
  IMAGE_FRAMES,
  LABEL_SIZES,
  type CoverCardMode,
  type CoverFill,
  type CoverShape,
  type ImageAlign,
  type ImageCover,
  type ImageFrame,
  type ImageLabel,
  type LabelStyle,
} from './mediaTypes'

export function PictureButton({
  icon: Icon,
  label,
  active,
  onClick,
  disabled,
  danger,
  dot,
  text,
}: {
  icon?: LucideIcon
  label: string
  active?: boolean
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  dot?: boolean
  text?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'relative inline-flex h-8 min-w-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 text-xs font-bold hover:bg-paper-sunken disabled:cursor-default disabled:opacity-40 pointer-coarse:h-10 pointer-coarse:min-w-10',
        active && 'bg-selected text-selected-ink',
        danger && 'text-danger',
      )}
    >
      {Icon && <Icon size={16} aria-hidden />}
      {text && <span>{label}</span>}
      {dot && <span aria-hidden className="absolute end-1 top-1 size-1.5 rounded-full bg-warning" />}
    </button>
  )
}

export const PictureBar = ({ label, children }: { label: string; children: ReactNode }) => (
  <div
    role="toolbar"
    aria-label={label}
    data-picture-toolbar
    className="mynota-print-hide flex max-w-full flex-wrap items-center justify-center gap-0.5 rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow-sm"
  >
    {children}
  </div>
)
const Gap = () => <span aria-hidden className="mx-0.5 h-5 w-px bg-line-subtle" />
const selectClass =
  'h-8 max-w-32 cursor-pointer rounded-md border border-line-soft bg-paper px-1 text-xs font-bold pointer-coarse:h-10'

export type PictureMode = 'view' | 'labels' | 'covers' | 'crop'

const ALIGN_ICON: Record<ImageAlign, LucideIcon> = {
  start: AlignLeft,
  center: AlignCenter,
  end: AlignRight,
  full: StretchHorizontal,
}

export function MainPictureBar({
  frame,
  alt,
  altIdea,
  caption,
  layout,
  onFrame,
  onAlt,
  onCaption,
  onRotate,
  onMode,
  onReplace,
  onDownload,
  onCopy,
  onDuplicate,
  onRemove,
  extra,
}: {
  frame: ImageFrame
  alt: string
  altIdea: string
  caption: string
  layout?: { w: number; align: ImageAlign; onWidth: (w: number) => void; onAlign: (a: ImageAlign) => void }
  onFrame: (f: ImageFrame) => void
  onAlt: (alt: string) => void
  onCaption: () => void
  onRotate: () => void
  onMode: (m: PictureMode) => void
  onReplace: () => void
  onDownload: () => void
  onCopy: () => void
  onDuplicate: () => void
  onRemove: () => void
  extra?: ReactNode
}) {
  const { t } = useTranslation()
  const [altOpen, setAltOpen] = useState(false)
  return (
    <PictureBar label={t('pages.img.tools')}>
      <PictureButton icon={Tags} label={t('pages.img.labels')} text onClick={() => onMode('labels')} />
      <PictureButton icon={EyeOff} label={t('pages.img.covers')} text onClick={() => onMode('covers')} />
      <Gap />
      <PictureButton icon={CropIcon} label={t('pages.img.crop')} onClick={() => onMode('crop')} />
      <PictureButton icon={RotateCw} label={t('pages.img.rotate')} onClick={onRotate} />
      {layout && (
        <>
          {IMAGE_ALIGNS.map((a) => (
            <PictureButton
              key={a}
              icon={ALIGN_ICON[a]}
              label={t(`pages.img.align.${a}`)}
              active={layout.align === a}
              onClick={() => layout.onAlign(a)}
            />
          ))}
          <input
            key={layout.w}
            type="number"
            min={10}
            max={100}
            step={5}
            defaultValue={Math.round(layout.w)}
            aria-label={t('pages.img.width')}
            title={t('pages.img.width')}
            className="h-8 w-14 rounded-md border border-line-soft bg-paper px-1 text-center font-mono text-xs"
            onBlur={(e) => layout.onWidth(Number(e.target.value))}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') layout.onWidth(Number(e.currentTarget.value))
            }}
          />
        </>
      )}
      <Gap />
      <span className="inline-flex items-center gap-1">
        <Frame size={15} aria-hidden />
        <select
          aria-label={t('pages.img.frame')}
          value={frame}
          onChange={(e) => onFrame(IMAGE_FRAMES.find((f) => f === e.target.value) ?? 'none')}
          className={selectClass}
        >
          {IMAGE_FRAMES.map((f) => (
            <option key={f} value={f}>
              {t(`pages.img.frames.${f}`)}
            </option>
          ))}
        </select>
      </span>
      <PictureButton icon={Captions} label={t('pages.img.caption')} active={Boolean(caption)} onClick={onCaption} />
      <PictureButton
        icon={MessageSquareText}
        label={alt || altIdea ? t('pages.img.alt') : t('pages.img.altMissing')}
        active={altOpen}
        dot={!alt && !altIdea}
        onClick={() => setAltOpen((o) => !o)}
      />
      <Gap />
      <PictureButton icon={RefreshCw} label={t('pages.img.replace')} onClick={onReplace} />
      <PictureButton icon={Download} label={t('pages.img.download')} onClick={onDownload} />
      <PictureButton icon={Copy} label={t('pages.img.copy')} onClick={onCopy} />
      <PictureButton icon={CopyPlus} label={t('pages.img.duplicate')} onClick={onDuplicate} />
      {extra}
      <PictureButton icon={Trash2} label={t('common.delete')} danger onClick={onRemove} />
      {altOpen && (
        <label className="flex w-full flex-col gap-1 px-1 pb-1 pt-1.5 text-xs font-bold">
          <span>{t('pages.img.altHelp')}</span>
          <input
            autoFocus
            dir="auto"
            defaultValue={alt}
            placeholder={altIdea}
            maxLength={500}
            className="h-9 rounded-md border border-line-soft bg-paper px-2 text-sm font-medium"
            onBlur={(e) => onAlt(e.target.value.trim())}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.currentTarget.blur()
                setAltOpen(false)
              }
            }}
          />
        </label>
      )}
    </PictureBar>
  )
}

const STYLE_ICON: Record<LabelStyle, LucideIcon> = {
  pin: MapPin,
  arrow: ArrowUpRight,
  box: Square,
  number: ListOrdered,
}

export function LabelsBar({
  style,
  size,
  color,
  selected,
  onStyle,
  onSize,
  onColor,
  onRemove,
  onDone,
}: {
  style: LabelStyle
  size: ImageLabel['size']
  color: string
  selected: boolean
  onStyle: (s: LabelStyle) => void
  onSize: (s: ImageLabel['size']) => void
  onColor: (c: string) => void
  onRemove: () => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  return (
    <PictureBar label={t('pages.img.labels')}>
      {(Object.keys(STYLE_ICON) as LabelStyle[]).map((s) => (
        <PictureButton
          key={s}
          icon={STYLE_ICON[s]}
          label={t(`pages.img.styles.${s}`)}
          active={style === s}
          onClick={() => onStyle(s)}
        />
      ))}
      <select
        aria-label={t('pages.img.size')}
        value={size}
        onChange={(e) => onSize(LABEL_SIZES.find((s) => s === e.target.value) ?? 'normal')}
        className={selectClass}
      >
        {LABEL_SIZES.map((s) => (
          <option key={s} value={s}>
            {t(`pages.img.sizes.${s}`)}
          </option>
        ))}
      </select>
      <span role="group" aria-label={t('pages.img.color')} className="flex items-center gap-1 px-1">
        {INK_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={t(`pages.img.colors.${c}`)}
            title={t(`pages.img.colors.${c}`)}
            aria-pressed={color === c}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onColor(c)}
            className={cn('size-5 cursor-pointer rounded-full border border-line-soft', color === c && 'ring-2 ring-brand')}
            style={{ backgroundColor: resolveInkCss(c) }}
          />
        ))}
      </span>
      <PictureButton icon={Trash2} label={t('pages.img.deleteLabel')} danger disabled={!selected} onClick={onRemove} />
      <PictureButton label={t('pages.img.done')} text active onClick={onDone} />
      <p className="w-full px-1 text-center text-[11px] font-medium text-ink-muted">{t('pages.img.labelsHint')}</p>
    </PictureBar>
  )
}

const SHAPE_ICON: Record<CoverShape, LucideIcon> = {
  rect: RectangleHorizontal,
  ellipse: Circle,
  polygon: Lasso,
}

export function CoversBar({
  shape,
  fill,
  opacity,
  cover,
  canCoverLabels,
  cards,
  count,
  onShape,
  onFill,
  onOpacity,
  onNote,
  onDuplicate,
  onRemove,
  onCoverLabels,
  onCards,
  onDone,
}: {
  shape: CoverShape
  fill: CoverFill
  opacity: number
  cover: ImageCover | null
  canCoverLabels: boolean
  cards: CoverCardMode | undefined
  count: number
  onShape: (s: CoverShape) => void
  onFill: (f: CoverFill) => void
  onOpacity: (o: number) => void
  onNote: (note: string) => void
  onDuplicate: () => void
  onRemove: () => void
  onCoverLabels: () => void
  onCards: (mode: CoverCardMode | null) => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  return (
    <PictureBar label={t('pages.img.covers')}>
      {(Object.keys(SHAPE_ICON) as CoverShape[]).map((s) => (
        <PictureButton
          key={s}
          icon={SHAPE_ICON[s]}
          label={t(`pages.img.shapes.${s}`)}
          active={shape === s}
          onClick={() => onShape(s)}
        />
      ))}
      <select
        aria-label={t('pages.img.fill')}
        value={fill}
        onChange={(e) => onFill(COVER_FILLS.find((f) => f === e.target.value) ?? 'solid')}
        className={selectClass}
      >
        {COVER_FILLS.map((f) => (
          <option key={f} value={f}>
            {t(`pages.img.fills.${f}`)}
          </option>
        ))}
      </select>
      <input
        type="range"
        min={0.5}
        max={1}
        step={0.05}
        value={opacity}
        aria-label={t('pages.img.opacity')}
        title={t('pages.img.opacity')}
        onChange={(e) => onOpacity(Number(e.target.value))}
        className="w-20 cursor-pointer"
      />
      <PictureButton icon={CopyPlus} label={t('pages.img.duplicateCover')} disabled={!cover} onClick={onDuplicate} />
      <PictureButton icon={Trash2} label={t('pages.img.deleteCover')} danger disabled={!cover} onClick={onRemove} />
      <PictureButton icon={Tags} label={t('pages.img.coverLabels')} text disabled={!canCoverLabels} onClick={onCoverLabels} />
      <span className="inline-flex items-center gap-1">
        <GalleryHorizontalEnd size={15} aria-hidden />
        <select
          aria-label={t('pages.img.cards')}
          title={t('pages.img.cards')}
          value={cards ?? ''}
          disabled={!count}
          onChange={(e) => onCards(e.target.value === 'one' || e.target.value === 'all' ? e.target.value : null)}
          className={cn(selectClass, 'max-w-44')}
        >
          <option value="">{t('pages.img.cardsOff')}</option>
          <option value="one">{t('pages.img.cardsOne')}</option>
          <option value="all">{t('pages.img.cardsAll')}</option>
        </select>
      </span>
      <PictureButton label={t('pages.img.done')} text active onClick={onDone} />
      {cover ? (
        <input
          key={cover.id}
          dir="auto"
          defaultValue={cover.note ?? ''}
          maxLength={300}
          placeholder={t('pages.img.coverNote')}
          aria-label={t('pages.img.coverNote')}
          className="mt-1 h-8 w-full rounded-md border border-line-soft bg-paper px-2 text-sm"
          onBlur={(e) => onNote(e.target.value.trim())}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
      ) : (
        <p className="w-full px-1 text-center text-[11px] font-medium text-ink-muted">{t('pages.img.coversHint')}</p>
      )}
    </PictureBar>
  )
}

export function CropBar({ onApply, onReset, onCancel }: { onApply: () => void; onReset: () => void; onCancel: () => void }) {
  const { t } = useTranslation()
  return (
    <PictureBar label={t('pages.img.crop')}>
      <PictureButton label={t('pages.img.cropReset')} text onClick={onReset} />
      <PictureButton label={t('common.cancel')} text onClick={onCancel} />
      <PictureButton label={t('pages.img.cropApply')} text active onClick={onApply} />
    </PictureBar>
  )
}

export function StudyBar({
  open,
  total,
  onHideAll,
  onShowAll,
  onNext,
  onShuffle,
}: {
  open: number
  total: number
  onHideAll: () => void
  onShowAll: () => void
  onNext: () => void
  onShuffle: () => void
}) {
  const { t } = useTranslation()
  const [more, setMore] = useState(false)
  return (
    <div role="group" aria-label={t('pages.img.study')} className="mynota-print-hide mt-1.5 flex flex-wrap items-center justify-center gap-1 text-xs">
      <PictureButton label={t('pages.img.revealNext')} text disabled={open >= total} onClick={onNext} />
      <PictureButton label={open < total ? t('pages.img.showAll') : t('pages.img.hideAll')} text onClick={open < total ? onShowAll : onHideAll} />
      <PictureButton icon={ChevronDown} label={t('pages.img.more')} active={more} onClick={() => setMore((m) => !m)} />
      {more && (
        <>
          <PictureButton label={t('pages.img.hideAll')} text onClick={onHideAll} />
          <PictureButton label={t('pages.img.shuffle')} text onClick={onShuffle} />
        </>
      )}
      <span className="font-mono tabular-nums text-ink-faint">{open}/{total}</span>
    </div>
  )
}
