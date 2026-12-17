import { useEffect, useState, type FormEvent } from 'react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Alert, Button, PasswordField, Spinner, toast } from '@/components/ui'
import { supabase } from '@/lib/supabase'
import { AuthLayout } from './AuthLayout'
import { useAuth } from './authStore'
import { authErrorKey } from './errors'
import { passwordSchema } from './schemas'

const verifyRecoveryOnce = new Map<string, Promise<{ key: ParseKeys | null }>>()

function verifyRecoveryTokenHash(tokenHash: string): Promise<{ key: ParseKeys | null }> {
  const existing = verifyRecoveryOnce.get(tokenHash)
  if (existing) return existing
  const promise = supabase.auth
    .verifyOtp({ token_hash: tokenHash, type: 'recovery' })
    .then(({ error }) => ({ key: error ? authErrorKey(error) : null }))
  verifyRecoveryOnce.set(tokenHash, promise)
  return promise
}

export function ResetPasswordPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const status = useAuth((s) => s.status)

  const tokenHash = params.get('token_hash')
  const rawType = params.get('type')
  const hasRecoveryTokenHash = Boolean(tokenHash && rawType === 'recovery')

  const [verifying, setVerifying] = useState(hasRecoveryTokenHash)
  const [linkError, setLinkError] = useState<ParseKeys | null>(null)
  const [password, setPassword] = useState('')
  const [fieldError, setFieldError] = useState<ParseKeys | null>(null)
  const [error, setError] = useState<ParseKeys | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!hasRecoveryTokenHash || !tokenHash) return
    let alive = true
    void verifyRecoveryTokenHash(tokenHash).then(({ key }) => {
      if (!alive) return
      setVerifying(false)
      if (key) {
        setLinkError(key)
        return
      }
      useAuth.setState({ recovering: true })
    })
    return () => {
      alive = false
    }
  }, [hasRecoveryTokenHash, tokenHash])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const parsed = passwordSchema.safeParse(password)
    if (!parsed.success) {
      setFieldError('auth.errors.passwordTooShort')
      return
    }
    setFieldError(null)
    setLoading(true)
    const { error: err } = await supabase.auth.updateUser({ password: parsed.data })
    setLoading(false)
    if (err) {
      setError(authErrorKey(err))
      return
    }
    useAuth.setState({ recovering: false })
    toast(t('auth.reset.done'), 'success')
    navigate('/home', { replace: true })
  }

  return (
    <AuthLayout title={t('auth.reset.title')}>
      {verifying || (status === 'loading' && !linkError) ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : linkError || status === 'signedOut' ? (
        <div className="flex flex-col gap-4">
          <Alert tone="danger">{t(linkError ?? 'auth.reset.invalidLink')}</Alert>
          <Link to="/forgot-password" className="-my-3 py-3 font-bold underline underline-offset-4">
            {t('auth.forgot.title')}
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error && <Alert tone="danger">{t(error)}</Alert>}
          <PasswordField
            label={t('auth.reset.newPassword')}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={t('auth.signUp.passwordHint')}
            error={fieldError ? t(fieldError) : null}
            required
          />
          <Button type="submit" fullWidth loading={loading}>
            {t('auth.reset.submit')}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}

