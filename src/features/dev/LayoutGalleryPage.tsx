import { useState } from 'react'
import { cn } from '@/lib/cn'
import {
  DENSITY_LINE_STEPS,
  computeFitWidthZoom,
  type NotebookSettings,
} from '@/features/pages/notebook/settings'
import { computeHeaderSlots } from '@/features/pages/headerCollapse'
import { SIDEBAR_WIDTH_DEFAULT } from '@/features/pages/layoutPrefs'

const VIEWPORTS = [360, 768, 1024, 1280, 1440, 1920] as const

export function LayoutGalleryPage() {
  const [dark, setDark] = useState(false)
  const [rtl, setRtl] = useState(false)
  const [density, setDensity] = useState<NotebookSettings['density']>('normal')
  const lineStep = DENSITY_LINE_STEPS[density]

  return (
    <div
      data-theme={dark ? 'dark' : 'light'}
      dir={rtl ? 'rtl' : 'ltr'}
      className="min-h-dvh bg-paper text-ink p-6"
    >
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b-2 border-line pb-4">
        <div>
          <h1 className="text-2xl font-bold">Pages Layout Gallery</h1>
          <p className="text-sm text-ink-muted">
            Responsive shell checks across 360px – 1920px (dev only).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            className="cursor-pointer rounded-neo border-2 border-line bg-surface px-3 py-1.5 text-xs font-bold"
          >
            {dark ? 'Dark' : 'Light'}
          </button>
          <button
            type="button"
            onClick={() => setRtl((r) => !r)}
            className="cursor-pointer rounded-neo border-2 border-line bg-surface px-3 py-1.5 text-xs font-bold"
          >
            {rtl ? 'RTL (AR)' : 'LTR (EN)'}
          </button>
          {(['compact', 'normal', 'relaxed'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDensity(d)}
              className={cn(
                'cursor-pointer rounded-neo border-2 px-2.5 py-1.5 text-xs font-bold capitalize',
                density === d
                  ? 'border-line bg-brand text-brand-ink'
                  : 'border-line-soft bg-surface text-ink-muted',
              )}
            >
              {d} ({DENSITY_LINE_STEPS[d]}px)
            </button>
          ))}
        </div>
      </header>

      <div className="grid gap-6">
        {VIEWPORTS.map((vp) => {
          const showSidebar = vp >= 1024
          const showOutline = vp >= 1700
          const headerWidth = vp - (showSidebar ? SIDEBAR_WIDTH_DEFAULT : 0) - (showOutline ? 240 : 0)
          const slots = computeHeaderSlots({
            availableWidth: headerWidth,
            hasStudy: true,
            hasViewers: true,
            hasLink: true,
          })
          const fitZoom = computeFitWidthZoom(headerWidth, 794)
          const scale = Math.min(1, 900 / vp)

          return (
            <section
              key={vp}
              className="min-w-0 rounded-neo-lg border-2 border-line bg-surface p-4"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-ink">{vp}px viewport</span>
                <span className="text-ink-muted">
                  Sidebar: {showSidebar ? `${SIDEBAR_WIDTH_DEFAULT}px` : 'drawer'} · Outline:{' '}
                  {showOutline ? 'open' : 'collapsed'} · Header: {headerWidth}px · Fit A4: {fitZoom}%
                </span>
              </div>

              <div className="overflow-hidden rounded-neo border border-line-soft bg-paper-sunken">
                <div
                  style={{
                    width: vp,
                    transform: `scale(${scale})`,
                    transformOrigin: rtl ? 'top right' : 'top left',
                    height: 220 * scale,
                  }}
                >
                  <div
                    className="flex h-[220px] flex-col border-b border-line-soft bg-paper"
                    style={{ width: vp }}
                  >
                    {/* Top bar */}
                    <div className="flex h-10 shrink-0 items-center justify-between border-b-2 border-line bg-surface px-3 text-xs font-bold">
                      <span>MyNota</span>
                      <span className="text-success">Saved</span>
                    </div>

                    {/* Shell */}
                    <div className="flex min-h-0 flex-1">
                      {showSidebar && (
                        <aside
                          style={{ width: SIDEBAR_WIDTH_DEFAULT }}
                          className="shrink-0 border-e border-line-subtle bg-surface p-2 text-xs"
                        >
                          <div className="mb-2 flex items-center justify-between font-bold">
                            <span>Pages</span>
                            <span className="text-ink-muted">+</span>
                          </div>
                          <div className="rounded-neo bg-brand-soft px-2 py-1 font-semibold">
                            New page
                          </div>
                          <div className="mt-2 space-y-1 text-ink-muted">
                            <div className="truncate px-2 py-0.5">Lecture Notes</div>
                            <div className="truncate px-2 py-0.5">Sketch Page</div>
                          </div>
                        </aside>
                      )}

                      <div className="flex min-w-0 flex-1 flex-col bg-paper-sunken">
                        {/* PageHeader */}
                        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-surface px-3 text-xs">
                          <span className="truncate font-bold">
                            {rtl ? 'عنوان الصفحة التجريبية' : 'Sample Study Page'}
                          </span>
                          <div className="ms-auto flex shrink-0 items-center gap-1.5">
                            {slots.showViewers && (
                              <span className="inline-flex size-5 items-center justify-center rounded-full border border-line bg-ch-mint text-[10px] font-bold">
                                A
                              </span>
                            )}
                            {slots.showLinkChip && (
                              <span className="rounded-full border border-line-soft px-2 py-0.5 text-[10px]">
                                Map
                              </span>
                            )}
                            {slots.showStudyChip && (
                              <span className="rounded-full border border-line bg-brand-soft px-2 py-0.5 text-[10px] font-bold">
                                {slots.showStudyText ? '1 card' : '1'}
                              </span>
                            )}
                            <span className="rounded-neo border border-line-soft px-2 py-0.5 text-[10px] font-semibold">
                              {slots.showStyleText ? 'Style' : '✦'}
                            </span>
                            <span className="px-1 font-bold">⋯</span>
                          </div>
                        </div>

                        {/* Sheet preview */}
                        <div className="flex-1 overflow-hidden p-3">
                          <div
                            className="mx-auto h-full max-w-full rounded-neo border border-line-soft bg-surface px-5 py-2 shadow-sm"
                            style={{
                              backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${lineStep - 1}px, var(--line-subtle) ${lineStep - 1}px, var(--line-subtle) ${lineStep}px)`,
                            }}
                          >
                            <div className="text-sm font-bold">
                              {rtl ? 'ملاحظات مرتبة وواضحة' : 'Clean & Roomy Notes'}
                            </div>
                            <div className="text-xs text-ink-muted">
                              {rtl
                                ? 'تباعد أسطر مريح بدون تداخل بين الأدوات.'
                                : 'Comfortable line step with zero overlapping toolbars.'}
                            </div>
                          </div>
                        </div>
                      </div>

                      {showOutline && (
                        <aside className="w-[240px] shrink-0 border-s border-line-subtle bg-surface p-2 text-xs text-ink-muted">
                          <div className="mb-1 font-bold text-ink">On this page</div>
                          <div className="truncate py-0.5">Introduction</div>
                          <div className="truncate py-0.5">Key Concepts</div>
                        </aside>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
