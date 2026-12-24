import { lazy, Suspense } from 'react'
import { Navigate, createBrowserRouter } from 'react-router'
import { Spinner } from '@/components/ui'
import { AdminLayout } from '@/features/admin/AdminLayout'
import { LoginsPage, MapsPage, ReportsPage, SharingPage } from '@/features/admin/ModerationPages'
import {
  AiJobsPage,
  AuditPage,
  ErrorsPage,
  OverviewPage,
  SystemPage,
} from '@/features/admin/SimplePages'
import { UserDetailPage, UsersPage } from '@/features/admin/UsersPages'
import { AuthCallbackPage } from '@/features/auth/AuthCallbackPage'
import { AuthConfirmPage } from '@/features/auth/AuthConfirmPage'
import { CheckEmailPage } from '@/features/auth/CheckEmailPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { SignInPage } from '@/features/auth/SignInPage'
import { SignUpPage } from '@/features/auth/SignUpPage'
import { FlashcardsPage } from '@/features/flashcards/FlashcardsPage'
import { LegalPage } from '@/features/legal/LegalPage'
import { HomePage } from '@/features/home/HomePage'
import { LandingPage } from '@/features/landing/LandingPage'
import { LibraryPage } from '@/features/library/LibraryPage'
import { NewMapPage } from '@/features/new-map/NewMapPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { LinkPage } from '@/features/sharing/LinkPage'
import { BuddyLayout } from '@/features/buddy/BuddyLayout'
import { DeckPage } from '@/features/study/deck/DeckPage'
import { StudyPage } from '@/features/study/StudyPage'
import { WorkspacePage } from '@/features/workspace/WorkspacePage'
import { AppShell } from './AppShell'
import { RedirectIfAuthed, RequireAuth } from './guards'
import { NotFoundPage } from './NotFoundPage'
import { RouteError } from './RouteError'

const LazyPagesRoute = lazy(() =>
  import('@/features/pages/PagesRoute').then((m) => ({ default: m.PagesRoute })),
)

function PagesFallback() {
  return (
    <div className="flex h-dvh items-center justify-center bg-paper">
      <Spinner size={28} />
    </div>
  )
}

export const router = createBrowserRouter([
  {
    // A crash on any page shows RouteError (and is reported) instead of a blank screen.
    errorElement: <RouteError />,
    // Nota lives above the pages, so that it stays when you move from one to the next.
    element: <BuddyLayout />,
    children: [
      {
        path: '/',
        element: (
          <RedirectIfAuthed>
            <LandingPage />
          </RedirectIfAuthed>
        ),
      },
      {
        path: '/sign-in',
        element: (
          <RedirectIfAuthed>
            <SignInPage />
          </RedirectIfAuthed>
        ),
      },
      {
        path: '/sign-up',
        element: (
          <RedirectIfAuthed>
            <SignUpPage />
          </RedirectIfAuthed>
        ),
      },
      { path: '/check-email', element: <CheckEmailPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/auth/callback', element: <AuthCallbackPage /> },
      { path: '/auth/confirm', element: <AuthConfirmPage /> },
      { path: '/privacy', element: <LegalPage kind="privacy" /> },
      { path: '/terms', element: <LegalPage kind="terms" /> },
      // A map shared by link: open to everyone (read only); signing in unlocks join / copy / report.
      { path: '/s/:token', element: <LinkPage /> },
      {
        element: (
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        ),
        children: [
          { path: '/home', element: <HomePage /> },
          { path: '/library', element: <LibraryPage /> },
          // Pages live in the library now; old links and bookmarks still work.
          { path: '/pages', element: <Navigate to="/library?show=lessons" replace /> },
          { path: '/flashcards', element: <FlashcardsPage /> },
          { path: '/maps/:mapId/deck', element: <DeckPage /> },
          { path: '/settings', element: <SettingsPage /> },
          {
            path: '/admin',
            element: <AdminLayout />,
            children: [
              { index: true, element: <OverviewPage /> },
              { path: 'users', element: <UsersPage /> },
              { path: 'users/:userId', element: <UserDetailPage /> },
              { path: 'maps', element: <MapsPage /> },
              { path: 'sharing', element: <SharingPage /> },
              { path: 'reports', element: <ReportsPage /> },
              { path: 'logins', element: <LoginsPage /> },
              { path: 'ai', element: <AiJobsPage /> },
              { path: 'errors', element: <ErrorsPage /> },
              { path: 'audit', element: <AuditPage /> },
              { path: 'system', element: <SystemPage /> },
            ],
          },
        ],
      },
      {
        path: '/new',
        element: (
          <RequireAuth>
            <NewMapPage />
          </RequireAuth>
        ),
      },
      {
        path: '/maps/:mapId',
        element: (
          <RequireAuth>
            <WorkspacePage />
          </RequireAuth>
        ),
      },
      {
        path: '/maps/:mapId/pages',
        element: (
          <RequireAuth>
            <Suspense fallback={<PagesFallback />}>
              <LazyPagesRoute />
            </Suspense>
          </RequireAuth>
        ),
      },
      {
        path: '/maps/:mapId/pages/:pageId',
        element: (
          <RequireAuth>
            <Suspense fallback={<PagesFallback />}>
              <LazyPagesRoute />
            </Suspense>
          </RequireAuth>
        ),
      },
      {
        path: '/maps/:mapId/study',
        element: (
          <RequireAuth>
            <StudyPage />
          </RequireAuth>
        ),
      },
      // Development only: the canvas with a sample map, no account (left out of builds).
      ...(import.meta.env.DEV
        ? [
            {
              path: '/dev/canvas',
              lazy: () =>
                import('@/features/dev/CanvasPlayground').then((m) => ({
                  Component: m.CanvasPlayground,
                })),
            },
            {
              path: '/dev/theme',
              lazy: () =>
                import('@/features/dev/ThemePreviewPage').then((m) => ({
                  Component: m.ThemePreviewPage,
                })),
            },
            {
              path: '/dev/notebook',
              lazy: () =>
                import('@/features/dev/NotebookGalleryPage').then((m) => ({
                  Component: m.NotebookGalleryPage,
                })),
            },
            {
              path: '/dev/buddy',
              lazy: () =>
                import('@/features/dev/BuddyPage').then((m) => ({ Component: m.BuddyPage })),
            },
            {
              path: '/dev/layout',
              lazy: () =>
                import('@/features/dev/LayoutGalleryPage').then((m) => ({
                  Component: m.LayoutGalleryPage,
                })),
            },
          ]
        : []),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
