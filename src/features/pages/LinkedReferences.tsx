import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, FileText, Link2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { usePagesStore } from './pagesStore'
import { extractBacklinkSnippets, pageRowDoc } from './snapshot'

interface LinkedReferencesProps {
  pageId: string
  onOpenPage: (pageId: string, blockUid?: string) => void
}

/**
 * Collapsible "Linked references" section rendered below each page, showing every other page
 * and block snippet that links to this page or one of its headings.
 */
export function LinkedReferences({ pageId, onOpenPage }: LinkedReferencesProps) {
  const { t } = useTranslation()
  const pages = usePagesStore((s) => s.pages)
  const [open, setOpen] = useState(true)

  const references = useMemo(() => {
    const out: Array<{
      sourcePageId: string
      sourceTitle: string
      blockUid: string
      snippet: string
    }> = []
    for (const p of Object.values(pages)) {
      if (p.kind === 'folder' || p.id === pageId) continue
      const pageHits = extractBacklinkSnippets(pageRowDoc(p), 'page', pageId)
      const headingHits = extractBacklinkSnippets(pageRowDoc(p), 'heading', pageId)
      const all = [...pageHits, ...headingHits]
      const seen = new Set<string>()
      for (const h of all) {
        const key = `${h.blockUid}:${h.snippet}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push({
          sourcePageId: p.id,
          sourceTitle: p.title.trim() || t('pages.untitled'),
          blockUid: h.blockUid,
          snippet: h.snippet,
        })
      }
    }
    return out
  }, [pages, pageId, t])

  return (
    <section
      aria-label={t('pages.backlinks.title')}
      className="mynota-print-hide mt-8 border-t border-[var(--nb-line,var(--line-subtle))] pt-5"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-2 text-start text-xs font-bold tracking-wide text-[var(--nb-ink-muted,#5c6865)] uppercase hover:text-[var(--nb-ink,#121c1b)]"
      >
        {open ? (
          <ChevronDown size={14} aria-hidden />
        ) : (
          <ChevronRight size={14} aria-hidden className="rtl:-scale-x-100" />
        )}
        <Link2 size={13} aria-hidden />
        <span>{t('pages.backlinks.title')}</span>
        <span className="ms-1 rounded-full bg-[var(--nb-b,#f2ecdf)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--nb-ink,#46524f)] tabular-nums">
          {references.length}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-2">
          {references.length === 0 ? (
            <p className="text-xs text-[var(--nb-ink-muted,#5c6865)]">{t('pages.backlinks.empty')}</p>
          ) : (
            references.map((ref, idx) => (
              <button
                key={`${ref.sourcePageId}:${ref.blockUid}:${idx}`}
                type="button"
                onClick={() => onOpenPage(ref.sourcePageId, ref.blockUid || undefined)}
                className={cn(
                  'block w-full cursor-pointer rounded-neo border border-[var(--nb-line,#121c1b22)] bg-[color-mix(in_srgb,var(--nb-b,#fbf7ee)_45%,var(--nb-paper,#ffffff))] px-3 py-2.5 text-start transition-colors hover:border-[var(--nb-a,#121c1b)] hover:bg-[var(--nb-b,#f2ecdf)]',
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--nb-ink,#121c1b)]">
                  <FileText size={12} aria-hidden className="shrink-0 opacity-65" />
                  <span dir="auto" className="truncate">
                    {ref.sourceTitle}
                  </span>
                </span>
                {ref.snippet && (
                  <span
                    dir="auto"
                    className="mt-1 line-clamp-2 block text-xs leading-relaxed text-[var(--nb-ink-muted,#46524f)]"
                  >
                    {ref.snippet}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </section>
  )
}
