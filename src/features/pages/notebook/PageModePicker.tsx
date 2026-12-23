import { Check, Type } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { WRITING_MODES, type WritingMode } from './settings'

/** Small drawings of the three modes, in the current text colour. */
function ModeIllustration({ mode }: { mode: WritingMode }) {
  const line = (y: number, w = 28) => (
    <rect key={y} x="10" y={y} width={w} height="2" rx="1" fill="currentColor" opacity="0.55" />
  )
  return (
    <svg viewBox="0 0 48 44" width="48" height="44" aria-hidden className="shrink-0">
      {mode === 'board' ? (
        <>
          <g fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="3" y="4" width="18" height="13" rx="2" />
            <rect x="28" y="9" width="17" height="11" rx="2" />
            <rect x="13" y="27" width="20" height="12" rx="2" />
            <path d="M 21 10 C 25 10 24 14 28 14" />
            <path d="M 12 17 C 12 23 18 22 20 27" strokeDasharray="2 2" />
          </g>
          <rect x="6" y="8" width="11" height="1.8" rx="0.9" fill="currentColor" opacity="0.55" />
          <rect x="17" y="31" width="12" height="1.8" rx="0.9" fill="currentColor" opacity="0.55" />
        </>
      ) : (
        <>
          <path
            d={mode === 'sheets' ? 'M 6 2 H 42 V 42 H 6 Z' : 'M 6 44 V 2 H 42 V 44'}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          {[8, 14, 27, 33].map((y, i) => line(y, i % 2 ? 20 : 28))}
          {mode === 'sheets' ? (
            <path d="M 6 21.5 H 42" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 2.5" />
          ) : (
            [20, 39].map((y) => line(y))
          )}
        </>
      )}
    </svg>
  )
}

export function PageModePicker({
  mode,
  canEdit,
  onChange,
}: {
  mode: WritingMode | 'sketch'
  canEdit: boolean
  onChange: (mode: WritingMode) => void
}) {
  const { t } = useTranslation()

  if (mode === 'sketch') {
    return (
      <button
        type="button"
        disabled={!canEdit}
        onClick={() => onChange('board')}
        className="mb-4 flex w-full cursor-pointer items-center gap-3 rounded-neo-lg border-2 border-line bg-paper p-3 text-start hover:bg-selected/35 disabled:cursor-default disabled:opacity-70"
      >
        <Type size={20} aria-hidden className="shrink-0 text-brand" />
        <span>
          <span className="block text-sm font-bold">{t('pages.mode.addTextBoxes')}</span>
          <span className="block text-xs text-ink-muted">{t('pages.mode.addTextBoxesHint')}</span>
        </span>
      </button>
    )
  }

  return (
    <fieldset className="mb-4 border-b border-line-subtle pb-4">
      <legend className="mb-2 text-xs font-bold text-ink-faint uppercase">
        {t('pages.mode.title')}
      </legend>
      <div role="radiogroup" aria-label={t('pages.mode.title')} className="space-y-1.5">
        {WRITING_MODES.map((m) => {
          const active = m === mode
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={!canEdit}
              onClick={() => !active && onChange(m)}
              className={cn(
                'flex w-full items-center gap-3 rounded-neo border-2 px-2.5 py-2 text-start transition-colors',
                canEdit ? 'cursor-pointer' : 'cursor-default opacity-80',
                active
                  ? 'border-line bg-selected/35 neo-shadow-sm'
                  : 'border-line-soft bg-paper hover:border-line',
              )}
            >
              <ModeIllustration mode={m} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">{t(`pages.mode.${m}`)}</span>
                <span className="block text-xs text-ink-muted">{t(`pages.mode.${m}Hint`)}</span>
              </span>
              {active && <Check size={15} aria-hidden className="shrink-0 text-brand" />}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
