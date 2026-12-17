import { useCallback, useEffect, useState } from 'react'

const PENDING_EMAIL_KEY = 'mynota.pendingEmail'
const RESEND_UNTIL_KEY = 'mynota.resendUntil'
const COOLDOWN_SECONDS = 60

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

export function getPendingEmail(): string {
  return safeStorage()?.getItem(PENDING_EMAIL_KEY) ?? ''
}

export function setPendingEmail(email: string): void {
  const clean = email.trim()
  const storage = safeStorage()
  if (!storage || !clean) return
  storage.setItem(PENDING_EMAIL_KEY, clean)
}

export function clearPendingEmail(): void {
  safeStorage()?.removeItem(PENDING_EMAIL_KEY)
  safeStorage()?.removeItem(RESEND_UNTIL_KEY)
}

export function getResendRemaining(): number {
  const raw = safeStorage()?.getItem(RESEND_UNTIL_KEY)
  if (!raw) return 0
  const until = Number(raw)
  if (!Number.isFinite(until)) return 0
  return Math.max(0, Math.ceil((until - Date.now()) / 1000))
}

export function startResendCooldown(seconds = COOLDOWN_SECONDS): number {
  const storage = safeStorage()
  const until = Date.now() + seconds * 1000
  storage?.setItem(RESEND_UNTIL_KEY, String(until))
  return seconds
}

export function useResendCooldown() {
  const [remaining, setRemaining] = useState(() => getResendRemaining())

  useEffect(() => {
    if (remaining <= 0) return
    const timer = window.setInterval(() => {
      const next = getResendRemaining()
      setRemaining(next)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [remaining])

  const start = useCallback((seconds = COOLDOWN_SECONDS) => {
    setRemaining(startResendCooldown(seconds))
  }, [])

  return { remaining, start }
}
