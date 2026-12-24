import type { DeckStatsRow, MapRow, SubjectRow } from '@/lib/database.types'

const DAY = 86_400_000
/** From this many days on something counts as left alone. */
export const NEGLECTED_DAYS = 3

export interface NeglectInput {
  maps: Array<Pick<MapRow, 'id' | 'title' | 'subject_id' | 'owner_id' | 'updated_at'>>
  subjects: Array<Pick<SubjectRow, 'id' | 'name' | 'color'>>
  decks: Record<string, Pick<DeckStatsRow, 'due' | 'new_cards'>>
  /** The last review in each map, and the last change of a page in it. */
  studied: Record<string, string | undefined>
  written: Record<string, string | undefined>
  userId: string
  now: number
}

/** One thing the student studies: a subject, or a map that belongs to none. */
export interface StudyGroup {
  key: string
  name: string
  color: SubjectRow['color'] | null
  /** Whole days since anything happened in it. */
  days: number
  due: number
  fresh: number
  /** Where to go on: the map with the most to review, else the one left alone the longest. */
  map: { id: string; title: string }
}

const time = (iso: string | undefined) => (iso ? new Date(iso).getTime() || 0 : 0)

/**
 * All subjects, the one left alone the longest first. Studying cards counts as well as changing a
 * map or a page. In a map shared by somebody else only the student's own reviews count, because
 * changes there may be the other person's.
 */
export function compareSubjects(i: NeglectInput): StudyGroup[] {
  const subjects = new Map(i.subjects.map((s) => [s.id, s]))
  const groups = new Map<
    string,
    { name: string; color: StudyGroup['color']; maps: NeglectInput['maps'] }
  >()
  for (const m of i.maps) {
    const subject = m.subject_id ? subjects.get(m.subject_id) : undefined
    const key = subject ? `subject:${subject.id}` : `map:${m.id}`
    const g = groups.get(key) ?? {
      name: subject?.name ?? m.title,
      color: subject?.color ?? null,
      maps: [],
    }
    g.maps.push(m)
    groups.set(key, g)
  }
  const touched = (m: NeglectInput['maps'][number]) => {
    const studied = time(i.studied[m.id])
    if (m.owner_id !== i.userId && studied) return studied
    return Math.max(studied, time(m.updated_at), time(i.written[m.id]))
  }
  return [...groups]
    .map(([key, g]): StudyGroup => {
      const last = Math.max(...g.maps.map(touched))
      const due = (id: string) => i.decks[id]?.due ?? 0
      const fresh = (id: string) => i.decks[id]?.new_cards ?? 0
      const [map] = [...g.maps].sort(
        (a, b) => due(b.id) - due(a.id) || touched(a) - touched(b) || fresh(b.id) - fresh(a.id),
      ) as [NeglectInput['maps'][number]]
      return {
        key,
        name: g.name,
        color: g.color,
        days: Math.max(0, Math.floor((i.now - last) / DAY)),
        due: g.maps.reduce((n, m) => n + due(m.id), 0),
        fresh: g.maps.reduce((n, m) => n + fresh(m.id), 0),
        map: { id: map.id, title: map.title },
      }
    })
    .sort((a, b) => b.days - a.days || b.due - a.due || a.name.localeCompare(b.name))
}

/** The one to suggest: left alone the longest, and not put off by the student. */
export function neglected(
  groups: StudyGroup[],
  now: number,
  snoozed: Record<string, number> = {},
): StudyGroup | null {
  const free = groups.filter((g) => (snoozed[g.key] ?? 0) <= now)
  return free.find((g) => g.days >= NEGLECTED_DAYS) ?? null
}
