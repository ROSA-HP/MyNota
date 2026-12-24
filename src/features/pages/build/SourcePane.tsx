import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import type { Box, Segment, Source, SourcePage } from './types'

const place = (b: Box) => ({ left: `${b.x0 * 100}%`, top: `${b.y0 * 100}%`, width: `${(b.x1 - b.x0) * 100}%`, height: `${(b.y1 - b.y0) * 100}%` })

function PagePicture({ page, segments, selected, onPick }: { page: SourcePage; segments: readonly Segment[]; selected: ReadonlySet<number>; onPick: (n: number) => void }) {
  const { t } = useTranslation()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!page.image) return
    const u = URL.createObjectURL(page.image)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address belongs to this effect, which also frees it
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [page.image])
  return (
    <div dir="ltr" className="relative rounded-md border border-line-soft bg-white" style={{ aspectRatio: `${page.width || 1} / ${page.height || 1}` }}>
      {url ? <img src={url} alt={t('pages.build.sourcePage', { n: page.page })} className="absolute inset-0 size-full rounded-md" /> : null}
      {segments.map((s) =>
        s.box ? (
          <button
            key={s.n}
            type="button"
            data-segment={s.n}
            tabIndex={-1}
            aria-label={s.text.slice(0, 120)}
            onClick={() => onPick(s.n)}
            className={cn('mynota-source-box absolute cursor-pointer rounded-[3px]', s.check && 'is-doubtful', selected.has(s.n) && 'is-selected')}
            style={place(s.box)}
          />
        ) : null,
      )}
    </div>
  )
}

/** The original, page by page. A click finds the block that was made from a line, and back. */
export function SourcePane({ source, selected, onPick }: { source: Source; selected: ReadonlySet<number>; onPick: (n: number) => void }) {
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)
  const first = [...selected][0]
  const byPage = useMemo(() => {
    const out = new Map<number, Segment[]>()
    for (const s of source.segments) out.set(s.page, [...(out.get(s.page) ?? []), s])
    return out
  }, [source.segments])

  useEffect(() => {
    if (first === undefined) return
    const el = root.current?.querySelector(`[data-segment="${first}"]`)
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [first])

  const pages = [...new Set([...byPage.keys(), ...source.pages.map((p) => p.page)])].sort((a, b) => a - b)
  return (
    <div ref={root} className="flex flex-col gap-4 p-3">
      {pages.map((n) => {
        const page = source.pages.find((p) => p.page === n)
        const segments = byPage.get(n) ?? []
        // Pasted text sits before the first page and has neither picture nor positions.
        const loose = page?.image ? segments.filter((s) => !s.box) : segments
        return (
          <section key={n} aria-label={t('pages.build.sourcePage', { n })}>
            {pages.length > 1 ? <h3 className="mb-1 text-xs font-bold text-ink-muted">{t('pages.build.sourcePage', { n })}</h3> : null}
            {page?.image ? <PagePicture page={page} segments={segments} selected={selected} onPick={onPick} /> : null}
            {loose.length ? (
              <div className="mt-1 flex flex-col">
                {loose.map((s) => (
                  <button
                    key={s.n}
                    type="button"
                    dir="auto"
                    data-segment={s.n}
                    onClick={() => onPick(s.n)}
                    className={cn('cursor-pointer rounded px-2 py-1 text-start text-sm hover:bg-paper-sunken', selected.has(s.n) && 'bg-selected text-selected-ink')}
                    style={{ paddingInlineStart: `${0.5 + s.indent}rem` }}
                  >
                    {s.text || '·'}
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        )
      })}
    </div>
  )
}
