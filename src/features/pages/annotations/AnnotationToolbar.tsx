import { useState } from 'react'
import {
  ArrowLeftRight,
  ArrowUp,
  ArrowDown,
  Copy,
  Lock,
  Trash2,
  Unlock,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import {
  ARROW_CURVES,
  ARROW_DASHES,
  ARROW_HEADS,
  DEFAULT_ARROW_STYLE,
  INK_COLORS,
  resolveInkCss,
  type AnnotationItem,
  type ArrowCurve,
  type ArrowDash,
  type ArrowHead,
} from './schema'

interface AnnotationToolbarProps {
  item: AnnotationItem
  onUpdate: (patch: Partial<AnnotationItem>) => void
  onDelete: () => void
  onDuplicate: () => void
  onBringForward: () => void
  onSendBack: () => void
}

export function AnnotationToolbar({
  item,
  onUpdate,
  onDelete,
  onDuplicate,
  onBringForward,
  onSendBack,
}: AnnotationToolbarProps) {
  const { t } = useTranslation()
  const [labelOpen, setLabelOpen] = useState(false)
  const isArrow = item.type === 'arrow'
  const style = item.style ?? DEFAULT_ARROW_STYLE

  const updateStyle = (patch: Partial<typeof style>) => {
    onUpdate({ style: { ...style, ...patch } })
  }

  return (
    <div
      role="toolbar"
      aria-label={t('pages.ann.layerLabel')}
      className="mynota-ann-toolbar mynota-print-hide flex max-w-[92vw] flex-wrap items-center gap-1 rounded-neo border-2 border-line bg-surface-overlay p-1.5 text-xs text-ink neo-shadow"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Color swatches */}
      <div className="flex items-center gap-1">
        {INK_COLORS.slice(0, 6).map((token) => (
          <button
            key={token}
            type="button"
            aria-label={token}
            onClick={() => (isArrow ? updateStyle({ color: token }) : onUpdate({ color: token }))}
            style={{ backgroundColor: resolveInkCss(token) }}
            className={cn(
              'size-5 cursor-pointer rounded-full border border-line-soft transition-transform hover:scale-110',
              (isArrow ? style.color : item.color) === token && 'ring-2 ring-brand ring-offset-1',
            )}
          />
        ))}
      </div>

      {isArrow && (
        <>
          <span aria-hidden className="mx-0.5 h-4 w-px bg-line-subtle" />
          <select
            aria-label={t('pages.ann.curve')}
            value={style.curve}
            onChange={(e) => updateStyle({ curve: e.target.value as ArrowCurve })}
            className="h-7 cursor-pointer rounded border border-line-soft bg-input-bg px-1 text-[11px] font-bold"
          >
            {ARROW_CURVES.map((c) => (
              <option key={c} value={c}>
                {t(`pages.ann.curves.${c}`)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('pages.ann.dash')}
            value={style.dash}
            onChange={(e) => updateStyle({ dash: e.target.value as ArrowDash })}
            className="h-7 cursor-pointer rounded border border-line-soft bg-input-bg px-1 text-[11px] font-bold"
          >
            {ARROW_DASHES.map((d) => (
              <option key={d} value={d}>
                {t(`pages.ann.dashes.${d}`)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('pages.ann.head')}
            value={style.headEnd}
            onChange={(e) => updateStyle({ headEnd: e.target.value as ArrowHead })}
            className="h-7 cursor-pointer rounded border border-line-soft bg-input-bg px-1 text-[11px] font-bold"
          >
            {ARROW_HEADS.map((h) => (
              <option key={h} value={h}>
                {t(`pages.ann.heads.${h}`)}
              </option>
            ))}
          </select>
          <button
            type="button"
            title={t('pages.ann.reverse')}
            aria-label={t('pages.ann.reverse')}
            onClick={() => onUpdate({ from: item.to, to: item.from })}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken"
          >
            <ArrowLeftRight size={13} aria-hidden />
          </button>
          <button
            type="button"
            title={t('pages.ann.label')}
            onClick={() => setLabelOpen((o) => !o)}
            className="h-7 cursor-pointer rounded border border-line-soft px-1.5 text-[11px] font-bold hover:bg-paper-sunken"
          >
            T
          </button>
          {labelOpen && (
            <input
              type="text"
              dir="auto"
              value={item.label ?? ''}
              placeholder={t('pages.ann.labelPlaceholder')}
              onChange={(e) => onUpdate({ label: e.target.value.slice(0, 120) })}
              className="h-7 w-28 rounded border border-line bg-input-bg px-1.5 text-[11px]"
            />
          )}
        </>
      )}

      <span aria-hidden className="mx-0.5 h-4 w-px bg-line-subtle" />

      <button
        type="button"
        title={t('pages.ann.bringForward')}
        aria-label={t('pages.ann.bringForward')}
        onClick={onBringForward}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken"
      >
        <ArrowUp size={13} aria-hidden />
      </button>
      <button
        type="button"
        title={t('pages.ann.sendBack')}
        aria-label={t('pages.ann.sendBack')}
        onClick={onSendBack}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken"
      >
        <ArrowDown size={13} aria-hidden />
      </button>
      <button
        type="button"
        title={t('pages.ann.duplicate')}
        aria-label={t('pages.ann.duplicate')}
        onClick={onDuplicate}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken"
      >
        <Copy size={13} aria-hidden />
      </button>
      <button
        type="button"
        title={item.locked ? t('pages.ann.unlock') : t('pages.ann.lock')}
        aria-label={item.locked ? t('pages.ann.unlock') : t('pages.ann.lock')}
        onClick={() => onUpdate({ locked: !item.locked })}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken"
      >
        {item.locked ? <Lock size={13} aria-hidden /> : <Unlock size={13} aria-hidden />}
      </button>
      <button
        type="button"
        title={t('ws.delete')}
        aria-label={t('ws.delete')}
        onClick={onDelete}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-danger hover:bg-danger-soft"
      >
        <Trash2 size={13} aria-hidden />
      </button>
    </div>
  )
}
