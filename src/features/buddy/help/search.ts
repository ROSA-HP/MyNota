import type { MapRow, SearchResultRow, SubjectRow } from '@/lib/database.types'
import { matchesQuery, normalizeForSearch } from '@/lib/searchText'

/**
 * Search like in a messenger: first the names (subjects, maps, pages), then every place where the
 * words were written inside them.
 */
export interface Named {
  key: string
  kind: 'subject' | 'map' | 'page'
  title: string
  /** Where it is: the subject of a map, the map of a page. */
  where: string
  href: string
}
export interface Said {
  key: string
  kind: 'node' | 'card' | 'source' | 'page'
  /** The map or page it was written in, like the name of a chat. */
  title: string
  where: string
  text: string
  href: string
}

/** 0 begins with the words, 1 one of its words does, 2 somewhere inside. */
function rank(title: string, query: string): number {
  const [t, q] = [normalizeForSearch(title), normalizeForSearch(query)]
  if (t.startsWith(q)) return 0
  return ` ${t}`.includes(` ${q}`) ? 1 : 2
}

export function findNames(
  query: string,
  data: {
    maps: Array<Pick<MapRow, 'id' | 'title' | 'subject_id'>>
    subjects: Array<Pick<SubjectRow, 'id' | 'name'>>
  },
  rows: SearchResultRow[],
): Named[] {
  if (!normalizeForSearch(query)) return []
  const subjectName = new Map(data.subjects.map((s) => [s.id, s.name]))
  const all: Named[] = [
    ...data.subjects.map((s): Named => ({
      key: `subject:${s.id}`,
      kind: 'subject',
      title: s.name,
      where: '',
      href: `/library?subject=${s.id}`,
    })),
    ...data.maps.map((m): Named => ({
      key: `map:${m.id}`,
      kind: 'map',
      title: m.title,
      where: (m.subject_id && subjectName.get(m.subject_id)) || '',
      href: `/maps/${m.id}`,
    })),
    ...rows.flatMap((r): Named[] =>
      r.kind === 'page' && r.page_id
        ? [
            {
              key: `page:${r.page_id}`,
              kind: 'page',
              title: r.title,
              where: r.map_title,
              href: `/maps/${r.map_id}/pages/${r.page_id}`,
            },
          ]
        : [],
    ),
  ]
  return all
    .filter((n) => matchesQuery(n.title, query))
    .map((n, i) => ({ n, i, r: rank(n.title, query) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(({ n }) => n)
}

/** The part of a long text around the first word that was looked for. */
export function excerpt(text: string, query: string, length = 120): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const word = normalizeForSearch(query).split(' ')[0] ?? ''
  if (flat.length <= length) return flat
  // Words are compared one by one, because normalizing changes the length of the text.
  let at = 0
  let found = 0
  for (const w of flat.split(' ')) {
    if (word && normalizeForSearch(w).includes(word)) {
      found = at
      break
    }
    at += w.length + 1
  }
  const from = found < length * 0.6 ? 0 : flat.lastIndexOf(' ', found - length * 0.3) + 1
  const end = from + length
  return `${from ? '… ' : ''}${flat.slice(from, end).trim()}${end < flat.length ? ' …' : ''}`
}

/** Everything written inside. `bodies` holds the text of the pages among the rows. */
export function findSaid(
  query: string,
  rows: SearchResultRow[],
  bodies: Record<string, string>,
): Said[] {
  return rows.flatMap((r): Said[] => {
    if (r.kind === 'page' && r.page_id) {
      const body = bodies[r.page_id] ?? r.snippet
      // Found by its name only: it is among the names already.
      if (!matchesQuery(body, query) && matchesQuery(r.title, query)) return []
      return [
        {
          key: `page:${r.page_id}`,
          kind: 'page',
          title: r.title,
          where: r.map_title,
          text: excerpt(body, query),
          href: `/maps/${r.map_id}/pages/${r.page_id}`,
        },
      ]
    }
    const base = { title: r.map_title, where: '' }
    if (r.kind === 'node' && r.node_id) {
      const text = matchesQuery(r.title, query) || !r.snippet ? r.title : `${r.title}: ${r.snippet}`
      return [
        {
          ...base,
          key: `node:${r.node_id}`,
          kind: 'node',
          text: excerpt(text, query),
          href: `/maps/${r.map_id}?node=${r.node_id}`,
        },
      ]
    }
    if (r.kind === 'card' && r.card_id)
      return [
        {
          ...base,
          key: `card:${r.card_id}`,
          kind: 'card',
          text: excerpt(`${r.title} — ${r.snippet}`, query),
          href: `/maps/${r.map_id}/deck?tab=cards&card=${r.card_id}`,
        },
      ]
    if (r.kind === 'source')
      return [
        {
          ...base,
          key: `source:${r.map_id}:${r.title}`,
          kind: 'source',
          text: excerpt(r.snippet, query),
          href: r.node_id ? `/maps/${r.map_id}?node=${r.node_id}` : `/maps/${r.map_id}`,
        },
      ]
    return []
  })
}
