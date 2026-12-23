import { Eye } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PageRow } from '@/lib/database.types'
import { firstLeafPageId, usePagesStore } from './pagesStore'
import { useStaticPageDoc } from './board/useStaticPageDoc'
import { PagesView } from './PagesView'

interface LinkPagesPanelProps {
  mapId: string
  rows: PageRow[]
  drawerOpen: boolean
  onDrawerOpenChange: (open: boolean) => void
  initialPageId?: string | null
  onActivePageChange?: (pageId: string | null) => void
}

/**
 * Lazy-loaded read-only Pages view for `/s/:token` share links so Tiptap stays out of the main bundle.
 */
export function LinkPagesPanel({
  mapId,
  rows,
  drawerOpen,
  onDrawerOpenChange,
  initialPageId,
  onActivePageChange,
}: LinkPagesPanelProps) {
  const { t } = useTranslation()
  const showLinkPages = usePagesStore((s) => s.showLinkPages)
  const pages = usePagesStore((s) => s.pages)

  useEffect(() => {
    showLinkPages(mapId, rows)
    return () => usePagesStore.getState().reset()
  }, [mapId, rows, showLinkPages])

  const defaultId = useMemo(() => {
    if (initialPageId && rows.some((r) => r.id === initialPageId && r.kind !== 'folder')) {
      return initialPageId
    }
    return firstLeafPageId(rows)
  }, [initialPageId, rows])

  const [selectedId, setSelectedId] = useState<string | null>(defaultId)

  const candidateId =
    selectedId && pages[selectedId] && pages[selectedId].kind !== 'folder'
      ? selectedId
      : defaultId
  const candidate = candidateId ? pages[candidateId] : undefined
  const activePage = candidate && candidate.kind !== 'folder' ? candidate : null

  // Boards, arrows and ink live in the document, so link viewers get one built from the saved copy.
  const doc = useStaticPageDoc(activePage, Boolean(activePage?.board_json))

  const handleSelect = (id: string) => {
    setSelectedId(id)
    onActivePageChange?.(id)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mynota-print-hide flex items-center justify-center gap-2 border-b border-line-subtle bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink-muted">
        <Eye size={13} aria-hidden />
        <span>{t('pages.shared.canViewBadge')}</span>
      </div>
      <PagesView
        activePage={activePage}
        title={activePage?.title ?? ''}
        wordCount={activePage?.word_count ?? 0}
        canEdit={false}
        hasAnyPages={rows.some((r) => r.kind !== 'folder')}
        yDoc={doc}
        staticContent={activePage?.content_json ?? null}
        drawerOpen={drawerOpen}
        onDrawerOpenChange={onDrawerOpenChange}
        onSelectPage={handleSelect}
        onTitleChange={() => undefined}
        onTitleBlur={() => undefined}
      />
    </div>
  )
}
