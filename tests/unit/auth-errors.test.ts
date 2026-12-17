import { AuthApiError, AuthError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { authErrorKey, parseCallbackUrlError, sanitizeNextPath } from '@/features/auth/errors'

function apiError(message: string, status: number, code?: string) {
  return new AuthApiError(message, status, code)
}

describe('authErrorKey', () => {
  it('maps network failures', () => {
    expect(authErrorKey(new TypeError('Failed to fetch'))).toBe('auth.errors.network')
  })

  it('maps provider and signup configuration errors clearly', () => {
    expect(authErrorKey(apiError('Unsupported provider: provider is not enabled', 400, 'validation_failed'))).toBe(
      'auth.errors.providerDisabled',
    )
    expect(authErrorKey(apiError('Provider disabled', 400, 'provider_disabled'))).toBe(
      'auth.errors.providerDisabled',
    )
    expect(authErrorKey(apiError('Signups not allowed', 422, 'signup_disabled'))).toBe(
      'auth.errors.signupDisabled',
    )
    expect(authErrorKey(apiError('Email logins disabled', 400, 'email_provider_disabled'))).toBe(
      'auth.errors.emailProviderDisabled',
    )
  })

  it('maps SMTP / email send failures and OTP / PKCE expiry codes', () => {
    expect(
      authErrorKey(apiError('Error sending confirmation mail', 500, 'unexpected_failure')),
    ).toBe('auth.errors.emailSendFailed')
    expect(authErrorKey(apiError('Error sending email', 500))).toBe('auth.errors.emailSendFailed')
    expect(authErrorKey(apiError('Token expired', 403, 'otp_expired'))).toBe(
      'auth.errors.otpExpired',
    )
    expect(authErrorKey(apiError('Flow state not found', 400, 'flow_state_not_found'))).toBe(
      'auth.errors.flowStateExpired',
    )
    expect(authErrorKey(apiError('Flow state expired', 400, 'flow_state_expired'))).toBe(
      'auth.errors.flowStateExpired',
    )
    expect(authErrorKey(apiError('Bad oauth state', 400, 'bad_oauth_state'))).toBe(
      'auth.errors.badOAuth',
    )
  })

  it('preserves username taken and rate-limit mappings', () => {
    expect(
      authErrorKey(apiError('Database error saving new user', 500, 'unexpected_failure')),
    ).toBe('auth.errors.usernameTaken')
    expect(authErrorKey(apiError('Too many', 429, 'over_email_send_rate_limit'))).toBe(
      'auth.errors.rateLimited',
    )
    expect(authErrorKey(new AuthError('Unknown'))).toBe('common.errorGeneric')
  })
})

describe('parseCallbackUrlError', () => {
  it('returns null when no error parameters exist', () => {
    expect(parseCallbackUrlError('?code=abc', '')).toBeNull()
  })

  it('extracts query errors and maps oauth cancellation or expiry', () => {
    expect(
      parseCallbackUrlError('?error=access_denied&error_description=User+cancelled', ''),
    ).toMatchObject({
      error: 'access_denied',
      key: 'auth.errors.oauthCancelled',
    })
    expect(
      parseCallbackUrlError('', '#error=access_denied&error_code=otp_expired&error_description=Link+expired'),
    ).toMatchObject({
      errorCode: 'otp_expired',
      key: 'auth.errors.otpExpired',
    })
    expect(
      parseCallbackUrlError('?error=server_error&error_code=flow_state_expired', ''),
    ).toMatchObject({
      key: 'auth.errors.flowStateExpired',
    })
  })
})

describe('sanitizeNextPath', () => {
  it('allows safe in-app relative paths and rejects open redirects', () => {
    expect(sanitizeNextPath('/library?tab=shared')).toBe('/library?tab=shared')
    expect(sanitizeNextPath(null)).toBe('/home')
    expect(sanitizeNextPath('https://evil.example')).toBe('/home')
    expect(sanitizeNextPath('//evil.example')).toBe('/home')
    expect(sanitizeNextPath('/\\evil.example')).toBe('/home')
    expect(sanitizeNextPath('/home\nLocation: https://evil.example')).toBe('/home')
  })
})
