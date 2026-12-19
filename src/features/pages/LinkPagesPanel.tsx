import { useEffect, useMemo, useState } from 'react'
import type { PageRow } from '@/lib/database.types'
import { firstLeafPageId, usePagesStore } from './pagesStore'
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

  const handleSelect = (id: string) => {
    setSelectedId(id)
    onActivePageChange?.(id)
  }

  return (
    <PagesView
      activePage={activePage}
      title={activePage?.title ?? ''}
      wordCount={activePage?.word_count ?? 0}
      canEdit={false}
      hasAnyPages={rows.some((r) => r.kind !== 'folder')}
      staticContent={activePage?.content_json ?? null}
      drawerOpen={drawerOpen}
      onDrawerOpenChange={onDrawerOpenChange}
      onSelectPage={handleSelect}
      onTitleChange={() => undefined}
      onTitleBlur={() => undefined}
    />
  )
}
