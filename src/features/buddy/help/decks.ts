import { dueToday, type Overview } from '@/features/study/overviewStore'

type Study = Pick<Overview, 'maps' | 'decks' | 'limits' | 'today'>

/** The map to study now: the open one if it has something, else the one with the most due. */
export function deckToStudy(o: Study, openMap: string | null): string | null {
  const today = dueToday(o)
  if (today.reviews + today.fresh === 0) return null
  const has = (id: string) => {
    const d = o.decks[id]
    if (!d) return 0
    return (today.reviews ? d.due * 1000 : 0) + (today.fresh ? d.new_cards : 0)
  }
  if (openMap && has(openMap)) return openMap
  return best(o, has)
}

/** The map for a short quiz: cards that are due, or that were studied and are not known yet. */
export function deckToQuiz(o: Study, openMap: string | null): string | null {
  const has = (id: string) => {
    const d = o.decks[id]
    return d ? d.due * 1000 + d.learning : 0
  }
  if (openMap && has(openMap)) return openMap
  return best(o, has)
}

function best(o: Study, has: (id: string) => number): string | null {
  const [first] = o.maps.map((m) => m.id).sort((a, b) => has(b) - has(a))
  return first && has(first) ? first : null
}
