import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Alert, Spinner, buttonClasses } from '@/components/ui'
import { AuthLayout } from './AuthLayout'
import { useAuth } from './authStore'
import { parseCallbackUrlError } from './errors'
import { clearPendingEmail } from './pendingEmail'

const POPUP_NAME = 'mynota-google-signin'
const CALLBACK_TIMEOUT_MS = 12_000

/**
 * Landing page for email confirmation and Google sign-in links. supabase-js exchanges the
 * ?code= for a session on load (detectSessionInUrl); we wait for the result or a URL error.
 */
export function AuthCallbackPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const status = useAuth((s) => s.status)
  const [timedOut, setTimedOut] = useState(false)

  const urlError = useMemo(
    () => parseCallbackUrlError(window.location.search, window.location.hash),
    [],
  )

  useEffect(() => {
    if (import.meta.env.DEV && urlError) {
      console.error('[auth/callback]', {
        error: urlError.error,
        errorCode: urlError.errorCode,
        errorDescription: urlError.errorDescription,
      })
    }
  }, [urlError])

  useEffect(() => {
    if (urlError || status !== 'loading') return
    const timer = window.setTimeout(() => setTimedOut(true), CALLBACK_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [status, urlError])

  useEffect(() => {
    if (urlError || status !== 'signedIn') return
    clearPendingEmail()
    if (window.opener && window.name === POPUP_NAME) {
      window.close()
    }
    navigate('/home', { replace: true })
  }, [status, urlError, navigate])

  const failed = Boolean(urlError) || timedOut || status === 'signedOut'
  const showResend =
    urlError?.key === 'auth.errors.otpExpired' || urlError?.key === 'auth.errors.flowStateExpired'

  const message = urlError
    ? t(urlError.key)
    : timedOut
      ? t('auth.callback.timedOut')
      : t('auth.callback.failed')

  return (
    <AuthLayout title={failed ? t('auth.callback.failed') : t('auth.callback.working')}>
      {failed ? (
        <div className="flex flex-col gap-4">
          <Alert tone="danger">{message}</Alert>
          <div className="flex flex-wrap gap-3">
            <Link to="/sign-in" className={buttonClasses({ variant: 'secondary' })}>
              {t('auth.callback.back')}
            </Link>
            {showResend && (
              <Link to="/check-email" className={buttonClasses({ variant: 'ghost' })}>
                {t('auth.callback.resend')}
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="flex justify-center py-6">
          <Spinner size={28} />
        </div>
      )}
    </AuthLayout>
  )
}

