import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { cn } from '@/lib/cn'
import type { PageJsonContent, PageRow } from '@/lib/database.types'
import { PageSheet } from './PageSheet'
import { PageTree } from './PageTree'

interface PagesViewProps {
  activePage: PageRow | null
  title: string
  wordCount: number
  canEdit: boolean
  hasAnyPages: boolean
  fragment?: Y.XmlFragment | null
  staticContent?: PageJsonContent | null
  drawerOpen: boolean
  onDrawerOpenChange: (open: boolean) => void
  onSelectPage: (pageId: string) => void
  onTitleChange: (title: string) => void
  onTitleBlur: () => void
  onJsonChange?: (json: PageJsonContent) => void
  onCreateFirstPage?: () => void
  onOpenFirstPage?: () => void
  recoveredNotice?: boolean
  tooLargeNotice?: boolean
  deletedNotice?: boolean
  onDismissDeleted?: () => void
}

/**
 * Reusable Pages layout (left PageTree sidebar/drawer + centered PageSheet writing surface).
 * Used in both authenticated live workspaces and read-only `/s/:token` share links.
 */
export function PagesView({
  activePage,
  title,
  wordCount,
  canEdit,
  hasAnyPages,
  fragment,
  staticContent,
  drawerOpen,
  onDrawerOpenChange,
  onSelectPage,
  onTitleChange,
  onTitleBlur,
  onJsonChange,
  onCreateFirstPage,
  onOpenFirstPage,
  recoveredNotice = false,
  tooLargeNotice = false,
  deletedNotice = false,
  onDismissDeleted,
}: PagesViewProps) {
  const { t } = useTranslation()

  return (
    <div className="relative flex min-h-0 flex-1">
      {drawerOpen && (
        <button
          type="button"
          aria-label={t('common.close')}
          onClick={() => onDrawerOpenChange(false)}
          className="fixed inset-0 z-20 bg-scrim lg:hidden"
        />
      )}

      <aside
        aria-label={t('pages.tree.title')}
        className={cn(
          'z-30 w-[264px] shrink-0 border-e-2 border-line bg-surface-muted',
          'max-lg:absolute max-lg:inset-y-0 max-lg:start-0 max-lg:neo-shadow-lg max-lg:transition-[translate,visibility] max-lg:duration-300 max-lg:ease-soft',
          drawerOpen
            ? ''
            : 'max-lg:pointer-events-none max-lg:invisible max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full',
        )}
      >
        <PageTree
          activePageId={activePage?.id ?? null}
          canEdit={canEdit}
          onSelectPage={onSelectPage}
          onNavigate={() => onDrawerOpenChange(false)}
        />
      </aside>

      <main
        id="main"
        className="paper-dots min-w-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8"
      >
        <PageSheet
          page={activePage}
          title={title}
          wordCount={wordCount}
          canEdit={canEdit}
          fragment={fragment}
          staticContent={staticContent}
          hasAnyPages={hasAnyPages}
          recoveredNotice={recoveredNotice}
          tooLargeNotice={tooLargeNotice}
          deletedNotice={deletedNotice}
          onTitleChange={onTitleChange}
          onTitleBlur={onTitleBlur}
          onJsonChange={onJsonChange}
          onCreateFirstPage={onCreateFirstPage}
          onOpenFirstPage={onOpenFirstPage}
          onDismissDeleted={onDismissDeleted}
        />
      </main>
    </div>
  )
}
