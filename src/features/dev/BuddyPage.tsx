import { lazy, Suspense, useState } from 'react'
import { BuddySheet } from './BuddySheet'

// GSAP comes with it, so it is only loaded here.
const BuddyLife = lazy(() => import('./BuddyLife').then((m) => ({ default: m.BuddyLife })))

/**
 * Development only: Nota's life (gate 2) and its model sheet (gate 1). In English and left to
 * right whatever the app's language, like the other dev pages.
 */
export function BuddyPage() {
  const [tab, setTab] = useState<'life' | 'sheet'>('life')
  return (
    <main dir="ltr" lang="en" className="min-h-dvh bg-paper p-6 text-ink">
      <div className="mb-4 flex gap-2">
        {(['life', 'sheet'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            aria-pressed={t === tab}
            className={`rounded-full border-2 border-ink px-4 py-1.5 font-semibold ${t === tab ? 'bg-ink text-paper' : 'bg-surface'}`}
          >
            {t === 'life' ? 'Life' : 'Model sheet'}
          </button>
        ))}
      </div>
      {tab === 'sheet' ? (
        <BuddySheet />
      ) : (
        <Suspense>
          <BuddyLife />
        </Suspense>
      )}
    </main>
  )
}
