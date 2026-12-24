import { useEffect, useRef, useState } from 'react'
import type { TableOfContentData } from '@tiptap/extension-table-of-contents'
import { PanelLeftOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { Button, Dialog, toast } from '@/components/ui'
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
import {
  isSketchCanvas,
  normalizeNotebookSettings,
  readStoredZoom,
  writeStoredZoom,
  writingMode,
  type WritingMode,
} from './notebook/settings'
import { hasExtraCards, toBoard, toPage } from './board/changeMode'
import { getPageSchema } from './editor/extensions'
import { StylePanel } from './notebook/StylePanel'
import { getAnnotationBridge } from './annotations/AnnotationOverlay'
import { AnnotationsPanel } from './annotations/AnnotationsPanel'
import { useAnnotationUi } from './annotations/annStore'
import {
  SIDEBAR_WIDTH_DEFAULT,
  clampSidebarWidth,
  defaultOutlineCollapsed,
  pushRecentPage,
  readOutlineCollapsedPref,
  readSidebarCollapsed,
  readSidebarWidth,
  writeOutlineCollapsedPref,
  writeSidebarCollapsed,
  writeSidebarWidth,
} from './layoutPrefs'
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
 * Reusable Pages layout (resizable/collapsible PageTree sidebar + canvas desk + collapsible OutlineRail).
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
  const [outlineDialogOpen, setOutlineDialogOpen] = useState(false)
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [styleOpen, setStyleOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [zoom, setZoom] = useState(() => readStoredZoom())
  const [leavingBoard, setLeavingBoard] = useState<WritingMode | null>(null)

  const [sidebarWidth, setSidebarWidth] = useState<number>(() => readSidebarWidth())
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => readSidebarCollapsed())
  const [outlineCollapsed, setOutlineCollapsed] = useState<boolean>(() => {
    const saved = readOutlineCollapsedPref()
    if (saved !== null) return saved
    return typeof window !== 'undefined' ? defaultOutlineCollapsed(window.innerWidth) : true
  })

  const resizeRef = useRef<{ startX: number; startW: number } | null>(null)

  useEffect(() => {
    if (activePage && activePage.kind !== 'folder') {
      pushRecentPage(activePage.map_id, activePage.id)
    }
  }, [activePage])

  useEffect(() => {
    const onResize = () => {
      if (readOutlineCollapsedPref() === null) {
        setOutlineCollapsed(defaultOutlineCollapsed(window.innerWidth))
      }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const handleToggleSidebar = (collapsed: boolean) => {
    setSidebarCollapsed(collapsed)
    writeSidebarCollapsed(collapsed)
  }

  const handleToggleOutline = () => {
    if (window.innerWidth >= 1024) {
      setOutlineCollapsed((prev) => {
        const next = !prev
        writeOutlineCollapsedPref(next)
        return next
      })
    } else {
      setOutlineDialogOpen(true)
    }
  }

  const startSidebarResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    resizeRef.current = { startX: e.clientX, startW: sidebarWidth }
    const isRtl = document.documentElement.dir === 'rtl'
    const onMove = (ev: PointerEvent) => {
      const r = resizeRef.current
      if (!r) return
      const delta = isRtl ? r.startX - ev.clientX : ev.clientX - r.startX
      const next = clampSidebarWidth(r.startW + delta)
      setSidebarWidth(next)
    }
    const onUp = () => {
      resizeRef.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setSidebarWidth((cur) => {
        writeSidebarWidth(cur)
        return cur
      })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const handleJump = (dom: HTMLElement) => {
    setOutlineDialogOpen(false)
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

  const sketch = isSketchCanvas(activePage)
  const board = Boolean(activePage) && !sketch && writingMode(activePage?.settings) === 'board'

  const convertBoard = (next: WritingMode) => {
    setLeavingBoard(null)
    if (!yDoc || !activePage) return
    const lang = normalizeNotebookSettings(activePage.settings).lang
    const undo = toPage(yDoc, getPageSchema(), {
      rtl: lang ? lang === 'ar' : document.documentElement.dir === 'rtl',
      untitled: t('pages.untitled'),
    })
    handleUpdateSettings({ canvas: next })
    toast(t('pages.board.converted'), 'success', {
      durationMs: 15_000,
      action: {
        label: t('pages.board.undo'),
        onClick: () => {
          undo()
          handleUpdateSettings({ canvas: 'board' })
        },
      },
    })
  }

  const handleChangeMode = (next: WritingMode) => {
    if (!activePage || !canEdit) return
    if (!sketch && next === writingMode(activePage.settings)) return
    if (next === 'board') {
      if (!yDoc) {
        toast(t('pages.board.needsLive'), 'info')
        return
      }
      toBoard(yDoc, normalizeNotebookSettings(activePage.settings).width)
    } else if (board && yDoc && hasExtraCards(yDoc)) {
      setLeavingBoard(next)
      return
    }
    handleUpdateSettings({ canvas: next })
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
    <div
      className={cn(
        'mynota-pages-shell relative flex min-h-0 flex-1 overflow-hidden',
        focusMode && 'mynota-app-focus',
      )}
    >
      {drawerOpen && (
        <button
          type="button"
          aria-label={t('common.close')}
          onClick={() => onDrawerOpenChange(false)}
          className="fixed inset-0 z-[var(--z-panel,20)] bg-scrim lg:hidden"
        />
      )}

      {/* Left PageTree Sidebar (desktop resizable & collapsible; mobile slide-in drawer) */}
      <aside
        aria-label={t('pages.tree.title')}
        style={{ width: sidebarCollapsed ? undefined : sidebarWidth }}
        className={cn(
          'mynota-tree-sidebar mynota-print-hide relative z-[var(--z-toolbar,30)] shrink-0 border-e border-line-subtle bg-surface-muted',
          sidebarCollapsed && 'lg:hidden',
          'max-lg:absolute max-lg:inset-y-0 max-lg:start-0 max-lg:!w-[290px] max-lg:max-w-[88vw] max-lg:border-e-2 max-lg:border-line max-lg:neo-shadow-lg max-lg:transition-[translate,visibility] max-lg:duration-300 max-lg:ease-soft',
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
          onCollapseSidebar={() => handleToggleSidebar(true)}
        />
        {/* Resize handle on inline-end edge */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('pages.tree.resizePanel')}
          onPointerDown={startSidebarResize}
          onDoubleClick={() => {
            setSidebarWidth(SIDEBAR_WIDTH_DEFAULT)
            writeSidebarWidth(SIDEBAR_WIDTH_DEFAULT)
          }}
          className="absolute inset-y-0 end-0 hidden w-1.5 cursor-col-resize transition-colors hover:bg-brand/40 lg:block"
        />
      </aside>

      {/* Main Content Area */}
      <main
        ref={mainRef}
        id="main"
        data-buddy-perch="corner"
        // On a board there is no margin: Nota only looks over the edge.
        data-buddy-avoid={sketch || board ? 'soft' : undefined}
        className={cn(
          'relative min-w-0 flex-1',
          sketch
            ? 'flex flex-col overflow-hidden mynota-nb-desk'
            : board
              ? 'flex flex-col overflow-hidden mynota-nb-desk'
            : 'paper-dots mynota-nb-desk mynota-pages-scroll overflow-y-auto px-2 py-3 sm:px-3',
        )}
      >
        {/* Reopen sidebar tab on desktop when collapsed */}
        {sidebarCollapsed && !focusMode && (
          <button
            type="button"
            onClick={() => handleToggleSidebar(false)}
            aria-label={t('pages.tree.expandPanel')}
            title={t('pages.tree.expandPanel')}
            className="mynota-print-hide absolute start-2 top-3 z-[var(--z-sticky,10)] hidden size-8 cursor-pointer items-center justify-center rounded-neo border border-line-soft bg-surface/95 text-ink shadow-sm transition-colors hover:border-line hover:bg-paper-sunken lg:inline-flex"
          >
            <PanelLeftOpen size={15} className="rtl:-scale-x-100" aria-hidden />
          </button>
        )}

        {activePage && sketch ? (
          <SketchPage
            page={activePage}
            title={title}
            yDoc={yDoc ?? null}
            canEdit={canEdit}
            onTitleChange={onTitleChange}
            onTitleBlur={onTitleBlur}
            onUpdateSettings={handleUpdateSettings}
            onOpenStyle={() => setStyleOpen((o) => !o)}
          />
        ) : (
          <>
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
              hasOutline={tocItems.length > 0 && !board}
              outlineCollapsed={outlineCollapsed}
              onToggleOutline={handleToggleOutline}
              onLangChange={(lang) => handleUpdateSettings({ lang })}
              onChangeMode={handleChangeMode}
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

      {/* Right Outline Rail (collapsed by default below 1700px) */}
      {activePage && !sketch && !board && !outlineCollapsed && !focusMode && (
        <aside
          aria-label={t('pages.outline.title')}
          data-buddy-perch="corner"
          className="mynota-outline-sidebar mynota-pages-scroll mynota-print-hide hidden w-[216px] shrink-0 overflow-y-auto border-s border-line-subtle bg-paper px-3 lg:block"
        >
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleToggleOutline}
              aria-label={t('common.close')}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-ink-faint hover:bg-paper-sunken hover:text-ink"
            >
              ×
            </button>
          </div>
          <div data-buddy-avoid="soft">
            <OutlineRail items={tocItems} onJump={handleJump} className="pt-0" />
          </div>
        </aside>
      )}

      <StylePanel
        open={styleOpen}
        settings={activePage?.settings}
        canEdit={canEdit}
        onClose={() => setStyleOpen(false)}
        onUpdateSettings={(patch) => handleUpdateSettings(patch)}
        mode={activePage ? (sketch ? 'sketch' : writingMode(activePage.settings)) : undefined}
        onChangeMode={handleChangeMode}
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
        open={outlineDialogOpen}
        onClose={() => setOutlineDialogOpen(false)}
        title={t('pages.outline.title')}
        className="max-w-xs"
      >
        <OutlineRail items={tocItems} onJump={handleJump} className="py-0" />
      </Dialog>

      <Dialog
        open={leavingBoard !== null}
        onClose={() => setLeavingBoard(null)}
        title={t('pages.board.convertTitle')}
        className="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLeavingBoard(null)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => leavingBoard && convertBoard(leavingBoard)}>
              {t('pages.board.convert')}
            </Button>
          </>
        }
      >
        <p>{t('pages.board.convertBody')}</p>
      </Dialog>

      <TagViewDialog
        tagName={activeTag}
        onClose={() => setActiveTag(null)}
        onOpenPage={onSelectPage}
      />
    </div>
  )
}
