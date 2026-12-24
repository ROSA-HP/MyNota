import { useCallback, useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ParseKeys } from 'i18next'
import type * as Y from 'yjs'
import { AiError, isAbortError } from '@/ai/errors'
import { ExtractError } from '@/ai/pipeline/extract'
import { AiQueue } from '@/ai/queue'
import { Alert, Button, IconButton, Spinner, toast } from '@/components/ui'
import { useAiKey } from '@/features/settings/aiKeyStore'
import { useAppSettings } from '@/lib/appSettings'
import type { PageJsonContent } from '@/lib/database.types'
import { NOTEBOOK_LOOKS } from '../notebook/looks'
import { resolveMapDefaultLook } from '../notebook/looks'
import { getPageSchema } from '../editor/extensions'
import { pageDocToJson } from '../live/pageDoc'
import { prepareExtras } from '../media/imgxDoc'
import { UploadError } from '../media/mediaClient'
import { problemText } from '../media/problemText'
import { usePagesStore } from '../pagesStore'
import { assemblePage } from './assemble'
import { BuildPreview } from './BuildPreview'
import { BuildSetup, segmentsOfSetup, type SetupState } from './BuildSetup'
import type { BuildRequest } from './buildStore'
import '../notebook/notebook.css'
import { CreatePageError, finishDraft } from './createPage'
import { cropFigures, deleteDraft, draftFigures, makeDraft, openDraft, saveDraft, type BuildDraft } from './draft'
import { jsonByUid, sectionAt } from './draftBlocks'
import { addPrintedLabels, addTestCovers } from './figureTools'
import { organise } from './organise'
import { buildAdapter, buildPlan, keepMeasured, withoutFigures, type BuildStage } from './pipeline'
import { MAX_BUILD_PAGES, parsePageRange, readPdfPages, readPhoto, type ReadPage } from './readSource'
import { DEFAULT_BUILD_SETTINGS } from './types'
import { verifyPlan } from './verify'

type Stage = 'read' | BuildStage | 'figures'
const STAGES: Stage[] = ['read', 'ocr', 'transcribe', 'pictures', 'organise', 'check', 'figures']
const queue = new AiQueue({ concurrency: 1, maxRetries: 2 })

/** Questions on a page are numbered on: "Ex4" follows "Ex3". */
export function countQuestions(node: PageJsonContent | null | undefined): number {
  if (!node) return 0
  return (typeof node.attrs?.srcLabel === 'string' ? 1 : 0) + (node.content ?? []).reduce((n, c) => n + countQuestions(c), 0)
}

/** "Continues in 24 s": a pause that the free limits ask for must not look like a hang. */
function Waiting({ until }: { until: number }) {
  const { t } = useTranslation()
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((until - Date.now()) / 1000)))
  useEffect(() => {
    const timer = setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 500)
    return () => clearInterval(timer)
  }, [until])
  return left > 0 ? <p className="max-w-sm text-center text-sm text-ink-muted">{t('pages.build.waiting', { s: left })}</p> : null
}

export function BuildPage({
  request,
  userId,
  mapId,
  openPage,
  live,
  onClose,
}: {
  request: BuildRequest
  userId: string
  mapId: string
  openPage: { id: string; title: string } | null
  live: Y.Doc | null
  onClose: (createdPageId?: string) => void
}) {
  const { t } = useTranslation()
  const keys = useAiKey((s) => s.keys)
  const defaultKey = useAiKey((s) => s.key)
  const loadKeys = useAiKey((s) => s.load)
  const imagesEnabled = useAppSettings((s) => s.imagesEnabled)
  const [setup, setSetup] = useState<SetupState>(() => ({
    tab: 'text',
    text: '',
    html: null,
    pdf: null,
    photos: [],
    title: '',
    target: request.target,
    language: 'auto',
    look: '',
    settings: DEFAULT_BUILD_SETTINGS,
    provider: null,
  }))
  const [work, setWork] = useState<{ draft: BuildDraft; doc: Y.Doc } | null>(null)
  const [step, setStep] = useState<'setup' | 'running' | 'preview'>('setup')
  const [progress, setProgress] = useState<{ stage: Stage; done: number; total: number; waitUntil?: number }>({ stage: 'read', done: 0, total: 1 })
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState<string | null>(null)
  const [rebuilding, setRebuilding] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const change = useCallback((patch: Partial<SetupState>) => setSetup((s) => ({ ...s, ...patch })), [])
  const key = (setup.provider && keys[setup.provider]) || defaultKey

  useEffect(() => void loadKeys(userId), [loadKeys, userId])
  useEffect(() => () => abort.current?.abort(), [])

  const resume = useCallback(
    async (id: string) => {
      const found = await openDraft(id).catch(() => null)
      if (!found) {
        toast(t('pages.build.draftGone'), 'danger')
        return
      }
      // The page it was meant for is not the one that is open: it becomes a page of its own.
      const { target } = found.draft
      const lost = target.kind === 'append' && target.pageId !== openPage?.id
      setWork(lost ? { ...found, draft: { ...found.draft, target: { kind: 'new', parentId: null } } } : found)
      setStep('preview')
    },
    [t, openPage?.id],
  )

  const message = (e: unknown): string => {
    if (e instanceof AiError) return t(`ai.errors.${e.kind}` as ParseKeys)
    if (e instanceof ExtractError) return t(`pages.build.problem.${e.kind}`)
    return t('common.errorGeneric')
  }

  const start = async () => {
    if (!key && setup.settings.mode === 'organise') return
    const ctrl = new AbortController()
    abort.current = ctrl
    setError(null)
    setStep('running')
    const show = (stage: Stage, done: number, total: number, waitUntil?: number) => setProgress({ stage, done, total, waitUntil })
    try {
      const settings = { ...setup.settings, figures: (setup.settings.figures || setup.settings.mode === 'pictures') && imagesEnabled }
      const numbers = setup.pdf ? (parsePageRange(setup.pdf.range, setup.pdf.doc.numPages) ?? []).slice(0, MAX_BUILD_PAGES) : []
      const total = numbers.length + setup.photos.length
      show('read', 0, Math.max(1, total))
      const pages: ReadPage[] = setup.pdf ? await readPdfPages(setup.pdf.doc, numbers, { images: true, signal: ctrl.signal, onPage: (n) => show('read', n, total) }) : []
      for (const p of setup.photos) {
        ctrl.signal.throwIfAborted()
        const page = await readPhoto(p.file, p.turns, pages.length + 1)
        pages.push(page)
        show('read', pages.length, total)
      }
      const language = setup.language === 'auto' ? null : setup.language
      const result = await buildPlan({ adapter: key && settings.mode === 'organise' ? buildAdapter(key) : null, text: segmentsOfSetup(setup), pages, settings, language, signal: ctrl.signal, onProgress: (p) => show(p.stage, p.done, p.total, p.waitUntil) })
      ctrl.signal.throwIfAborted()
      show('figures', 0, 1)
      const store = usePagesStore.getState().pages
      const append = setup.target.kind === 'append' ? store[setup.target.pageId] : null
      const look = append?.settings ?? NOTEBOOK_LOOKS.find((l) => l.id === setup.look)?.settings ?? resolveMapDefaultLook(store) ?? {}
      const made = await makeDraft(result, {
        userId,
        mapId,
        title: setup.title,
        target: setup.target,
        look,
        language,
        settings,
        strings: { answer: t('pages.build.word.answer'), takeaways: t('pages.build.word.takeaways'), untitled: setup.pdf?.name.replace(/\.pdf$/i, '') || t('pages.untitled') },
        firstQuestion: 1 + countQuestions(append && live ? pageDocToJson(live) : null),
      })
      // The student chose beforehand what goes on the pictures; each one can be changed afterwards.
      if (settings.marks !== 'none') for (const f of made.draft.figures) (settings.marks === 'covers' ? addTestCovers : addPrintedLabels)(made.doc, f)
      // The model's guess is only a suggestion; numbers and formulas were compared already.
      if (work) void deleteDraft(work.draft.id)
      setWork({ ...made, draft: await saveDraft(made.draft, made.doc).catch(() => made.draft) })
      setStep('preview')
    } catch (e) {
      if (!ctrl.signal.aborted && !isAbortError(e)) setError(message(e))
      setStep('setup')
    } finally {
      abort.current = null
    }
  }

  const rebuild = async (editor: Editor, uid: string) => {
    const section = sectionAt(editor.state.doc, uid)
    if (!section || !work || !key) return
    const { draft, doc } = work
    const wanted = new Set(section.uids.flatMap((u) => draft.sources[u] ?? []))
    // Lines of this part that were deleted or left out come along again.
    const [lo, hi] = [Math.min(...wanted), Math.max(...wanted)]
    const segments = draft.source.segments.filter((s) => wanted.has(s.n) || (s.n > lo && s.n < hi && !Object.entries(draft.sources).some(([u, list]) => !section.uids.includes(u) && list.includes(s.n))))
    if (!segments.length) {
      toast(t('pages.build.nothingToRebuild'), 'info')
      return
    }
    const ctrl = new AbortController()
    abort.current = ctrl
    setRebuilding(true)
    try {
      const sizes = new Map(draft.source.pages.map((p) => [p.page, { width: p.width, height: p.height }]))
      // Only the pictures of this part, not all those of its pages.
      const placed = new Set(draft.figures.filter((f) => section.uids.includes(f.uid)).map((f) => f.id))
      const known = draft.settings.figures ? draft.source.figures.filter((f) => placed.has(f.id)) : []
      const printed = new Set(known.flatMap((f) => f.labels.map((l) => l.s)))
      const out = await organise({
        adapter: buildAdapter(key),
        segments: segments.filter((s) => !printed.has(s.n)),
        settings: draft.settings,
        language: draft.language,
        images: null,
        sizes,
        figures: known.map((f) => ({ page: f.page, line: `${f.id}: ${f.kind}, page ${f.page}` })),
        fresh: true,
        signal: ctrl.signal,
        run: (job) => queue.run('page-rebuild', job, ctrl.signal),
      })
      if (out.unsent.length) throw new AiError('rate_limited', 'The quota is used up.')
      const figures = known.length > 0
      // The page's title stays; here it would only be a heading.
      const measured = keepMeasured(out.plan, new Set(known.map((f) => f.id)), false)
      const plan = verifyPlan(figures ? measured : withoutFigures(measured), segments, known)
      const crops = figures ? await cropFigures(draft.source, plan.figures) : new Map()
      const before = editor.state.doc.cut(0, section.from)
      const part = assemblePage({
        plan,
        segments,
        settings: draft.settings,
        strings: { answer: t('pages.build.word.answer'), takeaways: t('pages.build.word.takeaways'), untitled: t('pages.untitled') },
        crops,
        firstQuestion: 1 + countQuestions(before.toJSON() as PageJsonContent),
      })
      ctrl.signal.throwIfAborted()
      const blocks = part.doc.content ?? []
      if (plan.title) blocks.unshift({ type: 'heading', attrs: { uid: crypto.randomUUID(), level: 1 }, content: [{ type: 'text', text: part.title }] })
      const nodes = blocks.map((b) => getPageSchema().nodeFromJSON(b).toJSON() as PageJsonContent)
      const now = sectionAt(editor.state.doc, section.uids[0] ?? uid)
      if (!now) return
      for (const f of part.figures) prepareExtras(doc, f.uid)
      editor.setEditable(true, false)
      editor.view.dispatch(editor.state.tr.replaceWith(now.from, now.to, nodes.map((n) => editor.schema.nodeFromJSON(n))))
      const gone = new Set(section.uids)
      const fresh = jsonByUid(pageDocToJson(doc))
      setWork((w) =>
        w && {
          ...w,
          draft: {
            ...w.draft,
            sources: { ...Object.fromEntries(Object.entries(w.draft.sources).filter(([u]) => !gone.has(u))), ...part.sources },
            warnings: [...w.draft.warnings.filter((x) => !(x.uid && gone.has(x.uid)) && !(x.s && wanted.has(x.s))), ...part.warnings],
            omitted: [...w.draft.omitted.filter((o) => !wanted.has(o.s)), ...plan.omitted],
            inFigures: [...new Set([...w.draft.inFigures.filter((s) => !wanted.has(s)), ...plan.inFigures])],
            figures: [...w.draft.figures.filter((f) => !gone.has(f.uid)), ...draftFigures(part.figures, w.draft.source)],
            aiDoc: { ...w.draft.aiDoc, content: [...(w.draft.aiDoc.content ?? []), ...blocks.map((b) => fresh.get(String(b.attrs?.uid)) ?? b)] },
          },
        },
      )
      toast(t('pages.build.rebuilt'), 'success')
    } catch (e) {
      if (!isAbortError(e)) toast(message(e), 'danger')
    } finally {
      abort.current = null
      setRebuilding(false)
    }
  }

  const create = async () => {
    if (!work) return
    setCreating(t('pages.build.creating'))
    setError(null)
    try {
      const draft = await saveDraft(work.draft, work.doc).catch(() => work.draft)
      const id = await finishDraft({ draft, doc: work.doc, live, onUpload: (done, total) => total && setCreating(t('pages.build.uploading', { done, total })) })
      await deleteDraft(draft.id).catch(() => undefined)
      toast(t(draft.target.kind === 'append' ? 'pages.build.added' : 'pages.build.created'), 'success')
      onClose(id)
    } catch (e) {
      const why = e instanceof UploadError ? problemText(e.info) : e instanceof CreatePageError ? t(`pages.build.createProblem.${e.reason}`) : t('common.errorGeneric')
      setError(`${why} ${t('pages.build.draftKept')}`)
    } finally {
      setCreating(null)
    }
  }
  const saveAndLeave = async () => {
    if (!work) return
    try {
      await saveDraft(work.draft, work.doc)
      toast(t('pages.build.draftSaved'), 'success')
      onClose()
    } catch {
      setError(t('pages.build.draftNotSaved'))
    }
  }
  const discard = async () => {
    if (!work || !window.confirm(t('pages.build.discardConfirm'))) return
    await deleteDraft(work.draft.id).catch(() => undefined)
    setWork(null)
    onClose()
  }

  // A saved draft opened from outside.
  const opened = useRef(false)
  useEffect(() => {
    if (!request.draftId || opened.current) return
    opened.current = true
    void resume(request.draftId)
  }, [request.draftId, resume])

  const at = STAGES.indexOf(progress.stage)
  const hasFiles = setup.photos.length > 0 || setup.pdf !== null
  const { mode, reader } = setup.settings
  // Steps that this build will not take are not listed; a scan may still turn up in a PDF.
  const listed = STAGES.filter((s) => {
    if (s === 'read' || s === 'ocr') return hasFiles
    if (s === 'pictures' || s === 'figures') return hasFiles && (setup.settings.figures || mode === 'pictures')
    if (s === 'transcribe') return progress.stage === 'transcribe' || (hasFiles && mode === 'organise' && reader === 'ai')
    return s !== 'organise' || mode === 'organise'
  })
  const onDraft = useCallback((patch: (d: BuildDraft) => BuildDraft) => setWork((w) => w && { ...w, draft: patch(w.draft) }), [])

  return (
    <main id="main" aria-label={t('pages.build.heading')} className="flex h-dvh flex-col bg-paper text-ink">
      <header className="flex h-[60px] shrink-0 items-center gap-3 border-b-2 border-line bg-surface px-3 sm:px-5">
        <h1 className="min-w-0 truncate text-lg font-bold">{t(setup.target.kind === 'append' ? 'pages.build.headingAppend' : 'pages.build.heading')}</h1>
        <span className="hidden text-sm text-ink-muted sm:inline">{t(step === 'preview' ? 'pages.build.previewStep' : 'pages.build.setupStep')}</span>
        <IconButton
          label={t('common.close')}
          className="ms-auto"
          disabled={creating !== null}
          onClick={() => {
            if (step === 'preview') void saveAndLeave()
            else onClose()
          }}
        >
          <X size={19} />
        </IconButton>
      </header>

      {step === 'setup' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <BuildSetup state={setup} onChange={change} appendPage={openPage} userId={userId} mapId={mapId} onStart={() => void start()} onOpenDraft={(id) => void resume(id)} error={error} />
        </div>
      )}

      {step === 'running' && (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6" aria-live="polite">
          <ol className="flex w-full max-w-sm flex-col gap-2">
            {listed.map((s) => {
              const i = STAGES.indexOf(s)
              return (
                <li key={s} className={`flex min-h-11 items-center gap-3 rounded-neo border-2 px-3 text-sm font-semibold ${i === at ? 'border-line bg-surface' : 'border-line-subtle text-ink-muted'}`}>
                  {i === at ? <Spinner size={18} /> : <span aria-hidden className="w-[18px] text-center">{i < at ? '✓' : '·'}</span>}
                  <span className="flex-1">{t(`pages.build.stage.${s}`)}</span>
                  {i === at && progress.total > 1 ? <span className="tabular-nums">{Math.min(progress.done + 1, progress.total)} / {progress.total}</span> : null}
                </li>
              )
            })}
          </ol>
          {progress.waitUntil ? <Waiting key={progress.waitUntil} until={progress.waitUntil} /> : null}
          <Button
            variant="secondary"
            onClick={() => {
              abort.current?.abort()
              setStep('setup')
            }}
          >
            {t('common.cancel')}
          </Button>
        </div>
      )}

      {step === 'preview' && work ? (
        <>
          <BuildPreview draft={work.draft} doc={work.doc} onDraft={onDraft} onRebuild={rebuild} rebuilding={rebuilding} />
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {/* On a phone the formatting bar of the editor lies along the bottom edge. */}
          <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t-2 border-line bg-surface p-2 max-sm:pointer-coarse:mb-14 sm:px-4">
            <Button size="sm" variant="ghost" disabled={creating !== null || rebuilding} onClick={() => setStep('setup')}>
              {t('pages.build.back')}
            </Button>
            <span className="ms-auto flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" disabled={creating !== null} onClick={() => void discard()}>
                {t('pages.build.discard')}
              </Button>
              <Button size="sm" variant="secondary" disabled={creating !== null} onClick={() => void saveAndLeave()}>
                {t('pages.build.saveDraft')}
              </Button>
              <Button size="sm" loading={creating !== null} disabled={rebuilding} onClick={() => void create()}>
                {creating ?? t(work.draft.target.kind === 'append' ? 'pages.build.addToPage' : 'pages.build.create')}
              </Button>
            </span>
          </footer>
        </>
      ) : null}
    </main>
  )
}
