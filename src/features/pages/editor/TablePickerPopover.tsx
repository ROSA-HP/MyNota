import { useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import {
  TABLE_PRESETS,
  buildBlankTableNode,
  buildTablePresetNode,
  type TablePresetId,
} from './TablePresets'
import type { PageJsonContent } from '@/lib/database.types'

interface TablePickerPopoverProps {
  open: boolean
  lang: string
  onClose: () => void
  onInsert: (tableNode: PageJsonContent) => void
}

const GRID_SIZE = 8

/** Interactive 8×8 grid picker plus 5 localized study table presets. */
export function TablePickerPopover({
  open,
  lang,
  onClose,
  onInsert,
}: TablePickerPopoverProps) {
  const { t } = useTranslation()
  const [hoverRow, setHoverRow] = useState(3)
  const [hoverCol, setHoverCol] = useState(3)

  if (!open) return null

  const pickGrid = (rows: number, cols: number) => {
    onInsert(buildBlankTableNode(rows, cols))
    onClose()
  }

  const pickPreset = (preset: TablePresetId) => {
    onInsert(buildTablePresetNode(preset, lang))
    onClose()
  }

  return (
    <>
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={onClose}
        className="mynota-print-hide fixed inset-0 z-[var(--z-dialog,50)] bg-scrim sm:bg-transparent"
      />
      <div
        role="dialog"
        aria-label={t('pages.table.pickerTitle')}
        className="mynota-print-hide fixed start-1/2 top-1/2 z-55 w-[310px] max-w-[94vw] -translate-x-1/2 -translate-y-1/2 rounded-neo-lg border-2 border-line bg-surface p-3.5 text-ink neo-shadow-lg rtl:translate-x-1/2"
      >
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold">{t('pages.table.pickerTitle')}</h3>
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={onClose}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-neo text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <X size={15} aria-hidden />
          </button>
        </div>

        <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink-muted">
          <span>{t('pages.table.gridHint')}</span>
          <span dir="ltr" className="font-mono font-bold text-ink">
            {hoverRow} × {hoverCol}
          </span>
        </div>

        <div
          className="grid gap-1 rounded-neo border border-line-subtle bg-paper p-2"
          style={{ gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))` }}
          onMouseLeave={() => {
            setHoverRow(3)
            setHoverCol(3)
          }}
        >
          {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, i) => {
            const r = Math.floor(i / GRID_SIZE) + 1
            const c = (i % GRID_SIZE) + 1
            const active = r <= hoverRow && c <= hoverCol
            return (
              <button
                key={`${r}-${c}`}
                type="button"
                aria-label={`${r}×${c}`}
                onMouseEnter={() => {
                  setHoverRow(r)
                  setHoverCol(c)
                }}
                onFocus={() => {
                  setHoverRow(r)
                  setHoverCol(c)
                }}
                onClick={() => pickGrid(r, c)}
                className={cn(
                  'aspect-square w-full cursor-pointer rounded-sm border transition-colors',
                  active
                    ? 'border-brand bg-selected'
                    : 'border-line-soft bg-surface hover:border-line',
                )}
              />
            )
          })}
        </div>

        <div className="mt-3 border-t border-line-subtle pt-2.5">
          <div className="mb-1.5 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
            {t('pages.table.presetsLabel')}
          </div>
          <div className="grid grid-cols-1 gap-1">
            {TABLE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => pickPreset(p.id)}
                className="flex min-h-9 w-full cursor-pointer items-center justify-between rounded-neo px-2.5 py-1.5 text-start text-xs font-bold hover:bg-selected hover:text-selected-ink"
              >
                <span>{(t as (k: string) => string)(p.labelKey)}</span>
                <span className="text-[10px] font-semibold opacity-70">
                  {t(`pages.table.styles.${p.style}`)}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
