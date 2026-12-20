import { FileText, Network } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useAppSettings } from '@/lib/appSettings'
import { cn } from '@/lib/cn'

interface ViewSwitchProps {
  mode: 'map' | 'pages'
  mapId?: string
  onChange?: (mode: 'map' | 'pages') => void
  className?: string
}

/** Top-bar segmented switch between the visual Map view and the Pages notebook view. */
export function ViewSwitch({ mode, mapId, onChange, className }: ViewSwitchProps) {
  const { t } = useTranslation()
  const pagesEnabled = useAppSettings((s) => s.pagesEnabled)
  if (!pagesEnabled) return null

  const base =
    'inline-flex min-h-8 items-center gap-1 rounded-[7px] px-2 text-xs font-bold transition-colors whitespace-nowrap sm:gap-1.5 sm:px-2.5'
  const active = 'bg-selected text-selected-ink'
  const idle = 'text-ink-muted hover:text-ink'

  return (
    <div
      role="group"
      aria-label={t('pages.viewSwitch.label')}
      className={cn(
        'inline-flex shrink-0 items-center rounded-neo border-2 border-line bg-paper-sunken p-0.5 neo-shadow-sm',
        className,
      )}
    >
      {mapId ? (
        <>
          <Link
            to={`/maps/${mapId}`}
            aria-current={mode === 'map' ? 'page' : undefined}
            className={cn(base, mode === 'map' ? active : idle)}
          >
            <Network size={14} aria-hidden />
            <span>{t('pages.viewSwitch.map')}</span>
          </Link>
          <Link
            to={`/maps/${mapId}/pages`}
            aria-current={mode === 'pages' ? 'page' : undefined}
            className={cn(base, mode === 'pages' ? active : idle)}
          >
            <FileText size={14} aria-hidden />
            <span>{t('pages.viewSwitch.pages')}</span>
          </Link>
        </>
      ) : (
        <>
          <button
            type="button"
            aria-pressed={mode === 'map'}
            onClick={() => onChange?.('map')}
            className={cn(base, 'cursor-pointer', mode === 'map' ? active : idle)}
          >
            <Network size={14} aria-hidden />
            <span>{t('pages.viewSwitch.map')}</span>
          </button>
          <button
            type="button"
            aria-pressed={mode === 'pages'}
            onClick={() => onChange?.('pages')}
            className={cn(base, 'cursor-pointer', mode === 'pages' ? active : idle)}
          >
            <FileText size={14} aria-hidden />
            <span>{t('pages.viewSwitch.pages')}</span>
          </button>
        </>
      )}
    </div>
  )
}
