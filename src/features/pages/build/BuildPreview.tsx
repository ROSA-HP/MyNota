import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import {
  ArrowDown, ArrowUp, CopyPlus, IndentDecrease, IndentIncrease, Merge, Redo2, RefreshCw, RotateCcw, Split, Sparkles, Trash2, Undo2, type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { Alert, Badge, toast } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { PageJsonContent, PageSettings } from '@/lib/database.types'
import { usePreferences } from '@/features/settings/preferencesStore'
import { PAGE_CONTENT_FRAGMENT, pageDocToJson } from '../live/pageDoc'
import { PageEditor, type EditorActions } from '../editor/PageEditor'
import { duplicateCurrentBlock, indentBlock, moveBlockDown, moveBlockUp, outdentBlock } from '../editor/blockCommands'
import { patchPicture } from '../media/imageUploads'
import { PageMediaContext, setCurrentPageMedia, type PageMedia } from '../media/pictureContext'
import { normalizeNotebookSettings } from '../notebook/settings'
import { AskAiHost } from '../ai/AskAiHost'
import { CardPreviewHost } from '../cards/CardPreviewHost'
import { requestAskAi } from '../ai/askAiBridge'
import { CropDialog } from './CropDialog'
import { cropFigure, saveDraft, type BuildDraft, type DraftFigure } from './draft'
import { BLOCK_KINDS, blockKind, blocksByUid, currentUid, editedBlocks, removedSegments, resetBlock, restoreSegment, sectionAt, setBlockKind, type BlockKind } from './draftBlocks'
import { recropExtras } from './figureTools'
import { SidePanel, type SideTab } from './SidePanel'
import { SourcePane } from './SourcePane'
import type { BuildWarning, Segment } from './types'

const NONE: ReadonlySet<number> = new Set()

function Tool({ icon: Icon, label, onClick, disabled, danger, text }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean; danger?: boolean; text?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      // The cursor stays in the page, so the command knows its block.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-md px-1.5 text-xs font-bold hover:bg-paper-sunken disabled:cursor-default disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:min-w-11',
        danger && 'text-danger',
      )}
    >
      <Icon size={17} aria-hidden />
      {text ? <span>{label}</span> : null}
    </button>
  )
}

export interface PreviewProps {
  draft: BuildDraft
  doc: Y.Doc
  onDraft: (patch: (d: BuildDraft) => BuildDraft) => void
  onRebuild: (editor: Editor, uid: string) => Promise<void>
  rebuilding: boolean
}

export function BuildPreview({ draft, doc, onDraft, onRebuild, rebuilding }: PreviewProps) {
  const { t } = useTranslation()
  const mathSize = usePreferences((s) => s.mathSize)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [json, setJson] = useState<PageJsonContent>(() => pageDocToJson(doc))
  const [side, setSide] = useState<SideTab>(draft.warnings.length ? 'warnings' : 'outline')
  const [view, setView] = useState<'page' | 'source' | 'side'>('page')
  const [cropping, setCropping] = useState<DraftFigure | null>(null)
  const actions = useRef<EditorActions | null>(null)
  const pageRef = useRef<HTMLDivElement>(null)

  // ---- The page as data, a moment after the last key; and the copy on this device.
  const latest = useRef(draft)
  useEffect(() => {
    latest.current = draft
  }, [draft])
  useEffect(() => {
    let show: ReturnType<typeof setTimeout> | null = null
    let save: ReturnType<typeof setTimeout> | null = null
    const store = () => {
      save = null
      void saveDraft(latest.current, doc).catch(() => undefined)
    }
    const on = () => {
      if (show) clearTimeout(show)
      show = setTimeout(() => setJson(pageDocToJson(doc)), 250)
      if (save) clearTimeout(save)
      save = setTimeout(store, 1500)
    }
    doc.on('update', on)
    return () => {
      doc.off('update', on)
      if (show) clearTimeout(show)
      if (save) {
        clearTimeout(save)
        store()
      }
    }
  }, [doc])
  useEffect(() => {
    const timer = setTimeout(() => void saveDraft(draft, doc).catch(() => undefined), 800)
    return () => clearTimeout(timer)
  }, [draft, doc])

  const media = useMemo<PageMedia>(() => ({ mapId: draft.mapId, pageId: draft.pageId, doc, local: true }), [draft.mapId, draft.pageId, doc])
  useEffect(() => {
    setCurrentPageMedia(media)
    return () => setCurrentPageMedia(null)
  }, [media])

  const edited = useMemo(() => editedBlocks(json, draft.aiDoc, draft.sources), [json, draft.aiDoc, draft.sources])
  const deleted = useMemo(
    () => removedSegments(json, draft.source.segments, draft.sources, new Set([...draft.omitted.map((o) => o.s), ...draft.inFigures]), draft.title),
    [json, draft.title, draft.source.segments, draft.sources, draft.omitted, draft.inFigures],
  )
  const uid = useEditorState({ editor, selector: ({ editor: ed }) => (ed ? currentUid(ed, draft.sources) : null) })
  const kind = useEditorState({ editor, selector: ({ editor: ed }) => (ed ? blockKind(ed) : null) })
  const selected = useMemo(() => (uid && draft.sources[uid] ? new Set(draft.sources[uid]) : NONE), [uid, draft.sources])

  const jump = useCallback(
    (target: string) => {
      if (!editor) return
      setView('page')
      const at = blocksByUid(editor.state.doc).get(target)
      if (!at) return
      const chain = editor.chain()
      if (at.node.isAtom) chain.setNodeSelection(at.pos)
      else chain.setTextSelection(at.pos + 1)
      chain.focus(undefined, { scrollIntoView: false }).run()
      requestAnimationFrame(() => {
        const dom = editor.view.nodeDOM(at.pos)
        if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
    },
    [editor],
  )
  const pick = (n: number) => {
    const best = Object.entries(draft.sources)
      .filter(([, list]) => list.includes(n))
      .sort((a, b) => a[1].length - b[1].length)
      .find(([id]) => json && editor && blocksByUid(editor.state.doc).has(id))
    if (best) jump(best[0])
    else toast(t(draft.omitted.some((o) => o.s === n) ? 'pages.build.wasRemoved' : draft.inFigures.includes(n) ? 'pages.build.insideFigure' : 'pages.build.notOnPage'), 'info')
  }

  const restore = (seg: Segment) => {
    if (!editor) return
    const id = restoreSegment(editor, seg, draft.sources)
    if (!id) return
    onDraft((d) => ({ ...d, omitted: d.omitted.filter((o) => o.s !== seg.n), sources: { ...d.sources, [id]: [seg.n] } }))
    jump(id)
  }
  const resolve = (w: BuildWarning) => onDraft((d) => ({ ...d, warnings: d.warnings.filter((x) => x !== w) }))

  const recrop = async (figure: DraftFigure, box: DraftFigure['box']) => {
    setCropping(null)
    const image = draft.source.pages.find((p) => p.page === figure.page)?.image
    const crop = image ? await cropFigure(image, box).catch(() => null) : null
    if (!crop) return toast(t('pages.build.figure.cropFailed'), 'danger')
    patchPicture(doc, figure.uid, { mediaId: crop.mediaId, nw: crop.nw, nh: crop.nh, crop: null, rot: 0 })
    recropExtras(doc, figure.uid, figure.box, box)
    onDraft((d) => ({ ...d, figures: d.figures.map((f) => (f.uid === figure.uid ? { ...f, box } : f)) }))
  }

  const rebuild = async () => {
    if (!editor || !uid) return
    const section = sectionAt(editor.state.doc, uid)
    if (!section) return
    if (section.uids.some((u) => edited.has(u)) && !window.confirm(t('pages.build.rebuildConfirm'))) return
    await onRebuild(editor, uid)
  }

  const nb = normalizeNotebookSettings({ ...draft.look, canvas: 'continuous' } as PageSettings)
  // Every id comes from this app, but it is put into a style sheet, so it is checked again.
  const marks = [...edited].filter((u) => /^[\w-]+$/.test(u))
  const problems = draft.warnings.length + deleted.length
  const tabs = [
    { id: 'source', label: t('pages.build.sourceTab') },
    { id: 'page', label: t('pages.build.pageTab') },
    { id: 'side', label: t('pages.build.detailsTab') },
  ] as const

  return (
    <PageMediaContext.Provider value={media}>
      {marks.length ? (
        <style>{`${marks.map((u) => `.mynota-build-page [data-id="${u}"],.mynota-build-page [uid="${u}"]`).join(',')}{box-shadow:-3px 0 0 var(--brand)}`}</style>
      ) : null}
      <div role="tablist" aria-label={t('pages.build.previewStep')} className="flex shrink-0 gap-1 border-b-2 border-line p-1 lg:hidden">
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={view === x.id}
            onClick={() => setView(x.id)}
            className={cn('min-h-11 flex-1 cursor-pointer rounded-md text-sm font-bold', view === x.id && 'bg-selected text-selected-ink')}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)_18rem]">
        <aside aria-label={t('pages.build.sourceTab')} className={cn('min-h-0 overflow-y-auto border-e-2 border-line bg-paper-sunken', view !== 'source' && 'max-lg:hidden')}>
          <SourcePane source={draft.source} selected={selected} onPick={pick} />
        </aside>

        <div className={cn('flex min-h-0 min-w-0 flex-col', view !== 'page' && 'max-lg:hidden')}>
          <div role="toolbar" aria-label={t('pages.build.blockTools')} className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-line-soft bg-surface px-2 py-1">
            <Tool icon={Undo2} label={t('pages.build.undo')} onClick={() => actions.current?.undo()} />
            <Tool icon={Redo2} label={t('pages.build.redo')} onClick={() => actions.current?.redo()} />
            <select
              aria-label={t('pages.build.blockType')}
              value={kind ?? ''}
              disabled={!editor || !kind}
              onChange={(e) => editor && setBlockKind(editor, e.target.value as BlockKind)}
              className="mx-1 h-9 cursor-pointer rounded-md border border-line-soft bg-paper px-1 text-xs font-bold pointer-coarse:h-11"
            >
              {kind ? null : <option value="" />}
              {BLOCK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`pages.build.kind.${k}`)}
                </option>
              ))}
            </select>
            <Tool icon={IndentDecrease} label={t('pages.build.outdent')} onClick={() => editor && outdentBlock(editor)} />
            <Tool icon={IndentIncrease} label={t('pages.build.indent')} onClick={() => editor && indentBlock(editor)} />
            <Tool icon={ArrowUp} label={t('pages.build.up')} onClick={() => editor && moveBlockUp(editor)} />
            <Tool icon={ArrowDown} label={t('pages.build.down')} onClick={() => editor && moveBlockDown(editor)} />
            <Tool icon={Merge} label={t('pages.build.merge')} onClick={() => editor?.chain().focus().setTextSelection(editor.state.selection.$from.end()).joinTextblockForward().run()} />
            <Tool icon={Split} label={t('pages.build.split')} onClick={() => editor?.chain().focus().first(({ commands }) => [() => commands.splitListItem('listItem'), () => commands.splitListItem('taskItem'), () => commands.splitBlock()]).run()} />
            <Tool icon={CopyPlus} label={t('pages.build.duplicate')} onClick={() => editor && duplicateCurrentBlock(editor)} />
            <Tool
              icon={Trash2}
              danger
              label={t('pages.build.deleteBlock')}
              onClick={() => {
                const at = editor && uid ? blocksByUid(editor.state.doc).get(uid) : null
                if (editor && at) editor.chain().focus().deleteRange({ from: at.pos, to: at.pos + at.node.nodeSize }).run()
              }}
            />
            <span className="mx-1 h-5 w-px bg-line-soft" aria-hidden />
            <Tool icon={Sparkles} label={t('pages.askAi.title')} disabled={!uid} onClick={() => uid && requestAskAi({ kind: 'block', uid })} />
            <Tool icon={RefreshCw} label={t('pages.build.rebuild')} disabled={!uid || rebuilding} onClick={() => void rebuild()} />
            {uid && edited.has(uid) ? (
              <>
                <Badge tone="brand">{t('pages.build.editedByYou')}</Badge>
                <Tool icon={RotateCcw} text label={t('pages.build.reset')} onClick={() => editor && resetBlock(editor, uid, draft.aiDoc)} />
              </>
            ) : null}
          </div>
          <div ref={pageRef} className="mynota-build-page min-h-0 flex-1 overflow-y-auto bg-paper p-2 sm:p-4">
            {rebuilding ? <Alert tone="info">{t('pages.build.rebuilding')}</Alert> : null}
            <div className="mynota-nb-container relative" data-page-mode="continuous" data-nb-width="full" data-nb-density={nb.density}>
              <article
                className="mynota-page-sheet"
                data-nb-palette={nb.palette}
                data-nb-font={nb.fontPair}
                data-nb-bullet={nb.bulletStyle}
                data-nb-title-style={nb.titleStyle}
                data-nb-density={nb.density}
                data-math-size={nb.mathSize ?? mathSize}
              >
                <div className="mynota-sheet-paper" data-nb-paper={nb.paper}>
                  <div className="mynota-sheet-inner flex min-h-[inherit] flex-col">
                    <div className="mynota-title-wrap" data-nb-title-style={nb.titleStyle}>
                      <input
                        dir="auto"
                        value={draft.title}
                        maxLength={200}
                        aria-label={t('pages.titleLabel')}
                        onChange={(e) => onDraft((d) => ({ ...d, title: e.target.value }))}
                        className="mynota-title-input"
                      />
                    </div>
                    <PageEditor
                      key={draft.id}
                      pageId={draft.pageId}
                      lang={draft.language ?? undefined}
                      canEdit={!rebuilding}
                      fragment={doc.getXmlFragment(PAGE_CONTENT_FRAGMENT)}
                      yDoc={doc}
                      onEditorReady={setEditor}
                      onScrollParent={() => pageRef.current ?? window}
                      onRegisterActions={(a) => {
                        actions.current = a
                      }}
                    />
                  </div>
                </div>
              </article>
            </div>
          </div>
        </div>

        <aside aria-label={t('pages.build.detailsTab')} className={cn('min-h-0 border-s-2 border-line bg-surface', view !== 'side' && 'max-lg:hidden')}>
          <SidePanel
            tab={side}
            onTab={setSide}
            draft={draft}
            doc={doc}
            json={json}
            editor={editor}
            deleted={deleted}
            onJump={jump}
            onRestore={restore}
            onResolve={resolve}
            onCrop={setCropping}
          />
        </aside>
      </div>
      <p role="status" className={cn('shrink-0 border-t border-line-soft px-4 py-1.5 text-sm font-semibold', problems ? 'bg-warning-soft' : 'bg-success-soft')}>
        {deleted.length || draft.warnings.some((w) => w.code === 'missingWords')
          ? t('pages.build.sourceMissing', { count: Math.max(1, deleted.length) })
          : problems
            ? t('pages.build.sourceCompleteCheck', { count: problems })
            : t('pages.build.sourceComplete')}
      </p>
      {cropping ? (
        <CropDialog
          page={draft.source.pages.find((p) => p.page === cropping.page) ?? { page: 1, image: null, width: 1, height: 1 }}
          box={cropping.box}
          onClose={() => setCropping(null)}
          onDone={(box) => void recrop(cropping, box)}
        />
      ) : null}
      <CardPreviewHost pageId={draft.pageId} title={draft.title} />
      <AskAiHost editor={editor} doc={doc} title={draft.title} language={draft.language} source={draft} />
    </PageMediaContext.Provider>
  )
}
