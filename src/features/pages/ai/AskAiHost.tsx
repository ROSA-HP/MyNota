import { useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ParseKeys } from 'i18next'
import type * as Y from 'yjs'
import { AiError, isAbortError } from '@/ai/errors'
import { Alert, Button, Dialog, toast } from '@/components/ui'
import { useAiKey } from '@/features/settings/aiKeyStore'
import type { PageJsonContent } from '@/lib/database.types'
import { cropFigure, type BuildDraft } from '../build/draft'
import { blocksByUid } from '../build/draftBlocks'
import { StaticPageContent } from '../editor/StaticPageContent'
import { PAGE_LOCAL } from '../live/pageDoc'
import { addCover, addLabel, readExtras } from '../media/imgxDoc'
import { loadMedia, localMedia } from '../media/mediaClient'
import { PageMediaContext, usePageMedia } from '../media/pictureContext'
import { extractBodyText } from '../snapshot'
import { ASK_AI_EVENT, type AskAiTarget } from './askAiBridge'
import { applyOperations, emptyState, type ElementState, type Rejected } from './elementOps'
import { askElement, pictureForPrompt, type SentPicture } from './runElementAi'

const KINDS = ['table', 'chart', 'image'] as const
type Kind = (typeof KINDS)[number]

interface Session {
  uid: string
  kind: Kind
  start: ElementState
  request: string
}
interface Proposal {
  state: ElementState
  applied: number
  rejected: Rejected[]
  note: string
  question: string | null
  withoutPicture: boolean
}

interface Props {
  editor: Editor | null
  doc: Y.Doc | null
  title: string
  language: string | null
  /** While a page is being built: the original it came from. */
  source?: BuildDraft
}

/** The table, chart or picture with this id, or the one around it. */
function findElement(editor: Editor, uid: string): { pos: number; kind: Kind; json: PageJsonContent; uid: string } | null {
  const at = blocksByUid(editor.state.doc).get(uid)
  if (!at) return null
  const own = KINDS.find((k) => k === at.node.type.name)
  if (own) return { pos: at.pos, kind: own, json: at.node.toJSON() as PageJsonContent, uid }
  const $pos = editor.state.doc.resolve(at.pos)
  for (let d = $pos.depth; d > 0; d -= 1) {
    const n = $pos.node(d)
    if (n.type.name === 'table' && typeof n.attrs.uid === 'string') return { pos: $pos.before(d), kind: 'table', json: n.toJSON() as PageJsonContent, uid: n.attrs.uid }
  }
  return null
}

/** Listens for "Ask AI" and shows the request, then the proposal with Apply and Discard. */
export function AskAiHost({ editor, doc, title, language, source }: Props) {
  const { t } = useTranslation()
  const key = useAiKey((s) => s.key)
  const media = usePageMedia()
  const [session, setSession] = useState<Session | null>(null)
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    const on = (e: Event) => {
      if (!editor?.isEditable) return
      const target = (e as CustomEvent<AskAiTarget>).detail
      const found = findElement(editor, target.uid)
      if (!found) {
        toast(t('pages.askAi.onlyElements'), 'info')
        return
      }
      setProposal(null)
      setError(null)
      setSession({ uid: found.uid, kind: found.kind, request: target.request ?? '', start: emptyState(found.json, doc ? readExtras(doc, found.uid) : undefined) })
    }
    window.addEventListener(ASK_AI_EVENT, on)
    return () => window.removeEventListener(ASK_AI_EVENT, on)
  }, [editor, doc, t])

  const close = () => {
    abort.current?.abort()
    abort.current = null
    setBusy(false)
    setSession(null)
    setProposal(null)
  }

  /** The stored picture, or the part of the source page that the element was read from. */
  const picture = async (s: Session): Promise<SentPicture | null> => {
    let blob: Blob | null = null
    if (s.kind === 'image') {
      const id = s.start.node.attrs?.mediaId
      if (typeof id !== 'string') return null
      const found = (await localMedia(id)) ?? (await loadMedia(id))
      blob = typeof found === 'string' ? null : found
    } else if (source) {
      const segments = source.source.segments.filter((x) => source.sources[s.uid]?.includes(x.n) && x.box)
      const page = segments[0]?.page
      const image = source.source.pages.find((p) => p.page === page)?.image
      const boxes = segments.flatMap((x) => (x.page === page && x.box ? [x.box] : []))
      if (image && boxes.length) {
        const crop = await cropFigure(image, {
          x0: Math.min(...boxes.map((b) => b.x0)),
          y0: Math.min(...boxes.map((b) => b.y0)),
          x1: Math.max(...boxes.map((b) => b.x1)),
          y1: Math.max(...boxes.map((b) => b.y1)),
        })
        blob = crop ? await localMedia(crop.mediaId) : null
      }
    }
    return blob ? pictureForPrompt(blob, title || 'Picture') : null
  }

  const ask = async () => {
    if (!session || !key || !editor || !session.request.trim()) return
    const ctrl = new AbortController()
    abort.current = ctrl
    setBusy(true)
    setError(null)
    setProposal(null)
    try {
      const text = source ? source.source.segments.map((s) => s.text).join('\n') : extractBodyText(editor.getJSON() as PageJsonContent)
      // The part the element came from is what the model reads; the whole page is what it may quote.
      const near = source ? source.source.segments.filter((s) => source.sources[session.uid]?.includes(s.n)).map((s) => s.text).join('\n') : ''
      const answer = await askElement({ key, state: session.start, picture: await picture(session), source: near || text, request: `${session.request}${language ? `\n(${language})` : ''}`, signal: ctrl.signal })
      if (ctrl.signal.aborted) return
      const done = applyOperations(session.start, answer.operations, { sourceText: `${text}\n${title}\n${session.request}`, explanationTitle: t('pages.askAi.explanation'), fraction: answer.fraction })
      setProposal({ ...done, note: answer.note, question: answer.question, withoutPicture: answer.withoutPicture })
    } catch (e) {
      if (ctrl.signal.aborted || isAbortError(e)) return
      setError(t(`ai.errors.${e instanceof AiError ? e.kind : 'unknown'}` as ParseKeys))
    } finally {
      if (abort.current === ctrl) setBusy(false)
    }
  }

  const apply = () => {
    if (!session || !proposal || !editor) return
    const now = findElement(editor, session.uid)
    if (!now) {
      setError(t('pages.askAi.gone'))
      return
    }
    // Somebody typed in it while the answer was being read: their words win.
    if (JSON.stringify(now.json) !== JSON.stringify(session.start.node)) {
      setError(t('pages.askAi.changed'))
      return
    }
    const { node, extras, after } = proposal.state
    const { schema, state } = editor
    const size = state.doc.nodeAt(now.pos)?.nodeSize ?? 0
    try {
      const made = [node, ...after].map((n) => schema.nodeFromJSON(n))
      made.forEach((n) => n.check())
      editor.view.dispatch(state.tr.replaceWith(now.pos, now.pos + size, made).scrollIntoView())
    } catch {
      setError(t('pages.askAi.cannotApply'))
      return
    }
    if (doc && session.kind === 'image') {
      doc.transact(() => {
        for (const l of extras.labels) addLabel(doc, session.uid, l)
        for (const c of extras.covers) addCover(doc, session.uid, c)
      }, PAGE_LOCAL)
    }
    toast(t('pages.askAi.applied'), 'success')
    close()
  }

  if (!session) return null
  const preview: PageJsonContent | null = proposal?.applied ? { type: 'doc', content: [proposal.state.node, ...proposal.state.after] } : null
  const estimated = proposal?.state.after.some((n) => n.type === 'chart' && (n.attrs?.data as { origin?: string } | undefined)?.origin === 'estimated')
  const presets = {
    table: ['chart', 'sort', 'header', 'explainTable'],
    chart: ['line', 'colors', 'explain'],
    image: ['explain', 'estimate', 'labels'],
  } as const

  return (
    <Dialog
      open
      onClose={close}
      title={
        <span className="flex items-center gap-2">
          <Sparkles size={19} aria-hidden /> {t('pages.askAi.title')}
        </span>
      }
      className="w-[min(96vw,52rem)]"
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {proposal ? t('pages.askAi.discard') : t('common.cancel')}
          </Button>
          {proposal?.applied ? <Button onClick={apply}>{t('pages.askAi.apply')}</Button> : null}
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void ask()
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {t(`pages.askAi.about.${session.kind}`)}
          <textarea
            dir="auto"
            rows={2}
            autoFocus
            value={session.request}
            maxLength={2000}
            placeholder={t('pages.askAi.placeholder')}
            onChange={(e) => setSession({ ...session, request: e.target.value })}
            className="w-full rounded-neo border-2 border-line bg-input-bg p-2.5 text-[15px] font-normal"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {presets[session.kind].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setSession({ ...session, request: t(`pages.askAi.preset.${p}`) })}
              className="min-h-8 cursor-pointer rounded-full border border-line-soft bg-surface px-3 text-xs font-semibold hover:border-line pointer-coarse:min-h-11"
            >
              {t(`pages.askAi.preset.${p}`)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={busy} disabled={!key || !session.request.trim()}>
            {proposal ? t('pages.askAi.again') : t('pages.askAi.ask')}
          </Button>
          <span className="text-xs text-ink-muted">{key ? t('pages.askAi.notice', { provider: t(`settings.providers.${key.provider}.name`) }) : t('ai.errors.no_key')}</span>
        </div>
      </form>

      {error ? <Alert tone="danger" className="mt-3">{error}</Alert> : null}
      {proposal ? (
        <div className="mt-4 flex flex-col gap-3" aria-live="polite">
          {proposal.question ? <Alert tone="info">{proposal.question}</Alert> : null}
          {proposal.withoutPicture ? <Alert tone="info">{t('pages.askAi.withoutPicture')}</Alert> : null}
          {!proposal.applied && !proposal.question ? <Alert tone="info">{t('pages.askAi.nothing')}</Alert> : null}
          {proposal.applied && proposal.note ? <p dir="auto" className="text-sm font-semibold">{proposal.note}</p> : null}
          {estimated ? <Alert tone="warning">{t('pages.askAi.estimated')}</Alert> : null}
          {preview ? (
            <PageMediaContext.Provider value={{ mapId: media?.mapId ?? '', pageId: media?.pageId ?? '', doc: null, imgx: { [session.uid]: proposal.state.extras }, local: media?.local }}>
              <div className="max-h-[45vh] overflow-auto rounded-neo border-2 border-line bg-surface p-3">
                <StaticPageContent json={preview} />
              </div>
            </PageMediaContext.Provider>
          ) : null}
          {proposal.rejected.length ? (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold">{t('pages.askAi.rejected', { count: proposal.rejected.length })}</summary>
              <ul className="mt-1 list-disc ps-5">
                {proposal.rejected.map((r, i) => (
                  <li key={i}>
                    {t(`pages.askAi.reason.${r.reason}`)}
                    {r.detail ? <span dir="auto"> “{r.detail}”</span> : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  )
}
