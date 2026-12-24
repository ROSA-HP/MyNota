import type { PagePlan, PlanBlock, PlanBlockType, PlanFigure, PlanPart } from '@/ai/schemas/pageOrganise'
import { insideBox, lineKey } from './segments'
import type { Box, BuildWarning, OmittedSegment, Segment, SourceFigure } from './types'
import { hasContent } from './words'

/**
 * Checks a layout plan against the source and repairs it, without AI. Afterwards every character
 * of every segment that says something is either on the page exactly once, in a figure, or in the
 * list of removed page furniture. What the model forgot goes back where it stood.
 */

/** A copied stretch of one segment. */
export interface Piece {
  s: number
  from: number
  to: number
}

export interface CheckedCell {
  pieces: Piece[]
  rowSpan: number
  colSpan: number
}

export interface CheckedBlock {
  key: string
  parent: string | null
  type: PlanBlockType
  pieces: Piece[]
  /** The model's plan for this block: variant, label, card… Quotes in it are checked on assembly. */
  plan: PlanBlock | null
  rows?: CheckedCell[][]
  figureId?: string
}

export interface CheckedChart {
  chartType: NonNullable<PlanFigure['chart']>['chartType']
  title: Piece | null
  xLabel: Piece | null
  yLabel: Piece | null
  categories: Piece[]
  series: Array<{ name: Piece | null; values: Piece[] }>
}

export interface CheckedFigure {
  id: string
  page: number
  kind: string
  box: Box
  caption: Piece[]
  printedLabels: Array<{ piece: Piece | null; box: Box }>
  labels: Array<{ piece: Piece; x: number; y: number }>
  chart: CheckedChart | null
}

export interface CheckedPlan {
  title: Piece | null
  suggestedTitle: string | null
  blocks: CheckedBlock[]
  figures: CheckedFigure[]
  takeaways: Piece[]
  omitted: OmittedSegment[]
  /** Segments whose words are printed inside a figure's picture. */
  inFigures: number[]
  warnings: BuildWarning[]
}

const quote = (s: string) => (s.length > 90 ? `${s.slice(0, 88)}…` : s)

/** Where `q` stands in `text`, starting the search at `after`; forgives only spacing. */
export function findQuote(text: string, q: string, after = 0): [number, number] | null {
  const exact = text.indexOf(q, after)
  if (exact >= 0) return [exact, exact + q.length]
  const words = q.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!words[0]) return null
  const m = new RegExp(words.join('\\s+'), 'u').exec(text.slice(after))
  return m ? [after + m.index, after + m.index + m[0].length] : null
}

const PAGE_NUMBER = /^[\s\-–—.|/()\p{L}]{0,14}[\d٠-٩۰-۹ivxlcdm]{1,6}[\s\-–—.|/()]*(?:(?:of|von|من|\/)\s*[\d٠-٩]+)?\s*$/iu

/** Whether leaving this segment out is allowed for the reason the model gave. */
function mayOmit(seg: Segment, reason: OmittedSegment['reason'], segments: readonly Segment[]): boolean {
  if (!hasContent(seg.text)) return true
  if (seg.kind === 'page_furniture') return true
  if (reason === 'page_number') return PAGE_NUMBER.test(seg.text) && seg.text.trim().split(/\s+/).length <= 4
  if (reason === 'decoration') return false
  const key = lineKey(seg.text)
  const pages = new Set(segments.filter((s) => lineKey(s.text) === key).map((s) => s.page))
  return pages.size > 1
}

export function verifyPlan(
  plan: PagePlan,
  segments: readonly Segment[],
  sourceFigures: readonly SourceFigure[] = [],
): CheckedPlan {
  const byN = new Map(segments.map((s) => [s.n, s]))
  const warnings: BuildWarning[] = []
  const warn = (code: BuildWarning['code'], s?: number, detail?: string) =>
    warnings.push({ code, ...(s === undefined ? {} : { s }), ...(detail ? { detail: quote(detail) } : {}) })

  /** Stretches of each segment that are on the page. */
  const used = new Map<number, Array<[number, number]>>()
  const isFree = (s: number, from: number, to: number) =>
    !(used.get(s) ?? []).some(([a, b]) => from < b && a < to)
  const take = (s: number, from: number, to: number) => {
    const list = used.get(s) ?? []
    list.push([from, to])
    used.set(s, list)
  }

  // ---- 1. Turn pointers into stretches. Good quotes first, so that a bad one cannot take the
  // whole of a segment that others quote correctly.
  interface Slot {
    part: PlanPart
    piece: Piece | null
  }
  const slots: Slot[] = []
  const slotsOf = (parts: readonly PlanPart[]): Slot[] =>
    parts.map((part) => {
      const slot = { part, piece: null }
      slots.push(slot)
      return slot
    })

  const title = plan.title ? slotsOf([plan.title])[0] : undefined
  const keys = new Set<string>()
  const drafts = plan.blocks.map((b, i) => {
    const key = keys.has(b.key) ? `${b.key}~${i}` : b.key
    keys.add(key)
    return {
      key,
      parent: b.parent,
      plan: b,
      type: b.type,
      slots: slotsOf(b.parts),
      rows: b.rows?.map((row) =>
        row.map((c) => ({
          slots: slotsOf(c.parts),
          rowSpan: Math.min(50, Math.max(1, c.rowSpan ?? 1)),
          colSpan: Math.min(50, Math.max(1, c.colSpan ?? 1)),
        })),
      ),
    }
  })
  const captions = new Map(plan.figures.map((f) => [f.id, slotsOf(f.caption ?? [])]))

  const bad: Slot[] = []
  for (const slot of slots) {
    const seg = byN.get(slot.part.s)
    if (!seg) continue
    const q = slot.part.q
    if (q == null || q === '') continue
    let at = findQuote(seg.text, q)
    while (at && !isFree(seg.n, at[0], at[1])) at = findQuote(seg.text, q, at[0] + 1)
    if (at) {
      slot.piece = { s: seg.n, from: at[0], to: at[1] }
      take(seg.n, at[0], at[1])
    } else if (findQuote(seg.text, q)) warn('usedTwice', seg.n, q)
    else bad.push(slot)
  }
  for (const slot of slots) {
    const seg = byN.get(slot.part.s)
    if (!seg || (slot.part.q != null && slot.part.q !== '')) continue
    if (!used.has(seg.n)) {
      slot.piece = { s: seg.n, from: 0, to: seg.text.length }
      take(seg.n, 0, seg.text.length)
    } else if (seg.text) warn('usedTwice', seg.n, seg.text)
  }
  for (const slot of bad) {
    const seg = byN.get(slot.part.s)
    if (!seg) continue
    warn('badQuote', seg.n, slot.part.q ?? '')
    if (used.has(seg.n)) continue
    slot.piece = { s: seg.n, from: 0, to: seg.text.length }
    take(seg.n, 0, seg.text.length)
  }
  const pieces = (list: readonly Slot[]) => list.flatMap((x) => (x.piece ? [x.piece] : []))

  // ---- 2. Figures. Their words are in the picture, so they may be repeated in labels and charts.
  const inFigure = new Set<number>()
  const quoteOf = (part: PlanPart | null | undefined): Piece | null => {
    const seg = part ? byN.get(part.s) : undefined
    if (!part || !seg) return null
    if (part.q == null || part.q === '') return { s: seg.n, from: 0, to: seg.text.length }
    const at = findQuote(seg.text, part.q)
    return at ? { s: seg.n, from: at[0], to: at[1] } : null
  }
  const figures: CheckedFigure[] = []
  const figureIds = new Set<string>()
  const boxOf = (raw: readonly number[]): Box | null => {
    if (raw.length < 4 || raw.some((n) => !Number.isFinite(n))) return null
    const clamp = (n: number) => Math.min(1, Math.max(0, n))
    const [a = 0, b = 0, c = 0, d = 0] = raw.map(clamp)
    const box = { x0: Math.min(a, c), y0: Math.min(b, d), x1: Math.max(a, c), y1: Math.max(b, d) }
    return box.x1 - box.x0 < 0.01 || box.y1 - box.y0 < 0.01 ? null : box
  }
  for (const f of plan.figures) {
    if (figureIds.has(f.id)) continue
    const known = sourceFigures.find((x) => x.id === f.id)
    const box = boxOf(f.box) ?? known?.box
    if (!box) {
      warn('badFigure', undefined, f.id)
      continue
    }
    figureIds.add(f.id)
    const labels = (f.printedLabels ?? []).flatMap((l) => {
      const at = boxOf(l.box)
      const piece = quoteOf(l)
      if (piece) inFigure.add(piece.s)
      return at ? [{ piece, box: at }] : []
    })
    const fromSource = (known?.labels ?? []).map((l) => {
      inFigure.add(l.s)
      return { piece: quoteOf({ s: l.s }), box: l.box }
    })
    const c = f.chart
    const chart: CheckedChart | null = c
      ? {
          chartType: c.chartType,
          title: quoteOf(c.title),
          xLabel: quoteOf(c.xLabel),
          yLabel: quoteOf(c.yLabel),
          categories: c.categories.flatMap((p) => quoteOf(p) ?? []),
          series: c.series.map((s) => ({ name: quoteOf(s.name), values: s.values.flatMap((p) => quoteOf(p) ?? []) })),
        }
      : null
    // A chart whose printed numbers could not all be found would show wrong data: only the
    // picture stays.
    const whole =
      chart &&
      c &&
      chart.categories.length === c.categories.length &&
      chart.series.every((s, i) => s.values.length === c.series[i]?.values.length && s.values.length === chart.categories.length) &&
      chart.series.length > 0
    if (chart && !whole) warn('badFigure', undefined, f.id)
    if (whole)
      for (const p of [chart.title, chart.xLabel, chart.yLabel, ...chart.categories, ...chart.series.flatMap((s) => [s.name, ...s.values])])
        if (p && byN.get(p.s)?.kind === 'figure_label') inFigure.add(p.s)
    figures.push({
      id: f.id,
      page: f.page,
      kind: f.kind,
      box,
      caption: pieces(captions.get(f.id) ?? []),
      printedLabels: labels.length ? labels : fromSource,
      labels: (f.labels ?? []).flatMap((l) => {
        const piece = quoteOf(l.part)
        return piece && l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1 ? [{ piece, x: l.x, y: l.y }] : []
      }),
      chart: whole ? chart : null,
    })
  }
  // Figures the reader saw but the plan forgot are pictures of the source too.
  for (const f of sourceFigures) {
    if (figureIds.has(f.id)) continue
    figureIds.add(f.id)
    f.labels.forEach((l) => inFigure.add(l.s))
    figures.push({
      id: f.id,
      page: f.page,
      kind: f.kind,
      box: f.box,
      caption: [],
      printedLabels: f.labels.map((l) => ({ piece: quoteOf({ s: l.s }), box: l.box })),
      labels: [],
      chart: null,
    })
  }
  for (const seg of segments) {
    if (used.has(seg.n) || inFigure.has(seg.n)) continue
    if (seg.figure && figureIds.has(seg.figure) && seg.kind === 'figure_label') inFigure.add(seg.n)
    // Printed words inside the picture. Longer text or a box over most of the page is no label:
    // it goes back on the page rather than vanish because a box was drawn too large.
    else if (
      seg.box &&
      seg.text.split(/\s+/).length <= 8 &&
      figures.some((f) => f.page === seg.page && boxArea(f.box) < 0.6 && insideBox(seg.box as Box, f.box))
    )
      inFigure.add(seg.n)
  }

  // ---- 3. Left out on purpose.
  const omitted: OmittedSegment[] = []
  for (const o of plan.omitted) {
    const seg = byN.get(o.s)
    if (!seg || used.has(seg.n) || inFigure.has(seg.n) || omitted.some((x) => x.s === seg.n)) continue
    if (mayOmit(seg, o.reason, segments)) omitted.push({ s: seg.n, reason: o.reason, text: seg.text })
    else warn('notFurniture', seg.n, seg.text)
  }
  const isOmitted = new Set(omitted.map((o) => o.s))

  // ---- 4. Blocks, with parents that exist and come first.
  const blocks: CheckedBlock[] = []
  const placed = new Set<string>()
  const figureShown = new Set<string>()
  for (const d of drafts) {
    const figureId = d.type === 'figure' ? (d.plan.figureId ?? undefined) : undefined
    const own = pieces(d.slots)
    if (d.type === 'figure') {
      if (!figureId || !figureIds.has(figureId) || figureShown.has(figureId)) {
        if (figureId && !figureIds.has(figureId)) warn('badFigure', undefined, figureId)
        // Its words, if any, still need a place.
        if (own.length) blocks.push({ key: d.key, parent: null, type: 'text', pieces: own, plan: null })
        placed.add(d.key)
        continue
      }
      figureShown.add(figureId)
      const fig = figures.find((f) => f.id === figureId)
      if (fig) fig.caption.push(...own)
    }
    const rows = d.type === 'table' ? d.rows?.map((r) => r.map((c) => ({ pieces: pieces(c.slots), rowSpan: c.rowSpan, colSpan: c.colSpan }))) : undefined
    // Words that point into table rows of a block that is no table.
    const stray = d.type === 'table' ? [] : (d.rows ?? []).flatMap((r) => r.flatMap((c) => pieces(c.slots)))
    blocks.push({
      key: d.key,
      parent: d.parent && placed.has(d.parent) && d.parent !== d.key ? d.parent : null,
      type: d.type === 'table' && !rows?.some((r) => r.length) ? 'text' : d.type,
      pieces: d.type === 'figure' ? [] : [...own, ...stray],
      plan: d.plan,
      ...(rows?.some((r) => r.length) ? { rows } : {}),
      ...(figureId ? { figureId } : {}),
    })
    placed.add(d.key)
  }
  // A caption whose figure block is missing, or a figure nobody placed: after the last block
  // that comes before it in the source.
  for (const f of figures) {
    if (figureShown.has(f.id)) continue
    figureShown.add(f.id)
    const at = lastBlockBefore(blocks, byN, (seg) => seg.page < f.page || (seg.page === f.page && (seg.box?.y1 ?? 0) <= f.box.y0))
    blocks.splice(at + 1, 0, { key: `fig:${f.id}`, parent: blocks[at]?.parent ?? null, type: 'figure', pieces: [], plan: null, figureId: f.id })
  }

  // ---- 5. What is still missing goes back where it stood.
  const holders = (s: number): Array<{ list: Piece[]; block: number }> => {
    const out: Array<{ list: Piece[]; block: number }> = []
    blocks.forEach((b, block) => {
      for (const list of [b.pieces, ...(b.rows ?? []).flatMap((r) => r.map((c) => c.pieces))])
        if (list.some((p) => p.s === s)) out.push({ list, block })
    })
    for (const f of figures) if (f.caption.some((p) => p.s === s)) out.push({ list: f.caption, block: -1 })
    return out
  }
  for (const seg of segments) {
    if (isOmitted.has(seg.n) || inFigure.has(seg.n)) continue
    const ranges = [...(used.get(seg.n) ?? [])].sort((a, b) => a[0] - b[0])
    if (!ranges.length) {
      if (!seg.text.trim()) continue
      warn('restored', seg.n, seg.text)
      const at = lastBlockBefore(blocks, byN, (x) => x.n < seg.n)
      const near = blocks[at]
      const type: PlanBlockType = seg.kind === 'heading' ? 'h3' : seg.marker || seg.kind === 'bullet' ? 'bullet' : near?.type === 'bullet' ? 'bullet' : 'text'
      blocks.splice(at + 1, 0, {
        key: `back:${seg.n}`,
        parent: near ? (near.type === type || !/^h\d$/.test(near.type) ? near.parent : near.key) : null,
        type,
        pieces: [{ s: seg.n, from: 0, to: seg.text.length }],
        plan: null,
      })
      take(seg.n, 0, seg.text.length)
      continue
    }
    let cursor = 0
    for (const [from, to] of [...ranges, [seg.text.length, seg.text.length] as [number, number]]) {
      if (from > cursor) fillGap(seg, cursor, from)
      cursor = Math.max(cursor, to)
    }
  }

  function fillGap(seg: Segment, from: number, to: number) {
    const gap = seg.text.slice(from, to)
    if (!gap.trim()) return
    const where = holders(seg.n)
    const before = where.flatMap(({ list }) => list.filter((p) => p.s === seg.n && p.to === from).map((p) => ({ list, p })))[0]
    const after = where.flatMap(({ list }) => list.filter((p) => p.s === seg.n && p.from === to).map((p) => ({ list, p })))[0]
    if (hasContent(gap)) warn('restored', seg.n, gap)
    if (title?.piece?.s === seg.n && !before && !after) {
      // The rest of a title line is the first text of the page.
      blocks.unshift({ key: `back:${seg.n}:${from}`, parent: null, type: 'text', pieces: [{ s: seg.n, from, to }], plan: null })
      return
    }
    // Next to the words it was cut from: the pieces grow together again.
    if (before) before.p.to = to
    else if (after) after.p.from = from
    else {
      const host = where[0]
      if (host) host.list.push({ s: seg.n, from, to })
      else blocks.push({ key: `back:${seg.n}:${from}`, parent: null, type: 'text', pieces: [{ s: seg.n, from, to }], plan: null })
    }
  }

  for (const seg of segments)
    if (seg.check && !isOmitted.has(seg.n)) warn(seg.check, seg.n, seg.text)
  for (const u of plan.uncertain) if (byN.has(u.s)) warn('unsure', u.s, u.note)

  return {
    title: title?.piece ?? null,
    suggestedTitle: plan.suggestedTitle?.trim().slice(0, 120) || null,
    blocks: blocks.filter((b) => b.type === 'divider' || b.pieces.length || b.rows || b.figureId || hasChildren(blocks, b.key)),
    figures,
    takeaways: plan.takeaways.slice(0, 5).flatMap((p) => quoteOf(p) ?? []),
    omitted,
    inFigures: [...inFigure].sort((a, b) => a - b),
    warnings,
  }
}

const boxArea = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0)

const hasChildren = (blocks: readonly CheckedBlock[], key: string) => blocks.some((b) => b.parent === key)

/** Index of the last block holding a segment that `isBefore` accepts, or -1. */
function lastBlockBefore(blocks: readonly CheckedBlock[], byN: ReadonlyMap<number, Segment>, isBefore: (seg: Segment) => boolean): number {
  let best = -1
  let bestN = -1
  blocks.forEach((b, i) => {
    for (const p of [...b.pieces, ...(b.rows ?? []).flatMap((r) => r.flatMap((c) => c.pieces))]) {
      const seg = byN.get(p.s)
      if (seg && isBefore(seg) && seg.n >= bestN) {
        best = i
        bestN = seg.n
      }
    }
  })
  return best
}
