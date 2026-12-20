import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Editor } from '@tiptap/core'
import type { TableOfContentData } from '@tiptap/extension-table-of-contents'
import { FilePlus2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { Alert, Button } from '@/components/ui'
import type { PageAiAction } from '@/ai/schemas/pageAi'
import type { PageJsonContent, PageRefKind, PageRow, PageSettings } from '@/lib/database.types'
import { PageAiPanel } from './ai/PageAiPanel'
import { AnnotationOverlay } from './annotations/AnnotationOverlay'
import type { StrokeTool } from './annotations/schema'
import { fetchPageNodeLinks } from './bridge/bridgeRepo'
import { SendToMapDialog } from './bridge/SendToMapDialog'
import { PageCardsAiDialog } from './cards/PageCardsAiDialog'
import { PageEditor } from './editor/PageEditor'
import { PageEditorErrorBoundary } from './editor/PageEditorErrorBoundary'
import { ExportPagesDialog } from './export/ExportPagesDialog'
import { PrintPagesDialog } from './export/PrintPagesDialog'
import { DrawingToolbar, type CanvasTool } from './ink/DrawingToolbar'
import { LinkedReferences } from './LinkedReferences'
import {
  NotebookRingsOverlay,
  SketchFilterDef,
  WashiTapeStrip,
} from './notebook/NotebookDecorations'
import { ZOOM_DEFAULT, clampZoom, normalizeNotebookSettings } from './notebook/settings'
import { PageHeader } from './PageHeader'
import { extractBodyText } from './snapshot'
import { SaveTemplateDialog } from './templates/SaveTemplateDialog'
import { MAX_PAGE_TITLE } from './types'
import { usePreferences } from '@/features/settings/preferencesStore'
import { useWorkspace } from '@/features/workspace/workspaceStore'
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
  onLangChange?: (lang: 'en' | 'ar' | 'de') => void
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
  onLangChange,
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
  const sheetPaperRef = useRef<HTMLDivElement>(null)
  const [editorInst, setEditorInst] = useState<Editor | null>(null)
  const prefSmartSymbols = usePreferences((s) => s.smartSymbols)
  const prefArrowFlip = usePreferences((s) => s.arrowFlip)
  const prefSnapShapes = usePreferences((s) => s.snapShapes)
  const prefPenSize = usePreferences((s) => s.defaultPenSize)
  const prefAutoPenToolbar = usePreferences((s) => s.autoPenToolbar)

  const [penOverlayActive, setPenOverlayActive] = useState(false)
  const [penTool, setPenTool] = useState<CanvasTool>('pen')
  const [penColor, setPenColor] = useState('palette')
  const [penSizeOverride, setPenSizeOverride] = useState<number | null>(null)
  const [penSnapOverride, setPenSnapOverride] = useState<boolean | null>(null)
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
        </div>
      </div>
    )
  }

  const nb = normalizeNotebookSettings(page.settings)
  const zoomStyle = { '--zoom': zoom / 100 } as CSSProperties
  const showMarginLine = nb.paper === 'margin' || nb.paper === 'cornell'

  return (
    <div
      className="mynota-nb-container pb-16 sm:pb-6"
      data-nb-width={nb.width}
      style={zoomStyle}
    >
      {(recoveredNotice || tooLargeNotice) && (
        <div className="mynota-print-hide mb-3 space-y-2">
          {recoveredNotice && <Alert tone="info">{t('pages.recoveredNotice')}</Alert>}
          {tooLargeNotice && <Alert tone="warning">{t('pages.tooLargeNotice')}</Alert>}
        </div>
      )}

      {nb.sketchy && <SketchFilterDef />}

      <article
        className={cn('mynota-page-sheet', penOverlayActive && 'mynota-pen-active')}
        data-nb-palette={nb.palette}
        data-nb-font={nb.fontPair}
        data-nb-rings={nb.rings}
        data-nb-bullet={nb.bulletStyle}
        data-nb-title-style={nb.titleStyle}
        style={zoomStyle}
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
          <NotebookRingsOverlay rings={nb.rings} />
          {showMarginLine && <div className="mynota-sheet-margin-line" aria-hidden="true" />}
          <div
            className="mynota-sheet-border-layer"
            data-nb-border={nb.border}
            data-nb-sketchy={String(nb.sketchy)}
            aria-hidden="true"
          />

          <div
            className={cn('mynota-sheet-inner', hideRecall && 'mynota-hide-recall')}
            onClick={(e) => {
              if (!hideRecall) return
              const target = (e.target as HTMLElement | null)?.closest('.mynota-card-back-blur')
              if (target) {
                const cur = target.getAttribute('data-revealed') === 'true'
                target.setAttribute('data-revealed', cur ? 'false' : 'true')
              }
            }}
          >
            <PageHeader
              page={page}
              wordCount={wordCount}
              canEdit={canEdit}
              zoom={zoom}
              onZoomChange={onZoomChange}
              focusMode={focusMode}
              onToggleFocus={onToggleFocus}
              styleOpen={styleOpen}
              onOpenStyle={onOpenStyle}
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
                  text: extractBodyText(editorInst?.getJSON() ?? staticContent ?? page.content_json),
                  action: null,
                })
              }
              onOpenSendToMap={() =>
                setSendMapState({
                  open: true,
                  content: (editorInst?.getJSON() as PageJsonContent | undefined) ?? staticContent ?? page.content_json,
                  selectionOnly: false,
                })
              }
              onOpenSaveTemplate={() => setSaveTemplateOpen(true)}
              onOpenExport={() => setExportPagesOpen(true)}
              onOpenPrint={() => setPrintPagesOpen(true)}
              onRestoreSnapshot={onRestoreSnapshot}
              linkedRootNodeId={linkedRootNodeId}
              onLangChange={onLangChange}
              onSelectPage={(id) => onSelectPage?.(id)}
              onDeleted={onOpenFirstPage}
            />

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

            <PageEditorErrorBoundary
              pageId={page.id}
              canRestoreSnapshot={Boolean(onRestoreSnapshot)}
              onRestoreFromSnapshot={onRestoreSnapshot}
            >
              <PageEditor
                key={`${page.id}:${fragment ? 'live' : 'static'}`}
                pageId={page.id}
                lang={nb.lang}
                paper={nb.paper}
                smartSymbols={nb.smartSymbols && prefSmartSymbols}
                arrowFlip={prefArrowFlip === 'off' ? 'off' : nb.arrowFlip}
                fragment={fragment}
                yDoc={yDoc}
                staticContent={staticContent ?? page.content_json}
                canEdit={canEdit}
                scrollUid={scrollUid}
                linkedNodesByUid={linkedNodesByUid}
                onJsonChange={onJsonChange}
                onTocUpdate={onTocUpdate}
                onScrollParent={onScrollParent}
                onOpenRef={onOpenRef}
                onOpenTag={onOpenTag}
                onOpenDate={onOpenDate}
                onApplyTemplateSettings={onApplyTemplateSettings}
                onEditorReady={setEditorInst}
                onOpenAiTools={(range, text, action) =>
                  setAiPanelState({ open: true, range, text, action: action ?? null })
                }
                onSendSelectionToMap={(selDoc) =>
                  setSendMapState({ open: true, content: selDoc, selectionOnly: true })
                }
              />
            </PageEditorErrorBoundary>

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

      {canEdit && penOverlayActive && (
        <div className="mynota-print-hide fixed inset-x-0 bottom-4 z-40 flex justify-center px-3">
          <DrawingToolbar
            tool={penTool}
            color={penColor}
            size={penSize}
            snapShapes={penSnapShapes}
            onToolChange={setPenTool}
            onColorChange={setPenColor}
            onSizeChange={setPenSizeOverride}
            onToggleSnap={() => setPenSnapOverride((s) => !(s ?? prefSnapShapes))}
            onClose={() => setPenOverlayActive(false)}
          />
        </div>
      )}

      {canEdit && (
        <PageCardsAiDialog
          open={aiCardsOpen}
          title={title}
          bodyText={extractBodyText(editorInst?.getJSON() ?? staticContent ?? page.content_json)}
          lang={nb.lang}
          onClose={() => setAiCardsOpen(false)}
          onInsertCards={(cards) => {
            if (!editorInst || editorInst.isDestroyed) return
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
          contentJson={(editorInst?.getJSON() as PageJsonContent | undefined) ?? staticContent ?? page.content_json}
          onClose={() => setSaveTemplateOpen(false)}
        />
      )}

      {canEdit && aiPanelState.open && (
        <PageAiPanel
          open={aiPanelState.open}
          editor={editorInst}
          pageTitle={title}
          pageBodyText={extractBodyText(editorInst?.getJSON() ?? staticContent ?? page.content_json)}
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
        activeContent={(editorInst?.getJSON() as PageJsonContent | undefined) ?? staticContent ?? page.content_json}
        activeYDoc={yDoc ?? null}
        getSheetElement={() => sheetPaperRef.current}
        canEdit={canEdit}
        mapTitle={mapTitle}
        onImportedPage={(id) => onSelectPage?.(id)}
      />

      <PrintPagesDialog
        open={printPagesOpen}
        onClose={() => setPrintPagesOpen(false)}
        activePage={page}
        activeContent={(editorInst?.getJSON() as PageJsonContent | undefined) ?? staticContent ?? page.content_json}
        mapTitle={mapTitle}
      />
    </div>
  )
}
