import { create } from 'zustand'
import { useOverview } from '@/features/study/overviewStore'
import { cardMastery } from '@/features/study/mastery'
import { useDeck } from '@/features/study/deckStore'
import { useSession } from '@/features/study/sessionStore'
import { xpOf } from '../help/xp'
import { countReviews } from './buddyData'

interface LevelState {
  /** Null until it is known (or if it cannot be found out). */
  xp: number | null
  settled: boolean
  load: (userId: string) => Promise<void>
}

/** Reviews and mastered cards as the server knows them, and what this session added. */
let base = { reviews: 0, mastered: 0 }
let added = { reviews: 0, mastered: 0 }
/** What each answer changed in mastered cards, for undo. */
const changes = new Map<string, number>()

const show = () =>
  useLevel.setState({
    xp: xpOf(base.reviews + added.reviews, base.mastered + added.mastered),
    settled: true,
  })

export const useLevel = create<LevelState>((set, get) => ({
  xp: null,
  settled: false,
  load: async (userId) => {
    const before = { ...added }
    await useOverview.getState().load(userId, 60_000)
    const { data } = useOverview.getState()
    const reviews = data?.studyReady ? await countReviews(userId).catch(() => null) : null
    if (reviews === null || !data) return set({ settled: true, xp: get().xp })
    // Answers given while this was loading may or may not be in it; the next load is exact.
    added = { reviews: added.reviews - before.reviews, mastered: added.mastered - before.mastered }
    base = { reviews, mastered: Object.values(data.decks).reduce((n, d) => n + d.mastered, 0) }
    show()
  },
}))

/** Counts answers as they are given, so that a level up comes at the right moment. */
export function countAnswers(): () => void {
  return useSession.subscribe((s, p) => {
    if (s.practice || s.mapId !== p.mapId || s.history.length === p.history.length) return
    if (useLevel.getState().xp === null) return
    const more = s.history.length > p.history.length
    const answer = (more ? s : p).history.at(-1)
    if (!answer || Math.abs(s.history.length - p.history.length) !== 1) return
    const id = answer.logId ?? answer.cardId
    if (more) {
      const was = cardMastery(answer.prev) === 'mastered'
      const is = cardMastery(useDeck.getState().progress[answer.cardId]) === 'mastered'
      changes.set(id, Number(is) - Number(was))
    }
    const step = more ? 1 : -1
    added.reviews += step
    added.mastered += step * (changes.get(id) ?? 0)
    show()
  })
}
