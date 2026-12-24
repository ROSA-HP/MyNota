import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router'
import { useAuth } from '@/features/auth/authStore'
import { reportError } from '@/lib/errors/report'
import { screenOf, useBuddy } from './app/buddyStore'

/** Everything that draws and moves Nota comes after the page itself. */
const Buddy = lazy(() => import('./app/Buddy').then((m) => ({ default: m.Buddy })))

/** Nota may fail, the app may not. */
class Quietly extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: unknown) {
    reportError('render', error)
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

function Companion() {
  const { pathname } = useLocation()
  const show = useBuddy((s) => s.show)
  const userId = useAuth((s) =>
    s.status === 'signedIn' && !s.mfaNeeded ? s.session?.user.id : undefined,
  )
  const here = show && !!userId && screenOf(pathname) !== null
  const [calm, setCalm] = useState(false)
  useEffect(() => {
    if (!here || calm) return
    // Older Safari has no idle callback.
    if (!('requestIdleCallback' in window)) {
      const id = setTimeout(() => setCalm(true), 1200)
      return () => clearTimeout(id)
    }
    const id = requestIdleCallback(() => setCalm(true), { timeout: 2500 })
    return () => cancelIdleCallback(id)
  }, [here, calm])
  if (!here || !calm) return null
  return (
    <Quietly>
      <Suspense fallback={null}>
        <Buddy key={userId} userId={userId} />
      </Suspense>
    </Quietly>
  )
}

export function BuddyLayout() {
  return (
    <>
      <Outlet />
      <Companion />
    </>
  )
}
