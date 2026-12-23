import { useMemo } from 'react'
import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '@/components/ui'
import { tagColorForName } from './editor/tokens'
import { usePagesStore } from './pagesStore'
import { extractPageTagOccurrences, pageRowDoc } from './snapshot'

interface TagViewDialogProps {
  tagName: string | null
  onClose: () => void
  onOpenPage: (pageId: string, blockUid?: string) => void
}

/** Lists every block in the current map that carries the clicked `##tag`. */
export function TagViewDialog({ tagName, onClose, onOpenPage }: TagViewDialogProps) {
  const { t } = useTranslation()
  const pages = usePagesStore((s) => s.pages)

  const matches = useMemo(() => {
    if (!tagName) return []
    const out: Array<{
      pageId: string
      pageTitle: string
      blockUid: string
      snippet: string
    }> = []
    for (const p of Object.values(pages)) {
      if (p.kind === 'folder') continue
      const occ = extractPageTagOccurrences(pageRowDoc(p), tagName)
      for (const o of occ) {
        out.push({
          pageId: p.id,
          pageTitle: p.title.trim() || t('pages.untitled'),
          blockUid: o.blockUid,
          snippet: o.snippet,
        })
      }
    }
    return out
  }, [pages, tagName, t])

  const color = tagName ? tagColorForName(tagName) : 'yellow'

  return (
    <Dialog
      open={Boolean(tagName)}
      onClose={onClose}
      title={
        tagName ? (
          <span className="inline-flex items-center gap-2">
            <span data-tag-color={color} className="mynota-tag-chip text-sm">
              ##{tagName}
            </span>
            <span className="font-mono text-xs font-semibold text-ink-muted tabular-nums">
              ({matches.length})
            </span>
          </span>
        ) : (
          ''
        )
      }
      className="max-w-lg"
    >
      {matches.length === 0 ? (
        <p className="py-4 text-sm text-ink-muted">{t('pages.tags.empty')}</p>
      ) : (
        <ul className="max-h-80 space-y-2 overflow-y-auto">
          {matches.map((m, i) => (
            <li key={`${m.pageId}:${m.blockUid}:${i}`}>
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onOpenPage(m.pageId, m.blockUid || undefined)
                }}
                className="w-full cursor-pointer rounded-neo border-2 border-line-soft bg-surface px-3 py-2.5 text-start transition-colors hover:border-line hover:bg-paper-sunken"
              >
                <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  <FileText size={13} aria-hidden className="shrink-0 text-ink-muted" />
                  <span dir="auto" className="truncate">
                    {m.pageTitle}
                  </span>
                </span>
                <span dir="auto" className="mt-1 line-clamp-2 block text-xs text-ink-muted">
                  {m.snippet}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
