import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowUpRight, Check, Crop, Eraser, RotateCcw, Sparkles, Tags } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Editor } from '@tiptap/core'
import type * as Y from 'yjs'
import { Badge, Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { PageJsonContent } from '@/lib/database.types'
import { pageCardDrafts } from '../cards/pageCardDrafts'
import { extrasToJson, readExtras } from '../media/imgxDoc'
import { useMediaUrl } from '../media/mediaClient'
import { extractOutline } from '../snapshot'
import { requestAskAi } from '../ai/askAiBridge'
import type { BuildDraft, DraftFigure } from './draft'
import { addPrintedLabels, addProposedLabels, addTestCovers, clearPicture, setCoverCards } from './figureTools'
import { jsonByUid } from './draftBlocks'
import type { BuildWarning, Segment } from './types'

export const SIDE_TABS = ['outline', 'cards', 'figures', 'warnings', 'removed'] as const
export type SideTab = (typeof SIDE_TABS)[number]

interface Props {
  tab: SideTab
  onTab: (tab: SideTab) => void
  draft: BuildDraft
  doc: Y.Doc
  json: PageJsonContent
  editor: Editor | null
  /** Source lines a person deleted from the page. */
  deleted: readonly Segment[]
  onJump: (uid: string, segment?: number) => void
  onRestore: (segment: Segment) => void
  onResolve: (warning: BuildWarning) => void
  onCrop: (figure: DraftFigure) => void
}

const Empty = ({ children }: { children: ReactNode }) => <p className="px-1 py-3 text-sm text-ink-muted">{children}</p>

function Thumb({ mediaId }: { mediaId: string | null }) {
  const media = useMediaUrl(mediaId)
  return (
    <div className="flex h-28 items-center justify-center overflow-hidden rounded-md bg-white">
      {media.status === 'ready' ? <img src={media.url} alt="" className="max-h-full max-w-full object-contain" /> : null}
    </div>
  )
}

function FigureCard({ figure, node, doc, onJump, onCrop }: { figure: DraftFigure; node: PageJsonContent; doc: Y.Doc; onJump: () => void; onCrop: () => void }) {
  const { t } = useTranslation()
  const extras = readExtras(doc, figure.uid)
  const mediaId = typeof node.attrs?.mediaId === 'string' ? node.attrs.mediaId : null
  return (
    <li className="flex flex-col gap-2 rounded-neo border-2 border-line bg-surface p-2">
      <button type="button" onClick={onJump} aria-label={t('pages.build.jump')} className="cursor-pointer">
        <Thumb mediaId={mediaId} />
      </button>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="secondary" icon={<Crop size={15} aria-hidden />} onClick={onCrop}>
          {t('pages.build.figure.crop')}
        </Button>
        {figure.printed.length && !extras.covers.length ? (
          <Button size="sm" variant="secondary" icon={<Tags size={15} aria-hidden />} onClick={() => addTestCovers(doc, figure)}>
            {t('pages.build.figure.testMe', { count: figure.printed.length })}
          </Button>
        ) : null}
        {figure.printed.length && !extras.labels.length ? (
          <Button size="sm" variant="secondary" icon={<Tags size={15} aria-hidden />} onClick={() => addPrintedLabels(doc, figure)}>
            {t('pages.build.figure.addLabels', { count: figure.printed.length })}
          </Button>
        ) : null}
        {extras.labels.length || extras.covers.length ? (
          <Button size="sm" variant="ghost" icon={<Eraser size={15} aria-hidden />} onClick={() => clearPicture(doc, figure.uid)}>
            {t('pages.build.figure.clear')}
          </Button>
        ) : null}
        {!figure.printed.length && figure.proposed.length && !extras.labels.length ? (
          <Button size="sm" variant="secondary" icon={<Tags size={15} aria-hidden />} onClick={() => addProposedLabels(doc, figure)}>
            {t('pages.build.figure.addLabels', { count: figure.proposed.length })}
          </Button>
        ) : null}
        {figure.isChart ? (
          <Button
            size="sm"
            variant="secondary"
            icon={<Sparkles size={15} aria-hidden />}
            onClick={() => requestAskAi({ kind: 'image', uid: figure.uid, request: t('pages.askAi.preset.estimate') })}
          >
            {t('pages.build.figure.estimate')}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" icon={<Sparkles size={15} aria-hidden />} onClick={() => requestAskAi({ kind: 'image', uid: figure.uid, request: t('pages.askAi.preset.explain') })}>
          {t('pages.build.figure.explain')}
        </Button>
      </div>
      {!figure.printed.length && figure.proposed.length ? (
        <p className="text-xs text-ink-muted">
          {extras.labels.length ? t('pages.build.figure.checkPositions') : t('pages.build.figure.proposed', { names: figure.proposed.map((p) => p.text).join(', ') })}
        </p>
      ) : null}
      {extras.covers.length ? (
        <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={Boolean(extras.cards)} onChange={(e) => setCoverCards(doc, figure.uid, e.target.checked ? 'one' : null)} />
          {t('pages.build.figure.cards', { count: extras.covers.length })}
        </label>
      ) : null}
    </li>
  )
}

export function SidePanel({ tab, onTab, draft, doc, json, deleted, onJump, onRestore, onResolve, onCrop }: Props) {
  const { t } = useTranslation()
  // Labels and covers are not part of the text, so the list has to follow them itself.
  const [, redraw] = useState(0)
  useEffect(() => {
    const on = () => redraw((n) => n + 1)
    const map = doc.getMap('imgx')
    map.observeDeep(on)
    return () => map.unobserveDeep(on)
  }, [doc])

  const outline = useMemo(() => extractOutline(json), [json])
  const imgx = extrasToJson(doc)
  const cards = pageCardDrafts(json, draft.pageId, imgx ? { v: 1, items: [], imgx } : null)
  const nodes = useMemo(() => jsonByUid(json), [json])
  const figures = draft.figures.filter((f) => nodes.has(f.uid))
  const byN = new Map(draft.source.segments.map((s) => [s.n, s]))
  const counts: Record<SideTab, number> = {
    outline: outline.length,
    cards: cards.length,
    figures: figures.length,
    warnings: draft.warnings.length + deleted.length,
    removed: draft.omitted.length,
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div role="tablist" aria-label={t('pages.build.side')} className="flex shrink-0 flex-wrap gap-1 border-b border-line-soft p-2">
        {SIDE_TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => onTab(id)}
            className={cn(
              'flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-bold pointer-coarse:min-h-11',
              tab === id ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
            )}
          >
            {t(`pages.build.sideTab.${id}`)}
            <Badge tone={id === 'warnings' && counts[id] ? 'warning' : 'neutral'}>{counts[id]}</Badge>
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={t(`pages.build.sideTab.${tab}`)} className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === 'outline' &&
          (outline.length ? (
            <ul className="flex flex-col">
              {outline.map((o) => (
                <li key={o.uid}>
                  <button type="button" dir="auto" onClick={() => onJump(o.uid)} className="min-h-9 w-full cursor-pointer rounded px-2 text-start text-sm hover:bg-paper-sunken" style={{ paddingInlineStart: `${o.level * 0.75}rem` }}>
                    {o.text}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t('pages.build.noHeadings')}</Empty>
          ))}

        {tab === 'cards' &&
          (cards.length ? (
            <ul className="flex flex-col gap-2">
              {cards.map((c) => (
                <li key={c.source_key}>
                  <button type="button" onClick={() => c.anchor && onJump(c.anchor)} className="w-full cursor-pointer rounded-neo border border-line-soft bg-surface p-2 text-start text-sm hover:border-line">
                    <span dir="auto" className="block font-semibold">{cardWords(c.front, '[…]')}</span>
                    <span dir="auto" className="block text-ink-muted">{c.type === 'cloze' ? answersOf(c.front) : cardWords(c.back, '')}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t('pages.build.noCards', { braces: '{{ }}' })}</Empty>
          ))}

        {tab === 'figures' &&
          (figures.length ? (
            <ul className="flex flex-col gap-3">
              {figures.map((f) => (
                <FigureCard key={f.uid} figure={f} node={nodes.get(f.uid) ?? {}} doc={doc} onJump={() => onJump(f.uid)} onCrop={() => onCrop(f)} />
              ))}
            </ul>
          ) : (
            <Empty>{t('pages.build.noFigures')}</Empty>
          ))}

        {tab === 'warnings' &&
          (counts.warnings ? (
            <ul className="flex flex-col gap-2">
              {deleted.map((s) => (
                <li key={`d${s.n}`} className="rounded-neo border-2 border-warning bg-warning-soft p-2 text-sm">
                  <p className="font-bold">{t('pages.build.warning.deleted')}</p>
                  <p dir="auto" className="my-1 line-clamp-3">{s.text}</p>
                  <Button size="sm" variant="secondary" icon={<RotateCcw size={15} aria-hidden />} onClick={() => onRestore(s)}>
                    {t('pages.build.restore')}
                  </Button>
                </li>
              ))}
              {draft.warnings.map((w, i) => (
                <li key={i} className="rounded-neo border border-line-soft bg-surface p-2 text-sm">
                  <p className="font-bold">{t(`pages.build.warning.${w.code}`)}</p>
                  {w.detail ? <p dir="auto" className="my-1 line-clamp-4 text-ink-muted">{w.detail}</p> : null}
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {w.uid ? (
                      <Button size="sm" variant="secondary" icon={<ArrowUpRight size={15} aria-hidden />} onClick={() => onJump(w.uid ?? '', w.s)}>
                        {t('pages.build.jump')}
                      </Button>
                    ) : null}
                    <Button size="sm" variant="ghost" icon={<Check size={15} aria-hidden />} onClick={() => onResolve(w)}>
                      {t('pages.build.resolved')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t('pages.build.noWarnings')}</Empty>
          ))}

        {tab === 'removed' &&
          (draft.omitted.length ? (
            <ul className="flex flex-col gap-2">
              {draft.omitted.map((o) => (
                <li key={o.s} className="rounded-neo border border-line-soft bg-surface p-2 text-sm">
                  <p className="text-xs font-bold text-ink-muted">{t(`pages.build.reason.${o.reason}`)}</p>
                  <p dir="auto" className="my-1">{o.text}</p>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<RotateCcw size={15} aria-hidden />}
                    onClick={() => {
                      const s = byN.get(o.s)
                      if (s) onRestore(s)
                    }}
                  >
                    {t('pages.build.restore')}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>{t('pages.build.noRemoved')}</Empty>
          ))}
      </div>
    </div>
  )
}

const cardWords = (s: string, gap: string) =>
  s
    .replace(/!\[\[?[^\]]*\]\]?(?:\([^)]*\))?/g, '')
    .replace(/\{\{[^{}]*\}\}/g, gap || '…')
    .trim() || '▦'
const answersOf = (s: string) => [...s.matchAll(/\{\{([^{}]*)\}\}/g)].map((m) => m[1]).join(', ')
