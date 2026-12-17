import { useState } from 'react'
import { Moon, Sparkles, Sun } from 'lucide-react'
import { Alert, Badge, Button, Logo, Panel, TextField } from '@/components/ui'
import { MapPreviewArt } from '@/features/library/MapPreviewArt'
import { usePreferences } from '@/features/settings/preferencesStore'
import { LANGUAGES, resolveTheme } from '@/lib/preferences'

const SURFACES = [
  { name: '--paper-sunken', cls: 'bg-paper-sunken' },
  { name: '--paper', cls: 'bg-paper' },
  { name: '--surface', cls: 'bg-surface' },
  { name: '--surface-overlay', cls: 'bg-surface-overlay' },
  { name: '--surface-muted', cls: 'bg-surface-muted' },
  { name: '--input-bg', cls: 'bg-input-bg' },
] as const

const CHAPTERS = [
  { name: 'yellow', cls: 'bg-ch-yellow' },
  { name: 'coral', cls: 'bg-ch-coral' },
  { name: 'sky', cls: 'bg-ch-sky' },
  { name: 'mint', cls: 'bg-ch-mint' },
  { name: 'lavender', cls: 'bg-ch-lavender' },
  { name: 'pink', cls: 'bg-ch-pink' },
  { name: 'orange', cls: 'bg-ch-orange' },
  { name: 'lime', cls: 'bg-ch-lime' },
] as const

const RATINGS = [
  { label: 'Again', tone: 'bg-danger-soft text-danger border-line' },
  { label: 'Hard', tone: 'bg-warning-soft text-warning border-line' },
  { label: 'Good', tone: 'bg-success-soft text-success border-line' },
  { label: 'Easy', tone: 'bg-info-soft text-info border-line' },
] as const

/** Development-only specimen page for inspecting light & dark theme tokens and contrast. */
export function ThemePreviewPage() {
  const theme = usePreferences((s) => s.theme)
  const language = usePreferences((s) => s.language)
  const toggleTheme = usePreferences((s) => s.toggleTheme)
  const setLanguage = usePreferences((s) => s.setLanguage)
  const resolved = resolveTheme(theme)
  const [sampleText, setSampleText] = useState('Maxwell’s equations & wave optics')

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-paper text-ink">
      <div className="mynota-aurora absolute inset-x-0 top-0 h-80" aria-hidden />
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b-2 border-line bg-surface px-4 py-3 sm:px-8">
        <div className="flex items-center gap-3">
          <Logo />
          <Badge tone="brand">Theme specimen ({resolved})</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Language"
            className="flex overflow-hidden rounded-neo border-2 border-line bg-paper-sunken"
          >
            {LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                aria-pressed={language === lang}
                onClick={() => setLanguage(lang)}
                className={
                  language === lang
                    ? 'cursor-pointer bg-selected px-3 py-1.5 text-xs font-bold text-selected-ink uppercase'
                    : 'cursor-pointer px-3 py-1.5 text-xs font-bold text-ink-muted uppercase hover:text-ink'
                }
              >
                {lang}
              </button>
            ))}
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={resolved === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
            onClick={() => toggleTheme()}
          >
            {resolved === 'dark' ? 'Switch to light' : 'Switch to dark'}
          </Button>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-8">
        <section className="flex flex-col gap-3">
          <h1 className="text-3xl font-bold tracking-tight">Midnight Notebook Specimen</h1>
          <p className="max-w-2xl text-ink-muted">
            Inspects surfaces, inks, controls, chapter light islands, miniature paper islands, and
            canvas previews across light/dark themes and LTR/RTL directions.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">Surface Ladder &amp; Ink Hierarchy</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SURFACES.map((s) => (
              <div
                key={s.name}
                className={`rounded-neo-lg border-2 border-line p-4 neo-shadow-sm ${s.cls}`}
              >
                <div className="flex items-center justify-between border-b border-line-subtle pb-2">
                  <span dir="ltr" className="font-mono text-xs font-bold text-ink">
                    {s.name}
                  </span>
                  <span className="text-xs font-semibold text-brand">Brand link</span>
                </div>
                <p className="mt-2 text-sm font-bold text-ink">Primary ink (--ink)</p>
                <p className="text-sm text-ink-muted">Secondary copy (--ink-muted)</p>
                <p className="text-xs text-ink-faint">Faint caption (--ink-faint)</p>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <Panel className="flex flex-col gap-4 p-5" shadow="sm">
            <h2 className="text-lg font-bold">Buttons &amp; Inputs</h2>
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" icon={<Sparkles size={16} aria-hidden />}>
                Primary
              </Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
              <Button disabled>Disabled</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label="Map title"
                value={sampleText}
                onChange={(e) => setSampleText(e.target.value)}
                hint="Helper text on input-bg"
              />
              <TextField
                label="With error"
                value=""
                onChange={() => undefined}
                placeholder="Required field"
                error="Title is required"
              />
            </div>
          </Panel>

          <Panel className="flex flex-col gap-4 p-5" shadow="sm">
            <h2 className="text-lg font-bold">Badges, Ratings &amp; Alerts</h2>
            <div className="flex flex-wrap gap-2">
              <Badge tone="neutral">Neutral</Badge>
              <Badge tone="brand">Brand</Badge>
              <Badge tone="success">Success</Badge>
              <Badge tone="warning">Warning</Badge>
              <Badge tone="danger">Danger</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              {RATINGS.map((r) => (
                <span
                  key={r.label}
                  className={`rounded-neo border-2 px-3 py-1 text-xs font-bold ${r.tone}`}
                >
                  {r.label}
                </span>
              ))}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Alert tone="info">Informational notice</Alert>
              <Alert tone="success">Saved successfully</Alert>
              <Alert tone="warning">Needs attention</Alert>
              <Alert tone="danger">Action failed</Alert>
            </div>
          </Panel>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">Chapter Highlighter Light Islands</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CHAPTERS.map((ch) => (
              <div
                key={ch.name}
                className={`rounded-neo-lg border-2 border-line p-4 neo-shadow-sm ${ch.cls}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink capitalize">{ch.name}</span>
                  <span className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink">
                    12
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-ink-muted">
                  Dark ink stays razor sharp inside highlighter islands.
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">Paper Island (Print / PDF Preview)</h2>
            <div className="paper-island rounded-neo-lg border-2 border-line p-5 neo-shadow">
              <div className="rounded-neo border-2 border-line bg-surface p-4">
                <p className="font-mono text-xs font-bold text-ink-muted">A4 STUDY SHEET</p>
                <h3 className="mt-1 text-xl font-bold text-ink">Electromagnetic Waves</h3>
                <p className="mt-2 text-sm text-ink-muted">
                  Paper islands remain warm paper and deep notebook ink even when the surrounding
                  workspace uses Midnight Notebook dark mode.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">Map Preview SVG</h2>
            <div className="overflow-hidden rounded-neo-lg border-2 border-line bg-paper p-2">
              <MapPreviewArt className="block h-auto w-full" />
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
