import { useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { PageBacklinkRow } from '@/lib/database.types'
import { fetchNodeLinkedPages } from './bridge/bridgeRepo'
import { fetchPageBacklinks } from './pagesRepo'

/**
 * Compact "In pages (N)" row rendered inside the map's NodePanel, combining
 * explicit `[[node]]` refs (`page_refs`) and bridged map-page links (`page_node_links`).
 */
export function MentionedInPages({ mapId, nodeId }: { mapId: string; nodeId: string }) {
  const { t } = useTranslation()
  const [rows, setRows] = useState<PageBacklinkRow[]>([])

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      fetchPageBacklinks(mapId, 'node', nodeId).catch(() => []),
      fetchNodeLinkedPages(mapId, nodeId).catch(() => []),
    ])
      .then(([refs, bridged]) => {
        if (cancelled) return
        const byPage = new Map<string, PageBacklinkRow>()
        for (const r of [...refs, ...bridged]) {
          if (!byPage.has(r.page_id)) byPage.set(r.page_id, r)
        }
        setRows([...byPage.values()])
      })
      .catch(() => {
        if (!cancelled) setRows([])
      })
    return () => {
      cancelled = true
    }
  }, [mapId, nodeId])

  if (rows.length === 0) return null

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">
        {t('pages.backlinks.mentionedIn', { count: rows.length })}
      </span>
      <ul className="flex flex-col gap-1">
        {rows.map((r) => (
          <li key={r.page_id}>
            <Link
              to={`/maps/${mapId}/pages/${r.page_id}`}
              className="flex min-h-8 items-center gap-2 rounded-neo border border-line-soft bg-paper-sunken px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-line hover:bg-surface"
            >
              <FileText size={13} aria-hidden className="shrink-0 text-ink-muted" />
              <span dir="auto" className="truncate">
                {r.page_title.trim() || t('pages.untitled')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
