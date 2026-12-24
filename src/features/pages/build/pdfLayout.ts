import type { TextRun } from '@/ai/pipeline/extract/layout'
import { newSegment, NUMBERED, splitMarker } from './segments'
import type { Box, Emphasis, Segment } from './types'

/**
 * The text layer of a PDF page as segments in reading order. Unlike the reader for maps it keeps
 * what a page needs: bold and italic words, table cells apart, columns one after another, and
 * where on the page everything stood.
 */

export interface StyledRun extends TextRun {
  bold?: boolean
  italic?: boolean
}
export interface RunPage {
  page: number
  width: number
  height: number
  runs: StyledRun[]
}

interface Chunk {
  text: string
  x0: number
  x1: number
  /** From the top of the page. */
  top: number
  bottom: number
  size: number
  rtl: boolean
  emphasis: Emphasis[]
  allBold: boolean
}

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)] ?? 0
}

/** Letters of runs in one row, joined; a wide gap starts a new chunk (a cell or a column). */
function rowChunks(row: StyledRun[], pageHeight: number): Chunk[] {
  const rtl = row.filter((r) => r.rtl).length > row.length / 2
  const sorted = [...row].sort((a, b) => (rtl ? b.x + b.width - (a.x + a.width) : a.x - b.x))
  const groups: StyledRun[][] = []
  let prev: StyledRun | null = null
  for (const r of sorted) {
    if (!r.str.trim()) continue
    const gap = prev ? (rtl ? prev.x - (r.x + r.width) : r.x - (prev.x + prev.width)) : 0
    if (!prev || gap > Math.max(prev.size, r.size) * 1.6) groups.push([r])
    else groups.at(-1)?.push(r)
    prev = r
  }
  return groups.map((runs) => {
    let text = ''
    let last: StyledRun | null = null
    const spans: Array<{ style: 'bold' | 'italic'; from: number; to: number }> = []
    for (const r of runs) {
      const gap = last ? (rtl ? last.x - (r.x + r.width) : r.x - (last.x + last.width)) : 0
      const piece = r.str.normalize('NFKC').replace(/\s+/g, ' ')
      if (last && gap > Math.min(last.size, r.size) * 0.12 && !text.endsWith(' ') && !piece.startsWith(' ')) text += ' '
      const from = text.length
      text += text.endsWith(' ') || !text ? piece.trimStart() : piece
      for (const style of ['bold', 'italic'] as const) {
        if (!r[style]) continue
        const open = spans.find((s) => s.style === style && text.slice(s.to, from).trim() === '')
        if (open && open.to >= from - 1) open.to = text.length
        else spans.push({ style, from, to: text.length })
      }
      last = r
    }
    const trimmed = text.trim()
    const emphasis = spans
      .map((s) => ({ style: s.style, q: text.slice(s.from, s.to).trim() }))
      .filter((e) => e.q)
    const size = median(runs.map((r) => r.size))
    return {
      text: trimmed,
      x0: Math.min(...runs.map((r) => r.x)),
      x1: Math.max(...runs.map((r) => r.x + r.width)),
      top: pageHeight - Math.max(...runs.map((r) => r.y + r.size)),
      bottom: pageHeight - Math.min(...runs.map((r) => r.y - r.size * 0.25)),
      size,
      rtl,
      emphasis,
      allBold: emphasis.some((e) => e.style === 'bold' && e.q === trimmed),
    }
  }).filter((c) => c.text)
}

function rowsOf(page: RunPage): Chunk[][] {
  const sorted = page.runs.filter((r) => r.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)
  const rows: StyledRun[][] = []
  for (const r of sorted) {
    const ref = rows.at(-1)?.[0]
    if (ref && Math.abs(ref.y - r.y) <= Math.max(ref.size, r.size) * 0.45) rows.at(-1)?.push(r)
    else rows.push([r])
  }
  return rows.map((r) => rowChunks(r, page.height))
}

/**
 * The empty strip between two text columns: nothing crosses it over many rows, and on both sides
 * stand long lines. Table cells are short, so a table is not torn into columns.
 */
function gutter(rows: readonly Chunk[][], width: number): number | null {
  const chunks = rows.flat()
  let best: { x: number; score: number } | null = null
  for (let x = width * 0.35; x <= width * 0.65; x += width * 0.01) {
    const left = chunks.filter((c) => c.x1 <= x + 1)
    const right = chunks.filter((c) => c.x0 >= x - 1)
    const crossing = chunks.length - left.length - right.length
    if (left.length < 5 || right.length < 5 || crossing > chunks.length * 0.2) continue
    const long = (list: readonly Chunk[]) => median(list.map((c) => c.x1 - c.x0)) > width * 0.24
    if (!long(left) || !long(right)) continue
    const score = Math.min(left.length, right.length) - crossing * 2
    if (!best || score > best.score) best = { x, score }
  }
  return best?.x ?? null
}

/** Rows in reading order: full-width rows as they come, columns one after the other between them. */
function inReadingOrder(rows: Chunk[][], width: number): Chunk[][] {
  const x = gutter(rows, width)
  if (x === null) return rows
  const rtl = rows.flat().filter((c) => c.rtl).length > rows.flat().length / 2
  const out: Chunk[][] = []
  let left: Chunk[][] = []
  let right: Chunk[][] = []
  const flush = () => {
    out.push(...(rtl ? [...right, ...left] : [...left, ...right]))
    left = []
    right = []
  }
  for (const row of rows) {
    if (row.some((c) => c.x0 < x - 1 && c.x1 > x + 1)) {
      flush()
      out.push(row)
      continue
    }
    const l = row.filter((c) => c.x1 <= x + 1)
    const r = row.filter((c) => c.x1 > x + 1)
    if (l.length) left.push(l)
    if (r.length) right.push(r)
  }
  flush()
  return out
}

/** "Zell-" + "membran" → "Zellmembran"; "Natrium-" + "Kalium" keeps its hyphen. */
export function joinWrapped(a: string, b: string): string {
  if (a.endsWith('\u00AD')) return a.slice(0, -1) + b
  if (/\p{L}[-‐]$/u.test(a)) {
    if (/^(und|oder|bzw\.?|and|or|sowie)\b/i.test(b)) return `${a} ${b}`
    return /^\p{Ll}/u.test(b) ? a.slice(0, -1) + b : a + b
  }
  return `${a} ${b}`
}

const boxOf = (c: Chunk, page: RunPage): Box => ({
  x0: Math.max(0, c.x0 / page.width),
  y0: Math.max(0, c.top / page.height),
  x1: Math.min(1, c.x1 / page.width),
  y1: Math.min(1, c.bottom / page.height),
})

interface Open {
  seg: Segment
  last: Chunk
  textX: number
}

const ENDS = /[.!?:;؟。…]["”»)\]]?$/u

export function segmentsFromRuns(pages: readonly RunPage[]): Segment[] {
  const laid = pages.map((page) => ({ page, rows: inReadingOrder(rowsOf(page), page.width) }))
  const weights = new Map<number, number>()
  for (const { rows } of laid)
    for (const c of rows.flat()) {
      const k = Math.round(c.size * 2) / 2
      weights.set(k, (weights.get(k) ?? 0) + c.text.length)
    }
  const body = [...weights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10
  const sizeOf = (c: Chunk) => {
    const r = c.size / body
    return r >= 1.45 ? 'xl' : r >= 1.15 ? 'l' : r <= 0.82 ? 's' : 'm'
  }

  const out: Segment[] = []
  for (const { page, rows } of laid) {
    const singles = rows.filter((r) => r.length === 1).flat()
    const lefts = singles.filter((c) => sizeOf(c) === 'm').map((c) => (c.rtl ? page.width - c.x1 : c.x0))
    const margin = lefts.length ? Math.min(...lefts) : 0
    const steps: number[] = []
    for (let i = 1; i < singles.length; i += 1) {
      const gap = (singles[i]?.top ?? 0) - (singles[i - 1]?.top ?? 0)
      if (gap > 0 && gap < body * 3) steps.push(gap)
    }
    const lineStep = median(steps) || body * 1.3
    /** The segment that a wrapped line may still belong to. */
    let open = null as Open | null
    for (const row of rows) {
      for (const c of row) {
        const { marker, text } = splitMarker(c.text)
        const lead = c.rtl ? page.width - c.x1 : c.x0
        const size = sizeOf(c)
        const box = boxOf(c, page)
        const prev = open
        const wraps =
          prev !== null &&
          row.length === 1 &&
          !marker &&
          !NUMBERED.test(text) &&
          prev.last.rtl === c.rtl &&
          Math.abs(prev.last.size - c.size) < Math.max(prev.last.size, c.size) * 0.12 &&
          prev.last.allBold === c.allBold &&
          c.top > prev.last.top &&
          c.top - prev.last.top <= lineStep * 1.45 &&
          // The line before went (nearly) to the edge, or broke off in the middle of a sentence.
          (prev.last.x1 - prev.last.x0 > c.x1 - c.x0 - body * 2 || /[-‐,]$/.test(prev.last.text)) &&
          !(ENDS.test(prev.last.text) && prev.last.x1 - prev.last.x0 < page.width * 0.4) &&
          Math.abs(lead - prev.textX) < body * 2.4
        if (wraps && prev) {
          prev.seg.text = joinWrapped(prev.seg.text, text)
          prev.seg.emphasis.push(...c.emphasis.filter((e) => !prev.seg.emphasis.some((x) => x.q === e.q && x.style === e.style)))
          const b = prev.seg.box
          if (b) prev.seg.box = { x0: Math.min(b.x0, box.x0), y0: Math.min(b.y0, box.y0), x1: Math.max(b.x1, box.x1), y1: Math.max(b.y1, box.y1) }
          open = { seg: prev.seg, textX: prev.textX, last: c }
          continue
        }
        const seg = newSegment(out.length + 1, text, {
          page: page.page,
          size,
          indent: row.length > 1 ? 0 : Math.max(0, Math.min(8, Math.round((lead - margin) / (body * 1.8)))),
          emphasis: c.emphasis.map((e) => ({ ...e, q: marker ? e.q.replace(marker, '').trim() : e.q })).filter((e) => e.q),
          box,
          kind: marker ? 'bullet' : size === 'xl' || size === 'l' ? 'heading' : NUMBERED.test(text) ? 'number' : 'text',
          ...(marker ? { marker } : {}),
        })
        // A bullet sign alone in its row stands before the text beside it.
        if (!text) continue
        out.push(seg)
        const signWidth = marker ? c.size * 1.2 : 0
        open = row.length === 1 ? { seg, last: c, textX: lead + signWidth } : null
      }
    }
  }
  // Lone bullet signs ("•" drawn far from its text) mark the segment that follows.
  const signs = /^[•‣◦▪●○■□◆➢➤➔✓]$/u
  const merged: Segment[] = []
  for (const [i, s] of out.entries()) {
    const before = out[i - 1]
    if (signs.test(s.text) && out[i + 1]?.page === s.page) continue
    merged.push(before && signs.test(before.text) && before.page === s.page ? { ...s, marker: before.text, kind: 'bullet' } : s)
  }
  return merged.map((s, i) => ({ ...s, n: i + 1 }))
}
