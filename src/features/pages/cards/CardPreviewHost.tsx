import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { PageJsonContent } from '@/lib/database.types'
import { CardContext } from '@/features/study/CardContext'
import { CardText } from '@/features/study/CardText'
import { cardFaces } from '@/features/study/cardFace'
import { useWorkspace } from '@/features/workspace/workspaceStore'
import { usePagesStore } from '../pagesStore'
import { contextOf } from './cardContext'
import { CARD_PREVIEW_EVENT, type CardPreviewDetail } from './cardSyntax'
import { pageCardDrafts, type PageCardDraft } from './pageCardDrafts'

function PreviewCard({ card, trail, lines, reps, pageId }: { card: PageCardDraft; trail: string[]; lines: string[]; reps: number; pageId: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const faces = cardFaces(card, reps)
  return (
    <li className="flex w-[min(20rem,82vw)] shrink-0 flex-col gap-3 rounded-neo border-2 border-line bg-surface p-4 neo-shadow">
      <CardContext trail={trail} lines={lines} />
      <div dir="auto" className="text-lg font-bold">
        <CardText parts={open && faces.filled ? faces.filled : faces.front} reveal={open} pageId={pageId} />{' '}
        {!open && !faces.filled ? <span className="inline-block rounded-md border-2 border-dashed border-line px-2 text-ink-muted" aria-hidden>?</span> : null}
      </div>
      {open && !faces.filled ? (
        <div dir="auto" className="border-t-2 border-line-soft pt-3 whitespace-pre-line">
          <CardText parts={faces.back} pageId={pageId} />
        </div>
      ) : null}
      <Button size="sm" variant={open ? 'ghost' : 'primary'} className="mt-auto" onClick={() => setOpen((o) => !o)}>
        {t(open ? 'pages.cards.hideAnswer' : 'study.showAnswer')}
      </Button>
    </li>
  )
}

/** Opens "Flashcard Preview" for the line whose button was pressed: every card of it, side by side. */
export function CardPreviewHost({ pageId, title }: { pageId: string; title: string }) {
  const { t } = useTranslation()
  const map = useWorkspace((s) => s.map?.title)
  const pages = usePagesStore((s) => s.pages)
  const [shown, setShown] = useState<{ cards: PageCardDraft[]; lines: string[] } | null>(null)
  useEffect(() => {
    const on = (e: Event) => {
      const { uid, doc } = (e as CustomEvent<CardPreviewDetail>).detail
      const json = doc as PageJsonContent
      setShown({ cards: pageCardDrafts(json, pageId).filter((c) => c.anchor === uid), lines: contextOf(json, uid) ?? [] })
    }
    window.addEventListener(CARD_PREVIEW_EVENT, on)
    return () => window.removeEventListener(CARD_PREVIEW_EVENT, on)
  }, [pageId])
  if (!shown) return null

  const folders: string[] = []
  for (let id = pages[pageId]?.parent_id ?? null; id && folders.length < 8; id = pages[id]?.parent_id ?? null) folders.unshift(pages[id]?.title || t('pages.untitled'))
  const trail = [map, ...folders, title.trim() || t('pages.untitled')].filter((x): x is string => Boolean(x))
  // A card that is asked both ways is shown both ways.
  const faces = shown.cards.flatMap((card) => (card.type === 'reversed' ? [0, 1] : [0]).map((reps) => ({ card, reps })))
  return (
    <Dialog open onClose={() => setShown(null)} title={t('pages.cards.preview')} className={cn(faces.length > 1 ? 'w-[min(96vw,64rem)]' : 'w-[min(96vw,26rem)]')}>
      {faces.length ? (
        <ul className={cn('flex gap-4 overflow-x-auto p-1 pb-3', faces.length === 1 && 'justify-center')}>
          {faces.map(({ card, reps }) => (
            <PreviewCard key={`${card.source_key}${reps}`} card={card} reps={reps} trail={trail} lines={shown.lines} pageId={pageId} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">{t('pages.cards.noPreview')}</p>
      )}
    </Dialog>
  )
}
