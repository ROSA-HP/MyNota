import { useOverview } from '@/features/study/overviewStore'
import { compareSubjects, type StudyGroup } from '../help/neglect'
import { loadActivity } from './buddyData'

let cached: { userId: string; at: number; data: Awaited<ReturnType<typeof loadActivity>> } | null =
  null

/** All subjects with the time since they were last touched, or null if that cannot be read now. */
export async function compareNow(userId: string): Promise<StudyGroup[] | null> {
  try {
    await useOverview.getState().load(userId, 60_000)
    const { data } = useOverview.getState()
    if (!data) return null
    if (cached?.userId !== userId || Date.now() - cached.at > 60_000)
      cached = { userId, at: Date.now(), data: await loadActivity(userId) }
    return compareSubjects({
      maps: data.maps,
      subjects: data.subjects,
      decks: data.decks,
      ...cached.data,
      userId,
      now: Date.now(),
    })
  } catch {
    return null
  }
}
