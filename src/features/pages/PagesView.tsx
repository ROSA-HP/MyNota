import { useRef, useState } from 'react'
import type { TableOfContentData } from '@tiptap/extension-table-of-contents'
import { ListTree } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { Dialog, toast } from '@/components/ui'
import { cn } from '@/lib/cn'
import type {
  NotebookLookSettings,
  PageJsonContent,
  PageRefKind,
  PageRow,
  PageSettings,
} from '@/lib/database.types'
import './notebook/fonts.css'
import './notebook/notebook.css'
import { readStoredZoom, writeStoredZoom } from './notebook/settings'
import { StylePanel } from './notebook/StylePanel'
import { getAnnotationBridge } from './annotations/AnnotationOverlay'
import { AnnotationsPanel } from './annotations/AnnotationsPanel'
import { useAnnotationUi } from './annotations/annStore'
import { OutlineRail } from './OutlineRail'
import { PageSheet } from './PageSheet'
import { SketchPage } from './ink/SketchPage'
import { usePagesStore } from './pagesStore'
import { PageTree } from './PageTree'
import { TagViewDialog } from './TagViewDialog'

interface PagesViewProps {
  activePage: PageRow | null
  title: string
  wordCount: number
  canEdit: boolean
  hasAnyPages: boolean
  fragment?: Y.XmlFragment | null
  yDoc?: Y.Doc | null
  staticContent?: PageJsonContent | null
  drawerOpen: boolean
  scrollUid?: string | null
  onDrawerOpenChange: (open: boolean) => void
  onSelectPage: (pageId: string, blockUid?: string) => void
  onOpenRef?: (kind: PageRefKind, id: string, uid?: string) => void
  onOpenToday?: () => void
  onOpenDate?: (iso: string) => void
  onTitleChange: (title: string) => void
  onTitleBlur: () => void
  onJsonChange?: (json: PageJsonContent) => void
  onUpdateSettings?: (patch: Partial<PageSettings>) => void
  onCreateFirstPage?: () => void
  onOpenFirstPage?: () => void
  recoveredNotice?: boolean
  tooLargeNotice?: boolean
  deletedNotice?: boolean
  onDismissDeleted?: () => void
  onRestoreSnapshot?: () => void
}

/**
 * Reusable Pages layout (left PageTree sidebar/drawer + centered PageSheet + right OutlineRail).
 */
export function PagesView({
  activePage,
  title,
  wordCount,
  canEdit,
  hasAnyPages,
  fragment,
  yDoc,
  staticContent,
  drawerOpen,
  scrollUid,
  onDrawerOpenChange,
  onSelectPage,
  onOpenRef,
  onOpenToday,
  onOpenDate,
  onTitleChange,
  onTitleBlur,
  onJsonChange,
  onUpdateSettings,
  onCreateFirstPage,
  onOpenFirstPage,
  recoveredNotice = false,
  tooLargeNotice = false,
  deletedNotice = false,
  onDismissDeleted,
  onRestoreSnapshot,
}: PagesViewProps) {
  const { t } = useTranslation()
  const mainRef = useRef<HTMLElement>(null)
  const [tocItems, setTocItems] = useState<TableOfContentData>([])
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [styleOpen, setStyleOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [zoom, setZoom] = useState(() => readStoredZoom())

  const handleJump = (dom: HTMLElement) => {
    setOutlineOpen(false)
    dom.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  const handleZoomChange = (next: number) => {
    setZoom(next)
    writeStoredZoom(next)
  }

  const handleUpdateSettings = (patch: Partial<PageSettings>) => {
    if (!activePage || !canEdit) return
    if (onUpdateSettings) {
      onUpdateSettings(patch)
    } else {
      void usePagesStore.getState().updateSettings(activePage.id, patch)
    }
  }

  const handleApplyAllPages = async (look: NotebookLookSettings) => {
    if (!canEdit) return
    const ok = await usePagesStore.getState().applyLookToAllPages(look)
    if (ok) {
      if (activePage && onUpdateSettings) onUpdateSettings(look)
      toast(t('pages.style.appliedAll'), 'success')
    } else {
      toast(t('pages.tree.actionFailed'), 'danger')
    }
  }

  const handleSetMapDefault = async (look: NotebookLookSettings) => {
    if (!canEdit) return
    const ok = await usePagesStore.getState().setMapDefaultLook(look)
    if (ok) {
      toast(t('pages.style.savedDefault'), 'success')
    } else {
      toast(t('pages.tree.actionFailed'), 'danger')
    }
  }

  return (
    <div className={cn('relative flex min-h-0 flex-1', focusMode && 'mynota-app-focus')}>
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
          'mynota-tree-sidebar mynota-print-hide z-30 w-[264px] shrink-0 border-e-2 border-line bg-surface-muted',
          'max-lg:absolute max-lg:inset-y-0 max-lg:start-0 max-lg:neo-shadow-lg max-lg:transition-[translate,visibility] max-lg:duration-300 max-lg:ease-soft',
          drawerOpen
            ? ''
            : 'max-lg:pointer-events-none max-lg:invisible max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full',
        )}
      >
        <PageTree
          activePageId={activePage?.id ?? null}
          canEdit={canEdit}
          onSelectPage={(id) => onSelectPage(id)}
          onOpenToday={onOpenToday}
          onNavigate={() => onDrawerOpenChange(false)}
        />
      </aside>

      <main
        ref={mainRef}
        id="main"
        className={cn(
          'relative min-w-0 flex-1',
          activePage?.kind === 'sketch'
            ? 'flex flex-col overflow-hidden bg-paper'
            : 'paper-dots mynota-nb-desk overflow-y-auto px-4 py-6 sm:px-8 sm:py-8',
        )}
      >
        {activePage?.kind === 'sketch' ? (
          <SketchPage
            page={activePage}
            title={title}
            yDoc={yDoc ?? null}
            canEdit={canEdit}
            onTitleChange={onTitleChange}
            onTitleBlur={onTitleBlur}
            onUpdateSettings={handleUpdateSettings}
          />
        ) : (
          <>
            {activePage && tocItems.length > 0 && (
              <button
                type="button"
                onClick={() => setOutlineOpen(true)}
                aria-label={t('pages.outline.title')}
                className="mynota-outline-fab mynota-print-hide fixed end-4 bottom-20 z-30 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border-2 border-line bg-surface px-3 text-xs font-bold text-ink neo-shadow xl:hidden sm:bottom-5"
              >
                <ListTree size={15} aria-hidden />
                <span className="max-sm:hidden">{t('pages.outline.title')}</span>
              </button>
            )}

            <PageSheet
              page={activePage}
              title={title}
              wordCount={wordCount}
              canEdit={canEdit}
              fragment={fragment}
              yDoc={yDoc}
              staticContent={staticContent}
              hasAnyPages={hasAnyPages}
              recoveredNotice={recoveredNotice}
              tooLargeNotice={tooLargeNotice}
              deletedNotice={deletedNotice}
              scrollUid={scrollUid}
              zoom={zoom}
              onZoomChange={handleZoomChange}
              focusMode={focusMode}
              onToggleFocus={() => setFocusMode((f) => !f)}
              styleOpen={styleOpen}
              onOpenStyle={() => setStyleOpen((o) => !o)}
              onLangChange={(lang) => handleUpdateSettings({ lang })}
              onTitleChange={onTitleChange}
              onTitleBlur={onTitleBlur}
              onJsonChange={onJsonChange}
              onTocUpdate={setTocItems}
              onScrollParent={() => mainRef.current ?? window}
              onOpenRef={onOpenRef}
              onOpenTag={setActiveTag}
              onOpenDate={onOpenDate}
              onApplyTemplateSettings={handleUpdateSettings}
              onSelectPage={onSelectPage}
              onCreateFirstPage={onCreateFirstPage}
              onOpenFirstPage={onOpenFirstPage}
              onDismissDeleted={onDismissDeleted}
              onRestoreSnapshot={onRestoreSnapshot}
            />
          </>
        )}
      </main>

      {activePage && activePage.kind !== 'sketch' && (
        <aside
          aria-label={t('pages.outline.title')}
          className="mynota-outline-sidebar mynota-print-hide hidden w-[220px] shrink-0 overflow-y-auto border-s border-line-subtle bg-paper px-3 xl:block"
        >
          <OutlineRail items={tocItems} onJump={handleJump} />
        </aside>
      )}

      <StylePanel
        open={styleOpen}
        settings={activePage?.settings}
        canEdit={canEdit}
        onClose={() => setStyleOpen(false)}
        onUpdateSettings={(patch) => handleUpdateSettings(patch)}
        onApplyAllPages={(look) => void handleApplyAllPages(look)}
        onSetMapDefault={(look) => void handleSetMapDefault(look)}
      />

      <AnnotationsPanel
        canEdit={canEdit}
        onDelete={(id) => getAnnotationBridge()?.deleteById(id)}
        onAddNote={() => getAnnotationBridge()?.addStickyNote()}
        onSelectTool={(tool) => useAnnotationUi.getState().setTool(tool)}
      />

      <Dialog
        open={outlineOpen}
        onClose={() => setOutlineOpen(false)}
        title={t('pages.outline.title')}
        className="max-w-xs"
      >
        <OutlineRail items={tocItems} onJump={handleJump} className="py-0" />
      </Dialog>

      <TagViewDialog
        tagName={activeTag}
        onClose={() => setActiveTag(null)}
        onOpenPage={onSelectPage}
      />
    </div>
  )
}
