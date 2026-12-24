import { useTranslation } from 'react-i18next'
import { Button, SelectField, toast } from '@/components/ui'
import { BUDDY_SIZES, useBuddy, type BuddySize } from '@/features/buddy/app/buddyStore'
import { cn } from '@/lib/cn'

const SWITCHES = ['show', 'play', 'sleep', 'sounds'] as const

function Switch({
  label,
  hint,
  on,
  disabled,
  onChange,
}: {
  label: string
  hint: string
  on: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className={cn(disabled && 'opacity-60')}>
        <p className="text-sm font-semibold">{label}</p>
        <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line transition-colors disabled:cursor-not-allowed disabled:opacity-60',
          on ? 'bg-brand' : 'bg-paper-sunken',
        )}
      >
        <span
          className={cn(
            'inline-block size-4 rounded-full bg-surface transition-transform',
            on ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0.5 rtl:-translate-x-0.5',
          )}
        />
      </button>
    </div>
  )
}

/** Nota, the study companion: shown or hidden, its size and its habits (Settings › Nota). */
export function NotaSection() {
  const { t } = useTranslation()
  const nota = useBuddy()
  return (
    <div className="flex flex-col gap-5">
      {SWITCHES.map((key) => (
        <Switch
          key={key}
          label={t(`buddy.prefs.${key}`)}
          hint={t(`buddy.prefs.${key}Hint`)}
          on={nota[key]}
          disabled={key !== 'show' && !nota.show}
          onChange={(on) => nota.set({ [key]: on })}
        />
      ))}
      <SelectField
        label={t('buddy.prefs.size')}
        value={nota.size}
        disabled={!nota.show}
        onChange={(e) => nota.set({ size: e.target.value as BuddySize })}
        options={BUDDY_SIZES.map((size) => ({
          value: size,
          label: t(`buddy.prefs.sizes.${size}`),
        }))}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={!Object.keys(nota.kept).length}
          onClick={() => {
            nota.set({ kept: {} })
            toast(t('buddy.prefs.resetDone'), 'success')
          }}
        >
          {t('buddy.prefs.reset')}
        </Button>
        <p className="min-w-0 flex-1 basis-48 text-xs text-ink-muted">
          {t('buddy.prefs.resetHint')}
        </p>
      </div>
    </div>
  )
}
