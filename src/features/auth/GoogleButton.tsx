import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, Button, buttonClasses } from '@/components/ui'
import { authRedirect, supabase } from '@/lib/supabase'
import { useAuth } from './authStore'
import { authErrorKey } from './errors'

const POPUP_NAME = 'mynota-google-signin'

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"
      />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z" />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"
      />
    </svg>
  )
}

function isInIframe(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

export function GoogleButton({ onError }: { onError: (key: string) => void }) {
  const { t } = useTranslation()
  const [loading, setLoading] = useState(false)
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null)
  const [popupRef, setPopupRef] = useState<Window | null>(null)

  useEffect(() => {
    if (!popupRef) return
    const sync = () => {
      void useAuth.getState().syncSession()
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key && e.key.includes('auth-token')) sync()
    }
    window.addEventListener('storage', onStorage)
    const timer = window.setInterval(() => {
      if (popupRef.closed) {
        window.clearInterval(timer)
        setPopupRef(null)
        setLoading(false)
        sync()
      }
    }, 400)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.clearInterval(timer)
    }
  }, [popupRef])

  async function handleClick() {
    setLoading(true)
    setBlockedUrl(null)
    const inFrame = isInIframe()

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: authRedirect('/auth/callback'),
        queryParams: { prompt: 'select_account' },
        skipBrowserRedirect: inFrame,
      },
    })

    if (error) {
      setLoading(false)
      onError(authErrorKey(error))
      return
    }

    if (inFrame) {
      if (!data?.url) {
        setLoading(false)
        onError('auth.errors.badOAuth')
        return
      }
      const w = 480
      const h = 640
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2))
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2))
      const popup = window.open(
        data.url,
        POPUP_NAME,
        `width=${w},height=${h},left=${left},top=${top},popup=yes`,
      )
      if (!popup || popup.closed) {
        setLoading(false)
        setBlockedUrl(data.url)
        return
      }
      setPopupRef(popup)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="secondary"
        fullWidth
        loading={loading}
        icon={<GoogleMark />}
        onClick={handleClick}
      >
        {t('auth.google')}
      </Button>
      {blockedUrl && (
        <Alert tone="warning">
          <div className="flex flex-col gap-2">
            <span>{t('auth.googlePopupBlocked')}</span>
            <a
              href={blockedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              {t('auth.openNewTab')}
            </a>
          </div>
        </Alert>
      )}
    </div>
  )
}

export function OrDivider() {
  const { t } = useTranslation()
  return (
    <div
      className="my-5 flex items-center gap-3 text-sm font-semibold text-ink-muted"
      role="separator"
    >
      <span className="h-0.5 flex-1 bg-line-soft" />
      {t('common.or')}
      <span className="h-0.5 flex-1 bg-line-soft" />
    </div>
  )
}
