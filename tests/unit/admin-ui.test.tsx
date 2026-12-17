import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { ProfileRow } from '@/lib/database.types'

// The admin area (Phase 7.3): who gets in, that a page shows what the database returns,
// and that `supabase.rpc` keeps its `this` binding when called through `adminApi`.
const calls: Array<[string, unknown]> = []
let rpcError: { message: string; code?: string; status?: number } | null = null

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rest: {
      rpc: (fn: string, args: unknown) => {
        calls.push([fn, args])
        if (rpcError) return Promise.resolve({ data: null, error: rpcError })
        if (fn === 'admin_overview')
          return Promise.resolve({
            data: {
              users: 1234,
              active_7d: 56,
              studying_7d: 40,
              suspended: 2,
              maps: 300,
              maps_7d: 12,
              blocks: 9000,
              reviews_7d: 777,
              public_links: 5,
              open_reports: 3,
              source_bytes: 3 * 1024 * 1024,
              signups: [{ day: '2026-10-30', count: 4 }],
            },
            error: null,
          })
        return Promise.resolve({ data: null, error: { message: 'admins only', code: '42501' } })
      },
    },
    rpc(
      this: { rest: { rpc: (fn: string, args: unknown) => Promise<unknown> } },
      fn: string,
      args: unknown,
    ) {
      // Unbound calls lose `this` and throw, catching detached `supabase.rpc` regressions.
      return this.rest.rpc(fn, args)
    },
    auth: {},
  },
}))

// jsdom has no matchMedia (the theme code asks for the system color scheme).
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
})) as unknown as typeof window.matchMedia

await import('@/lib/i18n')
const { useAuth } = await import('@/features/auth/authStore')
const { AdminLayout } = await import('@/features/admin/AdminLayout')
const { OverviewPage, AuditPage } = await import('@/features/admin/SimplePages')

const profile = (role: 'student' | 'admin') =>
  ({ id: 'u1', role, status: 'active', username: 'boss', name: 'Boss' }) as ProfileRow

function show(path = '/admin') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="audit" element={<AuditPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  calls.length = 0
  rpcError = null
})

describe('admin area', () => {
  it('is closed to students', () => {
    useAuth.setState({ profile: profile('student'), mfaVerified: true })
    show()
    expect(screen.getByText('This area is for MyNota admins only.')).toBeInTheDocument()
  })

  it('asks admins without a two-factor session to set it up', () => {
    useAuth.setState({ profile: profile('admin'), mfaVerified: false })
    show()
    expect(screen.getByText(/needs two-factor sign-in/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Security settings' })).toHaveAttribute(
      'href',
      '/settings#security',
    )
    expect(calls).toHaveLength(0) // nothing was asked of the database
  })

  it('shows the overview to verified admins', async () => {
    useAuth.setState({ profile: profile('admin'), mfaVerified: true })
    show()
    expect(await screen.findByText('1,234')).toBeInTheDocument()
    expect(screen.getByText('3 MB')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open reports/ })).toHaveAttribute(
      'href',
      '/admin/reports',
    )
    expect(calls.map((c) => c[0])).toEqual(['admin_overview'])
  })

  it('shows permission-denied guidance, security link, raw details, and retries on 42501', async () => {
    useAuth.setState({ profile: profile('admin'), mfaVerified: true })
    show('/admin/audit')
    expect(await screen.findByText(/Database permission denied/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Security settings' })).toHaveAttribute(
      'href',
      '/settings#security',
    )
    expect(screen.getByText(/\[42501\] admins only/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/Database permission denied/)).toBeInTheDocument()
    expect(calls.map((c) => c[0])).toEqual(['admin_audit', 'admin_audit'])
  })

  it('maps missing RPC codes (PGRST202 and 42883) to migration guidance', async () => {
    useAuth.setState({ profile: profile('admin'), mfaVerified: true })
    rpcError = { message: 'Could not find function', code: 'PGRST202' }
    show('/admin')
    expect(await screen.findByText(/admin database functions are missing/)).toBeInTheDocument()
    cleanup()

    rpcError = { message: 'function admin_overview() does not exist', code: '42883' }
    show('/admin')
    expect(await screen.findByText(/admin database functions are missing/)).toBeInTheDocument()
  })

  it('maps expired session codes (PGRST301 and HTTP 401) cleanly', async () => {
    useAuth.setState({ profile: profile('admin'), mfaVerified: true })
    rpcError = { message: 'JWT expired', code: 'PGRST301' }
    show('/admin')
    expect(await screen.findByText(/Your session has expired/)).toBeInTheDocument()
    cleanup()

    rpcError = { message: 'Unauthorized', status: 401 }
    show('/admin')
    expect(await screen.findByText(/Your session has expired/)).toBeInTheDocument()
  })

  it('shows MN400 and MN404 messages directly', async () => {
    useAuth.setState({ profile: profile('admin'), mfaVerified: true })
    rpcError = { message: 'User not found', code: 'MN404' }
    show('/admin')
    expect(await screen.findByText('User not found')).toBeInTheDocument()
    cleanup()

    rpcError = { message: 'Reason too short', code: 'MN400' }
    show('/admin')
    expect(await screen.findByText('Reason too short')).toBeInTheDocument()
  })
})

