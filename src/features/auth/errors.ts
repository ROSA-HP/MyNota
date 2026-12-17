import { AuthError, isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js'
import type { ParseKeys } from 'i18next'

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

/** Ensures redirect targets stay within the app and cannot become open redirects. */
export function sanitizeNextPath(next: string | null | undefined, fallback = '/home'): string {
  if (!next) return fallback
  const trimmed = next.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return fallback
  if (hasControlChars(trimmed)) return fallback
  return trimmed
}

/** Maps a Supabase auth error code (and optional server message) to a translation key. */
export function mapAuthCodeToKey(code?: string | null, message?: string | null): ParseKeys | null {
  switch (code) {
    case 'invalid_credentials':
      return 'auth.errors.invalidCredentials'
    case 'email_not_confirmed':
      return 'auth.errors.emailNotConfirmed'
    case 'user_already_exists':
    case 'email_exists':
      return 'auth.errors.emailTaken'
    case 'weak_password':
      return 'auth.errors.passwordWeak'
    case 'email_address_invalid':
      return 'auth.errors.emailInvalid'
    case 'provider_disabled':
      return 'auth.errors.providerDisabled'
    case 'signup_disabled':
      return 'auth.errors.signupDisabled'
    case 'email_provider_disabled':
      return 'auth.errors.emailProviderDisabled'
    case 'otp_expired':
      return 'auth.errors.otpExpired'
    case 'flow_state_not_found':
    case 'flow_state_expired':
      return 'auth.errors.flowStateExpired'
    case 'bad_oauth_callback':
    case 'bad_oauth_state':
      return 'auth.errors.badOAuth'
    case 'validation_failed':
      if (message && /provider is not enabled/i.test(message)) {
        return 'auth.errors.providerDisabled'
      }
      return null
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
    case 'over_sms_send_rate_limit':
      return 'auth.errors.rateLimited'
    case 'unexpected_failure':
      // The profile trigger rejects a username taken between the availability check and submit.
      if (message && /database error saving new user/i.test(message)) {
        return 'auth.errors.usernameTaken'
      }
      if (message && /error sending (confirmation|recovery|magic link|email|invite)/i.test(message)) {
        return 'auth.errors.emailSendFailed'
      }
      return null
    default:
      return null
  }
}

/** Maps Supabase auth errors to translation keys. Never shows raw server messages in the UI. */
export function authErrorKey(error: unknown): ParseKeys {
  if (import.meta.env.DEV && error instanceof AuthError) {
    console.error('[auth]', {
      code: error.code,
      status: error.status,
      message: error.message,
    })
  }
  if (isAuthRetryableFetchError(error)) return 'auth.errors.network'
  if (error instanceof TypeError) return 'auth.errors.network' // fetch failed
  if (!(error instanceof AuthError)) return 'common.errorGeneric'

  const mapped = mapAuthCodeToKey(error.code, isAuthApiError(error) ? error.message : error.message)
  if (mapped) return mapped
  if (error.status === 429) return 'auth.errors.rateLimited'
  if (error.status === 500 && /error sending/i.test(error.message)) {
    return 'auth.errors.emailSendFailed'
  }
  return 'common.errorGeneric'
}

export interface CallbackUrlError {
  error: string | null
  errorCode: string | null
  errorDescription: string | null
  key: ParseKeys
}

/** Extracts OAuth / confirmation errors from either query string or URL hash. */
export function parseCallbackUrlError(search: string, hash: string): CallbackUrlError | null {
  const params = new URLSearchParams(search)
  const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)

  const error = params.get('error') ?? hashParams.get('error')
  const errorCode = params.get('error_code') ?? hashParams.get('error_code')
  const errorDescription = params.get('error_description') ?? hashParams.get('error_description')

  if (!error && !errorCode && !errorDescription) return null

  const mapped =
    mapAuthCodeToKey(errorCode ?? error, errorDescription) ??
    (error === 'access_denied' ? 'auth.errors.oauthCancelled' : 'auth.callback.failed')

  return {
    error,
    errorCode,
    errorDescription,
    key: mapped,
  }
}

