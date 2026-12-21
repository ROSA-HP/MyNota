import { useEffect } from 'react'
import { FileText, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate } from 'react-router'
import { Alert, Panel, Spinner, buttonClasses } from '@/components/ui'
import { useAuth } from '@/features/auth/authStore'
import { useOverview } from '@/features/study/overviewStore'
import { useAppSettings } from '@/lib/appSettings'

/**
 * Top-level `/pages` entry from the global sidebar: jumps straight to the student's
 * most recent notebook/map Pages view, or offers a clean starter state when no maps exist yet.
 */
export function PagesIndexPage() {
  const { t } = useTranslation()
  const userId = useAuth((s) => s.session?.user.id)
  const status = useOverview((s) => s.status)
  const data = useOverview((s) => s.data)
  const pagesEnabled = useAppSettings((s) => s.pagesEnabled)

  useEffect(() => {
    void useAppSettings.getState().load()
    if (userId && (status === 'idle' || status === 'error')) {
      void useOverview.getState().load(userId)
    }
  }, [userId, status])

  if (!pagesEnabled) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8">
        <Panel className="flex flex-col items-start gap-4 p-6 sm:p-8">
          <h1 className="text-2xl font-bold">{t('pages.disabledTitle')}</h1>
          <p className="text-ink-muted">{t('pages.disabledBody')}</p>
          <Link to="/library" className={buttonClasses({})}>
            {t('ws.backToLibrary')}
          </Link>
        </Panel>
      </div>
    )
  }

  if (status === 'error' && !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8">
        <Alert tone="danger">
          {t('home.loadFailed')}{' '}
          <button
            type="button"
            className="cursor-pointer font-semibold underline"
            onClick={() => userId && void useOverview.getState().load(userId)}
          >
            {t('library.retry')}
          </button>
        </Alert>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size={28} />
      </div>
    )
  }

  const firstMap = data.maps[0]
  if (firstMap) {
    return <Navigate to={`/maps/${firstMap.id}/pages`} replace />
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8">
      <Panel className="flex flex-col items-start gap-4 p-6 sm:p-8">
        <span className="flex size-12 items-center justify-center rounded-neo border-2 border-line bg-ch-mint text-ink">
          <FileText size={24} aria-hidden />
        </span>
        <h1 className="text-2xl font-bold tracking-tight">{t('home.pagesBar.title')}</h1>
        <p className="max-w-xl text-ink-muted">{t('home.pagesBar.subtitle')}</p>
        <div className="flex flex-wrap gap-3">
          <Link to="/new" className={buttonClasses({})}>
            <Plus size={18} aria-hidden />
            {t('library.newMap')}
          </Link>
          <Link to="/library" className={buttonClasses({ variant: 'secondary' })}>
            {t('nav.library')}
          </Link>
        </div>
      </Panel>
    </div>
  )
}
