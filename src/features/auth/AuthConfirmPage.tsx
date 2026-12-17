import { useEffect, useState } from 'react'
import type { EmailOtpType } from '@supabase/supabase-js'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Alert, Spinner, buttonClasses } from '@/components/ui'
import { supabase } from '@/lib/supabase'
import { AuthLayout } from './AuthLayout'
import { useAuth } from './authStore'
import { authErrorKey, sanitizeNextPath } from './errors'
import { clearPendingEmail } from './pendingEmail'

const OTP_TYPES: ReadonlySet<EmailOtpType> = new Set([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
])

const verifyTokenHashOnce = new Map<string, Promise<{ key: ParseKeys | null }>>()

function verifyTokenHash(tokenHash: string, type: EmailOtpType): Promise<{ key: ParseKeys | null }> {
  const cacheKey = `${type}:${tokenHash}`
  const existing = verifyTokenHashOnce.get(cacheKey)
  if (existing) return existing

  const promise = supabase.auth
    .verifyOtp({ token_hash: tokenHash, type })
    .then(({ error }) => ({ key: error ? authErrorKey(error) : null }))
  verifyTokenHashOnce.set(cacheKey, promise)
  return promise
}

/**
 * Cross-device verification landing route for Supabase email templates using `token_hash`.
 * Works even when opened in a different browser or phone because it does not rely on a local PKCE verifier.
 */
export function AuthConfirmPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const tokenHash = params.get('token_hash')
  const rawType = params.get('type')
  const type = rawType && OTP_TYPES.has(rawType as EmailOtpType) ? (rawType as EmailOtpType) : null
  const next = params.get('next')

  const [errorKey, setErrorKey] = useState<ParseKeys | null>(() =>
    tokenHash && type ? null : 'auth.callback.failed',
  )

  useEffect(() => {
    if (!tokenHash || !type) return
    let alive = true
    void verifyTokenHash(tokenHash, type).then(({ key }) => {
      if (!alive) return
      if (key) {
        setErrorKey(key)
        return
      }
      clearPendingEmail()
      if (type === 'recovery') {
        useAuth.setState({ recovering: true })
        navigate('/reset-password', { replace: true })
        return
      }
      navigate(sanitizeNextPath(next, '/home'), { replace: true })
    })
    return () => {
      alive = false
    }
  }, [tokenHash, type, next, navigate])

  const failed = errorKey !== null

  return (
    <AuthLayout title={failed ? t('auth.callback.failed') : t('auth.callback.working')}>
      {failed ? (
        <div className="flex flex-col gap-4">
          <Alert tone="danger">{t(errorKey)}</Alert>
          <div className="flex flex-wrap gap-3">
            <Link to="/sign-in" className={buttonClasses({ variant: 'secondary' })}>
              {t('auth.callback.back')}
            </Link>
            <Link to="/check-email" className={buttonClasses({ variant: 'ghost' })}>
              {t('auth.callback.resend')}
            </Link>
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
