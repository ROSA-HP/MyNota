import { Layers } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge, buttonClasses } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useDeck } from './deckStore'
import { deckCounts } from './mastery'

/** The page of a notebook that is open, or null for the whole map. */
export interface StudyTarget {
  id: string
  kind: string
}

export const studyPath = (mapId: string, target: StudyTarget | null) =>
  `/maps/${mapId}/study${target ? `?${target.kind === 'folder' ? 'folder' : 'page'}=${encodeURIComponent(target.id)}` : ''}`

/**
 * Opens the flashcards of the open page, or of the whole map. Always there, so that students know
 * where to study; without cards the study screen tells how to make some.
 */
export function StudyButton({ mapId, target = null, className }: { mapId: string; target?: StudyTarget | null; className?: string }) {
  const { t } = useTranslation()
  const due = useDeck((s) => {
    if (s.mapId !== mapId || s.status !== 'ready') return 0
    const cards = Object.values(s.cards)
    const own = target && target.kind !== 'folder' ? cards.filter((c) => c.page_id === target.id) : cards
    return deckCounts(own, s.progress).due
  })
  const label = t(target ? 'ws.studyPage' : 'ws.studyMap')
  return (
    <Link
      to={studyPath(mapId, target)}
      aria-label={due > 0 ? `${label}, ${t('pages.cards.dueCount', { count: due })}` : label}
      title={label}
      className={buttonClasses({ variant: 'primary', size: 'sm', className: cn('whitespace-nowrap', className) })}
    >
      <Layers size={16} aria-hidden />
      <span className="hidden md:inline xl:hidden">{t('ws.study')}</span>
      <span className="hidden xl:inline">{label}</span>
      {due > 0 && <Badge tone="neutral">{due}</Badge>}
    </Link>
  )
}
