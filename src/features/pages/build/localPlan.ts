import type { PagePlan, PlanBlock, PlanBlockType } from '@/ai/schemas/pageOrganise'
import { isCaption } from './figureDetect'
import { lineKey, NUMBERED } from './segments'
import type { Segment, SourceFigure } from './types'
import { hasContent } from './words'

/**
 * Lays a page out without any AI, from what the source shows: sizes, bullet signs, indentation
 * and rows. Used when the student wants no AI at all, and for the parts that a used-up free
 * quota could not organise.
 */

const emptyPlan = (): PagePlan => ({ title: null, suggestedTitle: null, blocks: [], figures: [], takeaways: [], omitted: [], uncertain: [] })

const PAGE_NUMBER = /^[\s\-–—|.(]*[\d٠-٩]{1,4}(?:\s*(?:\/|of|von|من)\s*[\d٠-٩]{1,4})?[\s\-–—|.)]*$/iu

/** Page numbers, and lines that return at the edge of page after page. */
function furniture(segments: readonly Segment[]): PagePlan['omitted'] {
  const pages = new Set(segments.map((s) => s.page)).size
  const atEdge = (s: Segment) => s.box !== undefined && (s.box.y1 < 0.09 || s.box.y0 > 0.91)
  const seen = new Map<string, Set<number>>()
  for (const s of segments) if (atEdge(s)) seen.set(lineKey(s.text), (seen.get(lineKey(s.text)) ?? new Set()).add(s.page))
  return segments.flatMap((s): PagePlan['omitted'] => {
    if (!atEdge(s)) return []
    if (PAGE_NUMBER.test(s.text)) return [{ s: s.n, reason: 'page_number' }]
    const often = seen.get(lineKey(s.text))?.size ?? 0
    if (pages < 3 || often < 3 || often < pages * 0.5) return []
    return [{ s: s.n, reason: (s.box?.y0 ?? 0) > 0.5 ? 'running_footer' : 'running_header' }]
  })
}

const sameRow = (a: Segment, b: Segment) => {
  if (a.page !== b.page || !a.box || !b.box) return false
  const shared = Math.min(a.box.y1, b.box.y1) - Math.max(a.box.y0, b.box.y0)
  return shared > Math.min(a.box.y1 - a.box.y0, b.box.y1 - b.box.y0) * 0.5 && (a.box.x1 <= b.box.x0 + 0.005 || b.box.x1 <= a.box.x0 + 0.005)
}

/** Rows of the same number of cells one below the other, starting at `from`. */
function tableAt(list: readonly Segment[], from: number): Segment[][] | null {
  const first = list[from]
  if (first?.table) {
    const cells = list.slice(from).filter((s, i, all) => s.table === first.table && all.slice(0, i).every((x) => x.table === first.table))
    const rows = new Map<number, Segment[]>()
    for (const c of cells) rows.set(c.row ?? 0, [...(rows.get(c.row ?? 0) ?? []), c])
    return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r.sort((a, b) => (a.col ?? 0) - (b.col ?? 0)))
  }
  const rows: Segment[][] = []
  let i = from
  while (i < list.length) {
    const start = list[i]
    if (!start || start.marker) break
    const row = [start]
    for (let next = list[i + 1]; next && sameRow(row.at(-1) as Segment, next); next = list[i + row.length]) row.push(next)
    if (row.length < 2 || (rows[0] && rows[0].length !== row.length)) break
    // The cells stand below those of the first row.
    const head = rows[0]
    if (head && row.some((c, k) => {
      const h = head[k]?.box
      return !h || !c.box || Math.min(h.x1, c.box.x1) - Math.max(h.x0, c.box.x0) < -0.05
    })) break
    rows.push(row)
    i += row.length
  }
  return rows.length >= 2 ? rows : null
}

/** "Osmosis: water moves…", "bear → bore": a term with its meaning in one line. */
const PAIR = /^(.{2,60}?)(\s*(?:→|⇒|=|:|–|—)\s+)(.{3,})$/u
function pair(text: string): PlanBlock['card'] {
  const m = PAIR.exec(text)
  const [front, separator, back] = [m?.[1]?.trim(), m?.[2]?.trim(), m?.[3]?.trim()]
  if (!front || !separator || !back || front.split(/\s+/).length > 6 || !hasContent(front) || /[.!?؟]/.test(front)) return null
  return { front, separator, back, direction: 'forward' }
}

function headingType(s: Segment): PlanBlockType | null {
  if (s.marker || s.text.length > 110) return null
  if (s.kind === 'title' || s.size === 'xl') return 'h1'
  if (s.kind === 'heading' || s.size === 'l') return 'h2'
  const bold = s.emphasis.some((e) => e.style === 'bold' && e.q === s.text)
  return bold && s.text.length < 70 && !/[.!؟,;،]$/.test(s.text) ? 'h3' : null
}

export function planLocally(
  segments: readonly Segment[],
  figures: readonly SourceFigure[],
  opts: { cards: boolean; title?: boolean } = { cards: false },
): PagePlan {
  const plan = emptyPlan()
  plan.omitted = furniture(segments)
  const gone = new Set(plan.omitted.map((o) => o.s))
  const inFigure = new Set(figures.flatMap((f) => f.labels.map((l) => l.s)))
  const list = segments.filter((s) => !gone.has(s.n) && !inFigure.has(s.n))
  const waiting = [...figures].sort((a, b) => a.page - b.page || a.box.y0 - b.box.y0)
  const headings: Array<{ level: number; key: string }> = []
  const bullets: Array<{ indent: number; key: string }> = []
  let key = 0
  const add = (type: PlanBlockType, parent: string | null, more: Partial<PlanBlock>): string => {
    key += 1
    plan.blocks.push({ key: `l${key}`, parent, type, parts: [], ...more })
    return `l${key}`
  }
  const heading = () => headings.at(-1)?.key ?? null
  /** Pictures that stand above this place on the page. */
  const placeFigures = (page: number, y: number) => {
    while (waiting[0] && (waiting[0].page < page || (waiting[0].page === page && waiting[0].box.y0 < y))) {
      const f = waiting.shift()
      if (f) add('figure', heading(), { figureId: f.id })
      bullets.length = 0
    }
  }

  for (let i = 0; i < list.length; i += 1) {
    const s = list[i]
    if (!s) continue
    if (s.box) placeFigures(s.page, s.box.y0)
    const rows = tableAt(list, i)
    if (rows) {
      add('table', heading(), { rows: rows.map((r) => r.map((c) => ({ parts: [{ s: c.n }], rowSpan: c.rowSpan, colSpan: c.colSpan }))), headerRows: 1 })
      i += rows.flat().length - 1
      bullets.length = 0
      continue
    }
    const parts = [{ s: s.n }]
    const type = headingType(s)
    if (type && !isCaption(s.text)) {
      bullets.length = 0
      if (type === 'h1' && opts.title !== false && !plan.title && !plan.blocks.length) {
        plan.title = { s: s.n }
        continue
      }
      const level = Number(type[1])
      while ((headings.at(-1)?.level ?? 0) >= level) headings.pop()
      headings.push({ level, key: add(type, heading(), { parts }) })
      continue
    }
    if (s.latex && s.kind === 'equation') {
      add('equation', bullets.at(-1)?.key ?? heading(), { parts, latex: s.latex })
      continue
    }
    const numbered = NUMBERED.test(s.text)
    const card = opts.cards && !numbered ? pair(s.text) : null
    if (s.marker || s.kind === 'bullet' || numbered) {
      while (bullets.length && (bullets.at(-1)?.indent ?? 0) >= s.indent) bullets.pop()
      const question = numbered && /[?؟]\s*$/u.test(s.text)
      const k = add(question ? 'question' : numbered ? 'number' : 'bullet', bullets.at(-1)?.key ?? heading(), { parts, card })
      bullets.push({ indent: s.indent, key: k })
      continue
    }
    // An indented line under a bullet belongs to it.
    while (bullets.length && (bullets.at(-1)?.indent ?? 0) >= s.indent) bullets.pop()
    add('text', bullets.at(-1)?.key ?? heading(), { parts, card })
  }
  placeFigures(Infinity, 0)
  return plan
}

/** Only the pictures, in the order of the source. */
export function planPictures(figures: readonly SourceFigure[]): PagePlan {
  return {
    ...emptyPlan(),
    blocks: figures.map((f, i) => ({ key: `f${i}`, parent: null, type: 'figure' as const, parts: [], figureId: f.id })),
  }
}
