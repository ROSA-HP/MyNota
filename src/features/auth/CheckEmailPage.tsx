import { useEffect, useState, type FormEvent } from 'react'
import type { ParseKeys } from 'i18next'
import { MailCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { Alert, Button, TextField, buttonClasses } from '@/components/ui'
import { authRedirect, supabase } from '@/lib/supabase'
import { AuthLayout } from './AuthLayout'
import { authErrorKey } from './errors'
import {
  clearPendingEmail,
  getPendingEmail,
  setPendingEmail,
  useResendCooldown,
} from './pendingEmail'
import { emailSchema } from './schemas'

export function CheckEmailPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const stateEmail = ((useLocation().state as { email?: string } | null)?.email ?? '').trim()
  const [prevStateEmail, setPrevStateEmail] = useState(stateEmail)
  const [email, setEmail] = useState(() => stateEmail || getPendingEmail())
  if (stateEmail && stateEmail !== prevStateEmail) {
    setPrevStateEmail(stateEmail)
    setEmail(stateEmail)
  }

  useEffect(() => {
    if (stateEmail) setPendingEmail(stateEmail)
  }, [stateEmail])

  const [code, setCode] = useState('')
  const [resending, setResending] = useState(false)
  const [resent, setResent] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState<ParseKeys | null>(null)
  const { remaining, start: startCooldown } = useResendCooldown()

  const cleanEmail = email.trim()

  async function resend() {
    setError(null)
    const parsedEmail = emailSchema.safeParse(cleanEmail)
    if (!parsedEmail.success) {
      setError('auth.errors.emailInvalid')
      return
    }
    setPendingEmail(parsedEmail.data)
    setResending(true)
    setResent(false)
    const { error: err } = await supabase.auth.resend({
      type: 'signup',
      email: parsedEmail.data,
      options: { emailRedirectTo: authRedirect('/auth/callback') },
    })
    setResending(false)
    if (err) {
      setError(authErrorKey(err))
      return
    }
    setResent(true)
    startCooldown()
  }

  async function verifyCode(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const parsedEmail = emailSchema.safeParse(cleanEmail)
    if (!parsedEmail.success) {
      setError('auth.errors.emailInvalid')
      return
    }
    const token = code.replace(/\s+/g, '')
    if (!/^\d{6}$/.test(token)) {
      setError('auth.checkEmail.codeInvalid')
      return
    }
    setPendingEmail(parsedEmail.data)
    setVerifying(true)
    const { error: err } = await supabase.auth.verifyOtp({
      email: parsedEmail.data,
      token,
      type: 'email',
    })
    setVerifying(false)
    if (err) {
      setError(authErrorKey(err))
      return
    }
    clearPendingEmail()
    navigate('/home', { replace: true })
  }

  return (
    <AuthLayout title={t('auth.checkEmail.title')}>
      <div className="flex flex-col gap-4">
        <div className="flex size-14 items-center justify-center rounded-neo-lg border-2 border-line bg-ch-mint text-on-color">
          <MailCheck size={28} aria-hidden />
        </div>
        <p className="text-ink-muted">
          {cleanEmail ? (
            <>{t('auth.checkEmail.body', { email: '⁨' + cleanEmail + '⁩' })}</>
          ) : (
            t('auth.checkEmail.bodyNoEmail')
          )}
        </p>
        {error && <Alert tone="danger">{t(error)}</Alert>}
        {resent && <Alert tone="success">{t('auth.checkEmail.resent')}</Alert>}

        <form onSubmit={verifyCode} noValidate className="flex flex-col gap-3">
          {!stateEmail && (
            <TextField
              label={t('common.email')}
              type="email"
              autoComplete="email"
              inputMode="email"
              ltr
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                setPendingEmail(e.target.value)
              }}
              required
            />
          )}
          <TextField
            label={t('auth.checkEmail.codeLabel')}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            ltr
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D+/g, '').slice(0, 6))}
            placeholder="000000"
          />
          <Button type="submit" fullWidth loading={verifying} disabled={!cleanEmail}>
            {t('auth.checkEmail.verifyCode')}
          </Button>
        </form>

        <Button
          type="button"
          variant="secondary"
          onClick={resend}
          loading={resending}
          disabled={!cleanEmail || remaining > 0}
        >
          {remaining > 0
            ? t('auth.checkEmail.resendIn', { seconds: remaining })
            : t('auth.checkEmail.resend')}
        </Button>

        <Link to="/sign-in" className={buttonClasses({ variant: 'ghost' })}>
          {t('auth.checkEmail.back')}
        </Link>
      </div>
    </AuthLayout>
  )
}

