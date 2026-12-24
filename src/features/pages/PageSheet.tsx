import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Editor } from '@tiptap/core'
import type { TableOfContentData } from '@tiptap/extension-table-of-contents'
import { FileInput, FilePlus2, Maximize, Minus, Plus, ScanSearch, WifiOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { Alert, Button } from '@/components/ui'
import type { PageAiAction } from '@/ai/schemas/pageAi'
import type { PageJsonContent, PageRefKind, PageRow, PageSettings } from '@/lib/database.types'
import { PageAiPanel } from './ai/PageAiPanel'
import { BoardCanvas, type BoardApi } from './board/BoardCanvas'
import { BoardExportDialog } from './board/BoardExportDialog'
import { appendCardsAsSections } from './board/boardConvert'
import { MAIN_CARD_ID, MAX_CARD_CHARS, cardFragment, type BoardItem } from './board/boardModel'
import { addCardFromJson } from './board/boardActions'
import { buildBoardJson, boardJsonItems } from './board/boardSnapshot'
import { useStaticPageDoc } from './board/useStaticPageDoc'
import { pageDocToJson } from './live/pageDoc'
import { AnnotationOverlay } from './annotations/AnnotationOverlay'
import type { StrokeTool } from './annotations/schema'
import { fetchPageNodeLinks } from './bridge/bridgeRepo'
import { SendToMapDialog } from './bridge/SendToMapDialog'
import { PageCardsAiDialog } from './cards/PageCardsAiDialog'
import { AskAiHost } from './ai/AskAiHost'
import { CardPreviewHost } from './cards/CardPreviewHost'
import { useBuildStore } from './build/buildStore'
import { PageEditor } from './editor/PageEditor'
import { PageEditorErrorBoundary } from './editor/PageEditorErrorBoundary'
import { ExportPagesDialog } from './export/ExportPagesDialog'
import { PrintPagesDialog } from './export/PrintPagesDialog'
import { DrawingToolbar, type CanvasTool } from './ink/DrawingToolbar'
import { readToolbarDock, writeToolbarDock, type ToolbarDock } from './layoutPrefs'
import { LinkedReferences } from './LinkedReferences'
import { BoardPicture } from './media/BoardPicture'
import { ManagePicturesDialog } from './media/ManagePicturesDialog'
import { startImageUpload } from './media/imageUploads'
import { PageMediaContext, setCurrentPageMedia, type PageMedia } from './media/pictureContext'
import {
  NotebookRingsOverlay,
  SketchFilterDef,
  WashiTapeStrip,
} from './notebook/NotebookDecorations'
import { SheetGuides } from './notebook/SheetGuides'
import {
  A4_HEIGHT_PX,
  SHEET_WIDTH_PX,
  TEXT_SCALE,
  ZOOM_DEFAULT,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  clampZoom,
  computeFitPageZoom,
  computeFitWidthZoom,
  computeZoomCenteredScroll,
  normalizeNotebookSettings,
  resolveLineStep,
  writingMode,
  type WritingMode,
} from './notebook/settings'
import { PageHeader } from './PageHeader'
import { usePagesStore } from './pagesStore'
import { extractBodyText } from './snapshot'
import { SaveTemplateDialog } from './templates/SaveTemplateDialog'
import { MAX_PAGE_TITLE } from './types'
import { usePreferences } from '@/features/settings/preferencesStore'
import { useWorkspace } from '@/features/workspace/workspaceStore'
import { useAppSettings } from '@/lib/appSettings'
import { cn } from '@/lib/cn'

interface PageSheetProps {
  page: PageRow | null
  title: string
  wordCount: number
  canEdit: boolean
  fragment?: Y.XmlFragment | null
  yDoc?: Y.Doc | null
  staticContent?: PageJsonContent | null
  hasAnyPages: boolean
  recoveredNotice: boolean
  tooLargeNotice: boolean
  deletedNotice: boolean
  scrollUid?: string | null
  zoom?: number
  onZoomChange?: (zoom: number) => void
  focusMode?: boolean
  onToggleFocus?: () => void
  styleOpen?: boolean
  onOpenStyle?: () => void
  hasOutline?: boolean
  outlineCollapsed?: boolean
  onToggleOutline?: () => void
  onLangChange?: (lang: 'en' | 'ar' | 'de') => void
  onChangeMode?: (mode: WritingMode) => void
  onTitleChange: (next: string) => void
  onTitleBlur: () => void
  onJsonChange?: (json: PageJsonContent) => void
  onTocUpdate?: (items: TableOfContentData) => void
  onScrollParent?: () => HTMLElement | Window
  onOpenRef?: (kind: PageRefKind, id: string, uid?: string) => void
  onOpenTag?: (tagName: string) => void
  onOpenDate?: (iso: string) => void
  onApplyTemplateSettings?: (settings: Partial<PageSettings>) => void
  onSelectPage?: (pageId: string, blockUid?: string) => void
  onCreateFirstPage?: () => void
  onOpenFirstPage?: () => void
  onDismissDeleted?: () => void
  onRestoreSnapshot?: () => void
}

export function PageSheet({
  page,
  title,
  wordCount,
  canEdit,
  fragment,
  yDoc,
  staticContent,
  hasAnyPages,
  recoveredNotice,
  tooLargeNotice,
  deletedNotice,
  scrollUid,
  zoom = ZOOM_DEFAULT,
  onZoomChange,
  focusMode = false,
  onToggleFocus,
  styleOpen = false,
  onOpenStyle,
  hasOutline = false,
  outlineCollapsed = true,
  onToggleOutline,
  onLangChange,
  onChangeMode,
  onTitleChange,
  onTitleBlur,
  onJsonChange,
  onTocUpdate,
  onScrollParent,
  onOpenRef,
  onOpenTag,
  onOpenDate,
  onApplyTemplateSettings,
  onSelectPage,
  onCreateFirstPage,
  onOpenFirstPage,
  onDismissDeleted,
  onRestoreSnapshot,
}: PageSheetProps) {
  const { t } = useTranslation()
  const boardApiRef = useRef<(() => BoardApi | null) | null>(null)
  const [boardExportOpen, setBoardExportOpen] = useState(false)
  const [editingCard, setEditingCard] = useState<string | null>(null)
  const sheetPaperRef = useRef<HTMLDivElement>(null)
  const editorActionsRef = useRef<{ openFind: () => void; openShortcuts: () => void } | null>(null)
  const [editorInst, setEditorInst] = useState<Editor | null>(null)
  const saveState = usePagesStore((s) => s.saveState)
  const fromCache = usePagesStore((s) => s.fromCache)

  const prefSmartSymbols = usePreferences((s) => s.smartSymbols)
  const prefArrowFlip = usePreferences((s) => s.arrowFlip)
  const prefSnapShapes = usePreferences((s) => s.snapShapes)
  const prefPenSize = usePreferences((s) => s.defaultPenSize)
  const prefAutoPenToolbar = usePreferences((s) => s.autoPenToolbar)
  const prefMathSize = usePreferences((s) => s.mathSize)

  const [penOverlayActive, setPenOverlayActive] = useState(false)
  const [penTool, setPenTool] = useState<CanvasTool>('pen')
  const [penColor, setPenColor] = useState('palette')
  const [penSizeOverride, setPenSizeOverride] = useState<number | null>(null)
  const [penSnapOverride, setPenSnapOverride] = useState<boolean | null>(null)
  const [dock, setDock] = useState<ToolbarDock>(() => readToolbarDock())
  const penSize = penSizeOverride ?? prefPenSize
  const penSnapShapes = penSnapOverride ?? prefSnapShapes
  const [hideRecall, setHideRecall] = useState(false)
  const [aiCardsOpen, setAiCardsOpen] = useState(false)
  const [aiPanelState, setAiPanelState] = useState<{
    open: boolean
    range: { from: number; to: number } | null
    text: string
    action: PageAiAction | null
  }>({ open: false, range: null, text: '', action: null })
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false)
  const [exportPagesOpen, setExportPagesOpen] = useState(false)
  const [printPagesOpen, setPrintPagesOpen] = useState(false)
  const mapTitle = useWorkspace((s) => s.map?.title) ?? ''
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null)
  const [sendMapState, setSendMapState] = useState<{
    open: boolean
    content: PageJsonContent | null
    selectionOnly: boolean
  }>({ open: false, content: null, selectionOnly: false })
  const [fetchedLinks, setFetchedLinks] = useState<{
    key: string
    rows: Array<{ page_uid: string; node_id: string }>
  }>({ key: '', rows: [] })
  const linksKey = page ? `${page.map_id}:${page.id}` : ''
  const nodeLinks = page && fetchedLinks.key === linksKey ? fetchedLinks.rows : []

  const registerEditorActions = useCallback(
    (actions: { openFind: () => void; openShortcuts: () => void }) => {
      editorActionsRef.current = actions
    },
    [],
  )

  const applyZoom = useCallback(
    (nextRaw: number) => {
      if (!onZoomChange) return
      const next = clampZoom(nextRaw)
      if (next === zoom) return
      const scroller = onScrollParent?.()
      if (scroller && scroller !== window) {
        const el = scroller as HTMLElement
        const nextScroll = computeZoomCenteredScroll({
          scrollTop: el.scrollTop,
          scrollLeft: el.scrollLeft,
          viewportHeight: el.clientHeight,
          viewportWidth: el.clientWidth,
          prevZoom: zoom,
          nextZoom: next,
        })
        onZoomChange(next)
        requestAnimationFrame(() => {
          el.scrollTop = nextScroll.scrollTop
          el.scrollLeft = nextScroll.scrollLeft
        })
      } else {
        onZoomChange(next)
      }
    },
    [onZoomChange, onScrollParent, zoom],
  )

  useEffect(() => {
    if (!onZoomChange) return
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key === '0') {
        e.preventDefault()
        applyZoom(ZOOM_DEFAULT)
      }
    }
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      if (!sheetPaperRef.current?.contains(e.target as Node)) return
      e.preventDefault()
      const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP
      applyZoom(zoom + delta)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('wheel', onWheel)
    }
  }, [onZoomChange, applyZoom, zoom])

  useEffect(() => {
    if (!page) return
    const key = `${page.map_id}:${page.id}`
    let cancelled = false
    void fetchPageNodeLinks(page.map_id, page.id)
      .then((rows) => {
        if (!cancelled) setFetchedLinks({ key, rows })
      })
      .catch(() => {
        if (!cancelled) setFetchedLinks({ key, rows: [] })
      })
    return () => {
      cancelled = true
    }
  }, [page])

  const linkedNodesByUid = new Map<string, string>()
  let linkedRootNodeId: string | null = null
  for (const row of nodeLinks) {
    if (row.page_uid === 'root') linkedRootNodeId = row.node_id
    else if (row.page_uid) linkedNodesByUid.set(row.page_uid, row.node_id)
  }

  useEffect(() => {
    if (!canEdit || !prefAutoPenToolbar) return
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'pen') setPenOverlayActive(true)
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [canEdit, prefAutoPenToolbar])

  const handleDockChange = (next: ToolbarDock) => {
    setDock(next)
    writeToolbarDock(next)
  }

  // Clicking empty sheet area below the last block focuses the end (adding an empty paragraph if needed).
  const handleEmptySheetClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canEdit || !editorInst || editorInst.isDestroyed || penOverlayActive) return
    if (e.target !== e.currentTarget) return
    const lastNode = editorInst.state.doc.lastChild
    const endPos = editorInst.state.doc.content.size
    if (!lastNode || lastNode.type.name !== 'paragraph') {
      editorInst
        .chain()
        .insertContentAt(endPos, { type: 'paragraph' })
        .focus('end')
        .run()
    } else {
      editorInst.chain().focus('end').run()
    }
  }

  const imagesEnabled = useAppSettings((s) => s.imagesEnabled)
  const isBoard = page !== null && writingMode(page.settings) === 'board'
  const staticDoc = useStaticPageDoc(page, isBoard && !yDoc)
  const boardDoc = isBoard ? (yDoc ?? staticDoc) : null

  const mediaDoc = yDoc ?? staticDoc
  const mediaMap = page?.map_id
  const mediaPage = page?.id
  const mediaImgx = mediaDoc ? undefined : (page?.board_json as { imgx?: unknown } | null | undefined)?.imgx
  const media = useMemo<PageMedia | null>(
    () => (mediaMap && mediaPage ? { mapId: mediaMap, pageId: mediaPage, doc: mediaDoc, imgx: mediaImgx } : null),
    [mediaMap, mediaPage, mediaDoc, mediaImgx],
  )
  useEffect(() => {
    if (!canEdit || !yDoc) return
    setCurrentPageMedia(media)
    return () => setCurrentPageMedia(null)
  }, [media, canEdit, yDoc])
  const [picturesOpen, setPicturesOpen] = useState(false)
  useEffect(() => {
    const open = () => setPicturesOpen(true)
    window.addEventListener('mynota:manage-images', open)
    return () => window.removeEventListener('mynota:manage-images', open)
  }, [])
  const addPicture = useCallback(
    (id: string, file: Blob) => {
      if (media) void startImageUpload(media, id, file)
    },
    [media],
  )
  const renderPicture = useCallback(
    (item: BoardItem, ui: { selected: boolean; toolbarHost: HTMLElement | null }) =>
      boardDoc ? (
        <BoardPicture doc={boardDoc} item={item} canEdit={canEdit && Boolean(yDoc)} {...ui} />
      ) : null,
    [boardDoc, canEdit, yDoc],
  )

  // An editor belongs to one card; nothing may keep writing into it after the card closed.
  if (isBoard && !editingCard && editorInst) setEditorInst(null)

  if (deletedNotice) {
    return (
      <div className="mx-auto w-full max-w-[794px]">
        <div className="mynota-page-sheet rounded-neo-lg border-2 border-line bg-surface p-6 text-ink neo-shadow sm:p-10">
          <Alert tone="warning">
            <p className="font-bold">{t('pages.deletedTitle')}</p>
            <p className="mt-1 text-sm">{t('pages.deletedNotice')}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {onOpenFirstPage && (
                <Button size="sm" onClick={onOpenFirstPage}>
                  {t('pages.openAnother')}
                </Button>
              )}
              {onDismissDeleted && (
                <Button variant="secondary" size="sm" onClick={onDismissDeleted}>
                  {t('common.close')}
                </Button>
              )}
            </div>
          </Alert>
        </div>
      </div>
    )
  }

  if (!page) {
    return (
      <div className="mx-auto w-full max-w-[794px]">
        <div className="mynota-page-sheet flex min-h-[54vh] flex-col items-center justify-center rounded-neo-lg border-2 border-line bg-surface p-8 text-center text-ink neo-shadow sm:p-12">
          <h2 className="text-xl font-bold">
            {hasAnyPages ? t('pages.empty.pickTitle') : t('pages.empty.title')}
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-muted">
            {hasAnyPages
              ? t('pages.empty.pickBody')
              : canEdit
                ? t('pages.empty.body')
                : t('pages.empty.readOnlyBody')}
          </p>
          {canEdit && onCreateFirstPage && (
            <Button
              size="md"
              className="mt-5"
              icon={<FilePlus2 size={17} aria-hidden />}
              onClick={onCreateFirstPage}
            >
              {t('pages.tree.newPage')}
            </Button>
          )}
          {canEdit && onCreateFirstPage && (
            <Button
              size="md"
              variant="secondary"
              className="mt-2"
              icon={<FileInput size={17} aria-hidden />}
              onClick={() => useBuildStore.getState().open({ target: { kind: 'new', parentId: null } })}
            >
              {t('pages.build.menu')}
            </Button>
          )}
        </div>
      </div>
    )
  }

  const nb = normalizeNotebookSettings(page.settings)
  const mode = writingMode(page.settings)
  const sheetStyle = {
    '--zoom': zoom / 100,
    // Cards on a board have their own sizes, which a larger text would push apart.
    '--ts': mode === 'board' ? 1 : TEXT_SCALE[nb.textSize],
    ...(nb.lineStep ? { '--nb-line-step': `${nb.lineStep}px` } : {}),
  } as CSSProperties
  const showMarginLine = nb.paper === 'margin' || nb.paper === 'cornell'

  const handleFitWidth = () => {
    const scroller = onScrollParent?.()
    const vw = scroller && scroller !== window ? (scroller as HTMLElement).clientWidth : window.innerWidth
    const baseW = SHEET_WIDTH_PX[nb.width] ?? 1360
    applyZoom(computeFitWidthZoom(vw, baseW, 48))
  }

  const handleFitPage = () => {
    const scroller = onScrollParent?.()
    const vw = scroller && scroller !== window ? (scroller as HTMLElement).clientWidth : window.innerWidth
    const vh = scroller && scroller !== window ? (scroller as HTMLElement).clientHeight : window.innerHeight
    const baseW = SHEET_WIDTH_PX[nb.width] ?? 1360
    applyZoom(computeFitPageZoom(vw, vh, baseW, A4_HEIGHT_PX, 48))
  }

  const rtl = nb.lang ? nb.lang === 'ar' : document.documentElement.dir === 'rtl'
  const readJson = (): PageJsonContent => {
    if (boardDoc)
      return appendCardsAsSections(
        pageDocToJson(boardDoc),
        boardJsonItems(buildBoardJson(boardDoc)),
        { rtl, untitled: t('pages.board.emptyCard') },
      )
    return (editorInst?.getJSON() as PageJsonContent | undefined) ?? staticContent ?? page.content_json ?? { type: 'doc' }
  }
  const dialogOpen =
    aiCardsOpen || aiPanelState.open || saveTemplateOpen || exportPagesOpen || printPagesOpen
  const currentJson = dialogOpen ? readJson() : page.content_json

  const editorProps = {
    pageId: page.id,
    lang: nb.lang,
    paper: nb.paper,
    smartSymbols: nb.smartSymbols && prefSmartSymbols,
    arrowFlip: prefArrowFlip === 'off' ? ('off' as const) : nb.arrowFlip,
    canEdit,
    linkedNodesByUid,
    onTocUpdate,
    onScrollParent,
    onOpenRef,
    onOpenTag,
    onOpenDate,
    onApplyTemplateSettings,
    onEditorReady: setEditorInst,
    onRegisterActions: registerEditorActions,
    onOpenAiTools: (
      range: { from: number; to: number } | null,
      text: string,
      action?: PageAiAction | null,
    ) => setAiPanelState({ open: true, range, text, action: action ?? null }),
    onSendSelectionToMap: (selDoc: PageJsonContent) =>
      setSendMapState({ open: true, content: selDoc, selectionOnly: true }),
  }

  const renderCard = (item: BoardItem, onLimit: () => void, overlayHost: HTMLElement | null) => {
    if (!boardDoc) return null
    const main = item.id === MAIN_CARD_ID
    return (
      <PageEditorErrorBoundary
        pageId={page.id}
        canRestoreSnapshot={Boolean(onRestoreSnapshot)}
        onRestoreFromSnapshot={onRestoreSnapshot}
      >
        <PageEditor
          key={item.id}
          {...editorProps}
          fragment={cardFragment(boardDoc, item.id)}
          yDoc={boardDoc}
          externalUndo
          overlayHost={overlayHost}
          charLimit={main ? undefined : MAX_CARD_CHARS}
          onCharLimit={onLimit}
        />
      </PageEditorErrorBoundary>
    )
  }

  const header = !focusMode && (
              <PageHeader
                page={page}
                canEdit={canEdit}
                focusMode={focusMode}
                onToggleFocus={onToggleFocus}
                styleOpen={styleOpen}
                onOpenStyle={onOpenStyle}
                hasOutline={hasOutline}
                outlineCollapsed={outlineCollapsed}
                onToggleOutline={onToggleOutline}
                penOverlayActive={penOverlayActive}
                onTogglePenOverlay={() => setPenOverlayActive((a) => !a)}
                hideRecall={hideRecall}
                onToggleHideRecall={() => {
                  setHideRecall((h) => !h)
                  sheetPaperRef.current
                    ?.querySelectorAll('[data-revealed="true"]')
                    .forEach((el) => el.removeAttribute('data-revealed'))
                }}
                onOpenAiCards={() => setAiCardsOpen(true)}
                onOpenAiTools={() =>
                  setAiPanelState({
                    open: true,
                    range: null,
                    text: extractBodyText(readJson()),
                    action: null,
                  })
                }
                onOpenSendToMap={() =>
                  setSendMapState({
                    open: true,
                    content: readJson(),
                    selectionOnly: false,
                  })
                }
                onOpenSaveTemplate={() => setSaveTemplateOpen(true)}
                onOpenExport={() => setExportPagesOpen(true)}
                onOpenPrint={() => (boardDoc ? setBoardExportOpen(true) : setPrintPagesOpen(true))}
                onOpenPictures={canEdit ? () => setPicturesOpen(true) : undefined}
                onAddFromSource={canEdit && yDoc ? () => useBuildStore.getState().open({ target: { kind: 'append', pageId: page.id } }) : undefined}
                onOpenFind={() => editorActionsRef.current?.openFind()}
                onOpenShortcuts={() => editorActionsRef.current?.openShortcuts()}
                onRestoreSnapshot={onRestoreSnapshot}
                linkedRootNodeId={linkedRootNodeId}
                onLangChange={onLangChange}
                onChangeMode={onChangeMode}
                onSelectPage={(id) => onSelectPage?.(id)}
                onDeleted={onOpenFirstPage}
              />
            
  )

  const titleInput = (
            <div className="mynota-title-wrap" data-nb-title-style={nb.titleStyle}>
              {nb.titleStyle === 'tape' && <WashiTapeStrip position="top-center" pattern="stripes" />}
              <input
                type="text"
                dir="auto"
                lang={nb.lang}
                readOnly={!canEdit}
                value={title}
                maxLength={MAX_PAGE_TITLE}
                placeholder={t('pages.untitled')}
                aria-label={t('pages.titleLabel')}
                onChange={(e) => onTitleChange(e.target.value)}
                onBlur={onTitleBlur}
                className="mynota-title-input"
              />
            </div>
  )

  const mobileSaveLabel = fromCache
    ? t('pages.header.offline')
    : saveState === 'saving'
      ? t('ws.saving')
      : saveState === 'pending'
        ? t('ws.unsaved')
        : saveState === 'error'
          ? t('ws.saveError')
          : t('ws.saved')

  return (
    <PageMediaContext.Provider value={media}>
    <div
      className={cn('mynota-nb-container relative', boardDoc && 'flex h-full min-h-0 flex-col')}
      data-page-mode={mode}
      data-nb-width={boardDoc ? 'full' : nb.width}
      data-nb-density={nb.density}
      style={sheetStyle}
    >
      {/* Non-blocking offline banner when reading/editing cached copy */}
      {fromCache && (
        <div className="mynota-print-hide mb-2 flex items-center gap-2 rounded-neo border border-warning/40 bg-warning-soft px-3 py-1.5 text-xs font-semibold text-ink">
          <WifiOff size={14} className="shrink-0 text-warning" aria-hidden />
          <span>{t('pages.header.offlineBanner')}</span>
        </div>
      )}

      {(recoveredNotice || tooLargeNotice) && (
        <div className="mynota-print-hide mb-3 space-y-2">
          {recoveredNotice && <Alert tone="info">{t('pages.recoveredNotice')}</Alert>}
          {tooLargeNotice && <Alert tone="warning">{t('pages.tooLargeNotice')}</Alert>}
        </div>
      )}

      {nb.sketchy && <SketchFilterDef />}

      {boardDoc ? (
        <article
          className="mynota-page-sheet mynota-board-page flex min-h-0 flex-1 flex-col"
          data-nb-palette={nb.palette}
          data-nb-font={nb.fontPair}
          data-nb-bullet={nb.bulletStyle}
          data-nb-title-style={nb.titleStyle}
          data-nb-density={nb.density}
          data-math-size={nb.mathSize ?? prefMathSize}
          style={{ ...sheetStyle, '--zoom': 1 } as CSSProperties}
        >
          <div className="mynota-board-head mynota-print-hide">
            {header}
            {!focusMode && titleInput}
          </div>
          <BoardCanvas
            key={`${page.id}:${yDoc ? 'live' : 'static'}`}
            pageId={page.id}
            doc={boardDoc}
            canEdit={canEdit && Boolean(yDoc)}
            paper={nb.paper}
            lineStep={resolveLineStep(nb)}
            rtl={rtl}
            editor={editorInst}
            scrollUid={scrollUid}
            renderEditor={renderCard}
            renderImage={renderPicture}
            onAddImage={canEdit && yDoc && imagesEnabled ? addPicture : undefined}
            mainFooter={
              <div className="mynota-print-hide">
                <LinkedReferences
                  pageId={page.id}
                  onOpenPage={(id, uid) => onSelectPage?.(id, uid)}
                />
              </div>
            }
            onEditingChange={setEditingCard}
            apiRef={boardApiRef}
          />
        </article>
      ) : (
      <article
        data-buddy-perch="margin"
        data-buddy-avoid="soft"
        className={cn('mynota-page-sheet', penOverlayActive && 'mynota-pen-active')}
        data-nb-palette={nb.palette}
        data-nb-font={nb.fontPair}
        data-nb-rings={nb.rings}
        data-nb-bullet={nb.bulletStyle}
        data-nb-title-style={nb.titleStyle}
        data-nb-density={nb.density}
        data-math-size={nb.mathSize ?? prefMathSize}
        style={sheetStyle}
        onTouchStart={(e) => {
          if (!onZoomChange || e.touches.length !== 2) return
          const [a, b] = [e.touches[0], e.touches[1]]
          if (!a || !b) return
          pinchRef.current = {
            dist: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
            startZoom: zoom,
          }
        }}
        onTouchMove={(e) => {
          const pinch = pinchRef.current
          if (!pinch || !onZoomChange || e.touches.length !== 2) return
          const [a, b] = [e.touches[0], e.touches[1]]
          if (!a || !b || pinch.dist <= 10) return
          const nextDist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)
          const ratio = nextDist / pinch.dist
          onZoomChange(clampZoom(Math.round((pinch.startZoom * ratio) / 10) * 10))
        }}
        onTouchEnd={() => {
          pinchRef.current = null
        }}
      >
        <div ref={sheetPaperRef} className="mynota-sheet-paper" data-nb-paper={nb.paper}>
          <NotebookRingsOverlay rings={nb.rings} perSheet={mode === 'sheets'} zoom={zoom} />
          {mode === 'sheets' && <SheetGuides paperRef={sheetPaperRef} zoom={zoom} />}
          {showMarginLine && <div className="mynota-sheet-margin-line" aria-hidden="true" />}
          <div
            className="mynota-sheet-border-layer"
            data-nb-border={nb.border}
            data-nb-sketchy={String(nb.sketchy)}
            aria-hidden="true"
          />

          <div
            className={cn(
              'mynota-sheet-inner flex min-h-[inherit] flex-col',
              hideRecall && 'mynota-hide-recall',
            )}
            onClick={(e) => {
              if (!hideRecall) return
              const target = (e.target as HTMLElement | null)?.closest('.mynota-card-back-blur')
              if (target) {
                const cur = target.getAttribute('data-revealed') === 'true'
                target.setAttribute('data-revealed', cur ? 'false' : 'true')
              }
            }}
          >
            {header}
            {titleInput}

            <PageEditorErrorBoundary
              pageId={page.id}
              canRestoreSnapshot={Boolean(onRestoreSnapshot)}
              onRestoreFromSnapshot={onRestoreSnapshot}
            >
              <PageEditor
                key={`${page.id}:${fragment ? 'live' : 'static'}`}
                {...editorProps}
                fragment={fragment}
                yDoc={yDoc}
                staticContent={staticContent ?? page.content_json}
                scrollUid={scrollUid}
                onJsonChange={onJsonChange}
              />
            </PageEditorErrorBoundary>

            {/* Clickable empty writing area below last block */}
            <div
              onClick={handleEmptySheetClick}
              aria-hidden="true"
              className={cn('min-h-[240px] flex-1', canEdit && 'cursor-text')}
            />

            <LinkedReferences
              pageId={page.id}
              onOpenPage={(id, uid) => onSelectPage?.(id, uid)}
            />
          </div>

          <AnnotationOverlay
            doc={yDoc ?? null}
            editor={editorInst}
            canEdit={canEdit}
            sheetRef={sheetPaperRef}
            zoom={zoom}
            penOverlayActive={penOverlayActive}
            penTool={
              (penTool === 'eraser' || penTool === 'lasso' || penTool === 'hand'
                ? 'pen'
                : penTool) as StrokeTool
            }
            penColor={penColor}
            penSize={penSize}
            penSnapShapes={penSnapShapes}
            penEraserActive={penTool === 'eraser'}
          />
        </div>
      </article>
      )}

      {/* Slim status line below sheet (word count + small-screen save state) */}
      <div className="mynota-print-hide mt-1 flex items-center justify-between gap-3 px-1 text-[11px] font-medium text-ink-faint">
        <span className="font-mono tabular-nums">{t('pages.words', { count: wordCount })}</span>
        <span className="sm:hidden">{mobileSaveLabel}</span>
        {focusMode && onToggleFocus && (
          <button
            type="button"
            onClick={onToggleFocus}
            className="cursor-pointer rounded px-2 py-0.5 font-semibold text-ink-muted hover:bg-surface hover:text-ink"
          >
            {t('pages.header.exitFocusMode')}
          </button>
        )}
      </div>

      {/* Pen overlay toolbar stays strictly inside the canvas column */}
      {canEdit && penOverlayActive && !boardDoc && (
        <div className="mynota-print-hide sticky bottom-3 z-[var(--z-toolbar,30)] mt-3 flex justify-center px-3">
          <div className="max-w-full">
            <DrawingToolbar
              tool={penTool}
              color={penColor}
              size={penSize}
              snapShapes={penSnapShapes}
              dock={dock}
              onDockChange={handleDockChange}
              onToolChange={setPenTool}
              onColorChange={setPenColor}
              onSizeChange={setPenSizeOverride}
              onToggleSnap={() => setPenSnapOverride((s) => !(s ?? prefSnapShapes))}
              onClose={() => setPenOverlayActive(false)}
            />
          </div>
        </div>
      )}

      {/* Floating Zoom pill anchored at bottom-end of canvas column */}
      {onZoomChange && !boardDoc && (
        <div
          role="group"
          aria-label={t('pages.header.zoom')}
          data-buddy-avoid
          className="mynota-print-hide sticky bottom-3 z-[var(--z-sticky,10)] ms-auto mt-2 flex w-fit items-center gap-0.5 rounded-full border border-line-soft bg-surface/95 px-1.5 py-1 text-ink shadow-sm backdrop-blur-sm"
        >
          <button
            type="button"
            disabled={zoom <= ZOOM_MIN}
            onClick={() => applyZoom(zoom - ZOOM_STEP)}
            aria-label={t('pages.header.zoomOut')}
            title={t('pages.header.zoomOut')}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full hover:bg-paper-sunken disabled:opacity-40"
          >
            <Minus size={12} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => applyZoom(ZOOM_DEFAULT)}
            title={`${t('pages.header.zoomReset')} (Ctrl+0)`}
            className="min-w-[3.2rem] cursor-pointer rounded-full px-1.5 font-mono text-[11px] font-bold tabular-nums hover:bg-paper-sunken"
          >
            {zoom}%
          </button>
          <button
            type="button"
            disabled={zoom >= ZOOM_MAX}
            onClick={() => applyZoom(zoom + ZOOM_STEP)}
            aria-label={t('pages.header.zoomIn')}
            title={t('pages.header.zoomIn')}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full hover:bg-paper-sunken disabled:opacity-40"
          >
            <Plus size={12} aria-hidden />
          </button>
          <span aria-hidden className="mx-0.5 h-4 w-px bg-line-subtle" />
          <button
            type="button"
            onClick={handleFitWidth}
            title={t('pages.header.fitWidth')}
            aria-label={t('pages.header.fitWidth')}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <ScanSearch size={12} aria-hidden />
          </button>
          <button
            type="button"
            onClick={handleFitPage}
            title={t('pages.header.fitPage')}
            aria-label={t('pages.header.fitPage')}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <Maximize size={12} aria-hidden />
          </button>
        </div>
      )}

      {canEdit && (
        <PageCardsAiDialog
          open={aiCardsOpen}
          title={title}
          bodyText={extractBodyText(currentJson)}
          lang={nb.lang}
          onClose={() => setAiCardsOpen(false)}
          onInsertCards={(cards) => {
            const nodes = [
              {
                type: 'heading',
                attrs: { level: 2 },
                content: [{ type: 'text', text: t('pages.cards.sectionHeading') }],
              },
              {
                type: 'bulletList',
                content: cards.map((c) => ({
                  type: 'listItem',
                  content: [
                    {
                      type: 'paragraph',
                      content: [
                        {
                          type: 'text',
                          text: c.kind === 'cloze' ? c.front : `${c.front} >> ${c.back}`,
                        },
                      ],
                    },
                  ],
                })),
              },
            ]
            if (boardDoc) {
              addCardFromJson(boardDoc, { type: 'doc', content: nodes })
              return
            }
            if (!editorInst || editorInst.isDestroyed) return
            const end = editorInst.state.doc.content.size
            editorInst.chain().insertContentAt(end, nodes).run()
          }}
        />
      )}

      {canEdit && (
        <SendToMapDialog
          open={sendMapState.open}
          page={page}
          contentJson={sendMapState.content}
          selectionOnly={sendMapState.selectionOnly}
          onClose={() => setSendMapState((s) => ({ ...s, open: false }))}
          onApplied={() => {
            if (!page) return
            const key = `${page.map_id}:${page.id}`
            void fetchPageNodeLinks(page.map_id, page.id)
              .then((rows) => setFetchedLinks({ key, rows }))
              .catch(() => {})
          }}
        />
      )}

      {canEdit && saveTemplateOpen && (
        <SaveTemplateDialog
          open={saveTemplateOpen}
          page={page}
          contentJson={currentJson}
          onClose={() => setSaveTemplateOpen(false)}
        />
      )}

      {canEdit && aiPanelState.open && (
        <PageAiPanel
          open={aiPanelState.open}
          editor={editorInst}
          pageTitle={title}
          pageBodyText={extractBodyText(currentJson)}
          language={nb.lang ?? null}
          selectionRange={aiPanelState.range}
          selectedText={aiPanelState.text}
          initialAction={aiPanelState.action}
          onClose={() => setAiPanelState((s) => ({ ...s, open: false }))}
        />
      )}

      <ExportPagesDialog
        open={exportPagesOpen}
        onClose={() => setExportPagesOpen(false)}
        activePage={page}
        activeContent={currentJson}
        activeYDoc={yDoc ?? null}
        getSheetElement={boardDoc ? undefined : () => sheetPaperRef.current}
        canEdit={canEdit}
        mapTitle={mapTitle}
        onImportedPage={(id) => onSelectPage?.(id)}
      />

      {boardDoc && (
        <BoardExportDialog
          open={boardExportOpen}
          title={title || t('pages.untitled')}
          apiRef={boardApiRef}
          onClose={() => setBoardExportOpen(false)}
        />
      )}

      <PrintPagesDialog
        open={printPagesOpen}
        onClose={() => setPrintPagesOpen(false)}
        activePage={page}
        activeContent={currentJson}
        activeYDoc={yDoc}
        mapTitle={mapTitle}
      />
      <CardPreviewHost pageId={page.id} title={title} />
      {canEdit ? <AskAiHost editor={editorInst} doc={yDoc ?? null} title={title} language={page.settings?.lang ?? null} /> : null}
    </div>
      {picturesOpen && mediaMap && (
        <ManagePicturesDialog mapId={mediaMap} canEdit={canEdit} onClose={() => setPicturesOpen(false)} />
      )}
    </PageMediaContext.Provider>
  )
}
