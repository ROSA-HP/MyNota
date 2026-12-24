import katex from 'katex'
import 'katex/contrib/mhchem'
import { fixLatex } from '@/ai/pipeline/formulas'
import type { PlanVariant } from '@/ai/schemas/pageOrganise'
import type { PageJsonContent } from '@/lib/database.types'
import { parseNumber, type ChartData } from '../chart/chartData'
import { addMark, inlineNodes, nearestHighlight, richOf, sliceRich, trimRich, type Edit, type Rich } from './richText'
import { NUMBERED } from './segments'
import type { BuildSettings, BuildWarning, Segment } from './types'
import { findQuote, type CheckedBlock, type CheckedFigure, type CheckedPlan, type Piece } from './verify'
import { hasContent, missingWords, sameDigits, wordsOf } from './words'

/**
 * Builds the page from a checked plan: every word is copied from the segments. The only words
 * that code adds are "Ex1:", the letters of unlabelled options and the titles "Answer" and
 * "Key takeaways".
 */

export interface AssembleStrings {
  answer: string
  takeaways: string
  untitled: string
}

/** The cropped picture of a figure, once it exists. */
export interface FigureCrop {
  mediaId: string
  nw: number
  nh: number
}

export interface PlacedFigure {
  uid: string
  figure: CheckedFigure
}

export interface AssembledPage {
  title: string
  doc: PageJsonContent
  /** Block uid → the segments it was copied from. */
  sources: Record<string, number[]>
  figures: PlacedFigure[]
  warnings: BuildWarning[]
}

/** Definition and key: mint; example: sky; warning: coral; note: yellow; formula: lavender. */
const CALLOUT: Record<PlanVariant, { variant: string; color: string }> = {
  definition: { variant: 'definition', color: 'mint' },
  key: { variant: 'key', color: 'mint' },
  example: { variant: 'example', color: 'sky' },
  warning: { variant: 'warning', color: 'coral' },
  note: { variant: 'note', color: 'yellow' },
  tip: { variant: 'tip', color: 'lime' },
  formula: { variant: 'formula', color: 'lavender' },
}

/** LaTeX the page can draw, or null. */
export function validLatex(raw: string): string | null {
  const latex = fixLatex(raw).replace(/^\s*(?:\$\$?|\\\(|\\\[)|(?:\$\$?|\\\)|\\\])\s*$/g, '').trim()
  if (!latex || latex.length > 2000) return null
  try {
    katex.renderToString(latex, { throwOnError: true, strict: 'ignore', trust: false })
    return latex
  } catch {
    return null
  }
}

const isHeading = (type: string) => /^h[1-4]$/.test(type)
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const OPTION_LABEL = /^\(?\s*(?:[\p{L}]|[ivx]{1,4}|[\d٠-٩]{1,2})\s*[).\-:]/iu

export function assemblePage(input: {
  plan: CheckedPlan
  segments: readonly Segment[]
  settings: BuildSettings
  strings: AssembleStrings
  crops?: ReadonlyMap<string, FigureCrop>
  newId?: () => string
  /** Questions already on the page we add to. */
  firstQuestion?: number
}): AssembledPage {
  const { plan, segments, settings, strings, crops = new Map<string, FigureCrop>() } = input
  const newId = input.newId ?? (() => crypto.randomUUID())
  const byN = new Map(segments.map((s) => [s.n, s]))
  const warnings: BuildWarning[] = [...plan.warnings]
  const sources: Record<string, number[]> = {}
  const figures: PlacedFigure[] = []
  let question = input.firstQuestion ?? 1

  const quote = (pieces: readonly Piece[]) => {
    const text = richOf(pieces, byN).text
    return text.length > 90 ? `${text.slice(0, 88)}…` : text
  }
  const warn = (code: BuildWarning['code'], uid: string, pieces: readonly Piece[], detail?: string) =>
    warnings.push({ code, uid, ...(pieces[0] ? { s: pieces[0].s } : {}), detail: detail ?? quote(pieces) })

  const id = (pieces: readonly Piece[] = []) => {
    const uid = newId()
    if (pieces.length) sources[uid] = [...new Set(pieces.map((p) => p.s))]
    return uid
  }

  const children = new Map<string | null, CheckedBlock[]>()
  for (const b of plan.blocks) children.set(b.parent, [...(children.get(b.parent) ?? []), b])
  const kids = (b: CheckedBlock) => children.get(b.key) ?? []

  /** One line of text with its equations, card and gaps. */
  function line(b: CheckedBlock, uid: string, rich: Rich): { content: PageJsonContent[]; attrs: Record<string, unknown> } {
    const edits: Edit[] = []
    const attrs: Record<string, unknown> = {}
    const free = (from: number, to: number) => !edits.some((e) => from < e.to && e.from < to)
    const p = b.plan

    for (const q of p?.mark ?? []) {
      const at = findQuote(rich.text, q)
      if (at) addMark(rich, at[0], at[1], `highlight:${p?.variant === 'warning' ? 'coral' : 'yellow'}`)
    }

    for (const m of p?.math ?? []) {
      let at = findQuote(rich.text, m.q)
      while (at && !free(at[0], at[1])) at = findQuote(rich.text, m.q, at[0] + 1)
      if (!at) continue
      const src = rich.text.slice(at[0], at[1])
      const latex = validLatex(m.latex)
      if (!latex) warn('badLatex', uid, b.pieces, src)
      else if (!sameDigits(latex, src)) warn('mathDiffers', uid, b.pieces, src)
      else edits.push({ from: at[0], to: at[1], node: { type: 'mathInline', attrs: { latex, src } } })
    }

    const card = settings.cards ? p?.card : null
    if (card?.list) {
      if (kids(b).length && hasContent(rich.text)) edits.push({ from: rich.text.length, to: rich.text.length, text: ' >>' })
    } else if (card) {
      const front = findQuote(rich.text, card.front)
      const back = front && card.back ? findQuote(rich.text, card.back, front[1]) : null
      const sep = front && back ? rich.text.slice(front[1], back[0]) : ''
      if (front && back && sep && !hasContent(sep) && free(front[1], back[0])) {
        edits.push({ from: front[1], to: back[0], text: card.direction === 'both' ? ' :: ' : ' >> ' })
        attrs.cardSep = sep
      } else warn('badCard', uid, b.pieces, card.front)
    }

    const gaps: Array<[number, number]> = []
    if (settings.cards)
      for (const q of p?.gaps ?? []) {
        const at = findQuote(rich.text, q)
        if (!at || gaps.length >= 2) continue
        const word = rich.text.slice(at[0], at[1])
        // Hiding everything asks nothing, and gaps cannot stand in each other.
        const whole = wordsOf(word).length >= wordsOf(rich.text).length
        const cuts = edits.some((e) => (e.node ? (e.from < at[0] && at[0] < e.to) || (e.from < at[1] && at[1] < e.to) : e.from < at[1] && at[0] < e.to))
        const nested = gaps.some(([a, z]) => a < at[1] && at[0] < z)
        if (whole || cuts || nested || /[{}]/.test(word)) continue
        edits.push({ from: at[0], to: at[0], text: '{{' }, { from: at[1], to: at[1], text: '}}' })
        gaps.push(at)
      }
    return { content: inlineNodes(rich, edits), attrs }
  }

  const paragraph = (b: CheckedBlock, rich = richOf(b.pieces, byN), more: Record<string, unknown> = {}): PageJsonContent => {
    const uid = id(b.pieces)
    const { content, attrs } = line(b, uid, rich)
    return { type: 'paragraph', attrs: { uid, ...attrs, ...more }, ...(content.length ? { content } : {}) }
  }
  const plainParagraph = (pieces: readonly Piece[], more: Record<string, unknown> = {}): PageJsonContent => {
    const content = inlineNodes(richOf(pieces, byN))
    return { type: 'paragraph', attrs: { uid: id(pieces), ...more }, ...(content.length ? { content } : {}) }
  }

  function renderQuestion(b: CheckedBlock): PageJsonContent[] {
    let rich = richOf(b.pieces, byN)
    const label = b.plan?.label ? findQuote(rich.text, b.plan.label) : null
    const own = label && !hasContent(rich.text.slice(0, label[0])) ? label[1] : (NUMBERED.exec(rich.text)?.[0].length ?? 0)
    const srcLabel = rich.text.slice(0, own).trim()
    const uid = id(b.pieces)
    let head: PageJsonContent[]
    if (settings.keepNumbers && srcLabel) head = [{ type: 'text', text: srcLabel, marks: [{ type: 'bold' }] }, { type: 'text', text: ' ' }]
    else head = [{ type: 'text', text: `Ex${question}:`, marks: [{ type: 'bold' }] }, { type: 'text', text: ' ' }]
    question += 1
    rich = trimRich(sliceRich(rich, own))
    const { content, attrs } = line(b, uid, rich)
    const out: PageJsonContent[] = [
      { type: 'paragraph', attrs: { uid, ...attrs, srcLabel }, content: [...head, ...content] },
    ]
    let option = 0
    const rest: CheckedBlock[] = []
    for (const child of kids(b)) {
      if (child.type !== 'option') {
        rest.push(child)
        continue
      }
      const text = richOf(child.pieces, byN)
      const node = paragraph(child, text)
      if (!OPTION_LABEL.test(text.text))
        node.content = [{ type: 'text', text: `${LETTERS[option] ?? option + 1}) ` }, ...(node.content ?? [])]
      option += 1
      out.push(node, ...render(kids(child), false))
    }
    return [...out, ...render(rest, false)]
  }

  function renderAnswer(b: CheckedBlock): PageJsonContent {
    const own = b.pieces.length ? [paragraph(b)] : []
    const inner = [...own, ...render(kids(b), false)]
    return {
      type: 'details',
      attrs: { uid: id(b.pieces), open: false },
      content: [
        { type: 'detailsSummary', content: [{ type: 'text', text: strings.answer }] },
        { type: 'detailsContent', content: inner.length ? inner : [{ type: 'paragraph', attrs: { uid: id() } }] },
      ],
    }
  }

  function renderEquation(b: CheckedBlock): PageJsonContent {
    const src = richOf(b.pieces, byN).text
    const raw = b.plan?.latex ?? b.plan?.math?.[0]?.latex ?? byN.get(b.pieces[0]?.s ?? 0)?.latex
    const latex = raw ? validLatex(raw) : null
    if (latex && sameDigits(latex, src)) return { type: 'mathBlock', attrs: { uid: id(b.pieces), latex, src } }
    const node = plainParagraph(b.pieces)
    warn(latex ? 'mathDiffers' : 'badLatex', String(node.attrs?.uid), b.pieces, src)
    return node
  }

  function renderTable(b: CheckedBlock): PageJsonContent[] {
    const rows = b.rows ?? []
    const headerRows = Math.max(0, Math.min(rows.length, b.plan?.headerRows ?? 1))
    const uid = id([...b.pieces, ...rows.flatMap((r) => r.flatMap((c) => c.pieces))])
    // Lay the cells on a grid, so that spans can neither overlap nor leave holes.
    const grid: boolean[][] = rows.map(() => [])
    const placed = rows.map((row, r) => {
      let col = 0
      return row.map((cell) => {
        const taken = grid[r] ?? []
        while (taken[col]) col += 1
        const seg = cell.pieces.length === 1 ? byN.get(cell.pieces[0]?.s ?? 0) : undefined
        const rowSpan = Math.min(Math.max(cell.rowSpan, seg?.rowSpan ?? 1), rows.length - r)
        let colSpan = Math.max(cell.colSpan, seg?.colSpan ?? 1)
        for (let c = 1; c < colSpan; c += 1) if (taken[col + c]) colSpan = c
        for (let i = 0; i < rowSpan; i += 1) for (let c = 0; c < colSpan; c += 1) (grid[r + i] ?? [])[col + c] = true
        const at = { cell, col, rowSpan, colSpan, seg }
        col += colSpan
        return at
      })
    })
    const width = Math.max(1, ...grid.map((r) => r.length))
    let uneven = false
    const content = placed.map((row, r): PageJsonContent => {
      const cells = row.map(({ cell, col, rowSpan, colSpan, seg }) => ({
        col,
        node: {
          type: r < headerRows || seg?.header ? 'tableHeader' : 'tableCell',
          attrs: {
            colspan: colSpan,
            rowspan: rowSpan,
            ...(seg?.fill ? { bg: nearestHighlight(seg.fill) } : {}),
            ...(seg?.align ? { align: seg.align } : {}),
          },
          content: [plainParagraph(cell.pieces)],
        } satisfies PageJsonContent,
      }))
      for (let col = 0; col < width; col += 1)
        if (!grid[r]?.[col]) {
          uneven = true
          cells.push({ col, node: { type: r < headerRows ? 'tableHeader' : 'tableCell', attrs: { colspan: 1, rowspan: 1 }, content: [{ type: 'paragraph', attrs: { uid: id() } }] } })
        }
      return { type: 'tableRow', attrs: { uid: id() }, content: cells.sort((a, c) => a.col - c.col).map((c) => c.node) }
    })
    if (uneven) warn('tableShape', uid, [...b.pieces, ...(rows[0]?.[0]?.pieces ?? [])])
    const before = b.pieces.length ? [plainParagraph(b.pieces)] : []
    // A row whose cells are all covered from above has none of its own, which a table cannot hold.
    return [...before, { type: 'table', attrs: { uid, style: 'grid' }, content: content.filter((r) => r.content?.length) }]
  }

  function renderFigure(b: CheckedBlock): PageJsonContent[] {
    const figure = plan.figures.find((f) => f.id === b.figureId)
    const crop = figure ? crops.get(figure.id) : undefined
    if (!figure || !crop) return figure?.caption.length ? [plainParagraph(figure.caption)] : []
    const labels = figure.printedLabels.flatMap((l) => l.piece ?? [])
    const uid = id([...figure.caption, ...labels])
    figures.push({ uid, figure })
    const out: PageJsonContent[] = [
      {
        type: 'image',
        attrs: { uid, mediaId: crop.mediaId, nw: crop.nw, nh: crop.nh, status: 'ready', w: crop.nw / crop.nh > 1.4 ? 80 : 60, caption: richOf(figure.caption, byN).text },
      },
    ]
    const chart = figure.chart ? chartOf(figure) : null
    if (figure.chart && !chart) warn('badFigure', uid, figure.caption, figure.id)
    if (chart) out.push({ type: 'chart', attrs: { uid: id(), data: chart } })
    return out
  }

  function chartOf(figure: CheckedFigure): ChartData | null {
    const c = figure.chart
    if (!c) return null
    const say = (p: Piece | null) => (p ? richOf([p], byN).text : '')
    const series = c.series.map((s) => ({ name: say(s.name), values: s.values.map((v) => parseNumber(say(v))) }))
    if (series.some((s) => s.values.some((v) => v === null))) return null
    return {
      type: c.chartType,
      title: say(c.title),
      xLabel: say(c.xLabel),
      yLabel: say(c.yLabel),
      categories: c.categories.map(say),
      series,
      origin: 'printed',
      confirmed: false,
      table: null,
    }
  }

  function renderCallout(b: CheckedBlock): PageJsonContent {
    const { variant, color } = CALLOUT[b.plan?.variant ?? 'note']
    const own = b.pieces.length ? [paragraph(b)] : []
    const inner = [...own, ...render(kids(b), false)]
    return {
      type: 'callout',
      attrs: { uid: id(b.pieces), variant, color },
      content: inner.length ? inner : [{ type: 'paragraph', attrs: { uid: id() } }],
    }
  }

  function renderFlow(b: CheckedBlock): PageJsonContent {
    return {
      type: 'flowChain',
      attrs: { uid: id(b.pieces) },
      content: b.pieces.map((p) => {
        // Arrows between the steps are drawn by the chain itself.
        const rich = trimRich(richOf([p], byN))
        const lead = /^[\s→⇒➔>⟶-]*/u.exec(rich.text)?.[0].length ?? 0
        const tail = /[\s→⇒➔>⟶-]*$/u.exec(rich.text)?.[0].length ?? 0
        const content = inlineNodes(sliceRich(rich, lead, Math.max(lead, rich.text.length - tail)))
        return { type: 'flowStep', ...(content.length ? { content } : {}) }
      }),
    }
  }

  function listItem(b: CheckedBlock): PageJsonContent {
    let rich = richOf(b.pieces, byN)
    if (b.type === 'number') {
      const n = NUMBERED.exec(rich.text)?.[0].length ?? 0
      rich = trimRich(sliceRich(rich, n))
    }
    const box = b.type === 'todo' ? /^\[( |x|X)\]\s*/.exec(rich.text) : null
    if (box) rich = sliceRich(rich, box[0].length)
    const checked = Boolean(box?.[1]?.trim())
    const content = [paragraph(b, rich), ...render(kids(b), false)]
    return { type: b.type === 'todo' ? 'taskItem' : 'listItem', attrs: { uid: newId(), ...(b.type === 'todo' ? { checked } : {}) }, content }
  }

  /** The number a line starts with, so that a list goes on counting like the source. */
  const numberOf = (b: CheckedBlock): number | null => {
    const text = richOf(b.pieces, byN).text
    const own = NUMBERED.exec(text)?.[0]
    return own ? parseNumber(own.replace(/^\D+/, '')) : null
  }

  function render(blocks: readonly CheckedBlock[], top: boolean): PageJsonContent[] {
    const out: PageJsonContent[] = []
    let list: { type: string; node: PageJsonContent; next: number } | null = null
    for (const b of blocks) {
      const listType = b.type === 'bullet' ? 'bulletList' : b.type === 'number' ? 'orderedList' : b.type === 'todo' ? 'taskList' : null
      if (listType) {
        const n = b.type === 'number' ? numberOf(b) : null
        if (!list || list.type !== listType || (n !== null && n !== list.next)) {
          const start: number = n ?? 1
          const node: PageJsonContent = { type: listType, attrs: { uid: newId(), ...(b.type === 'number' && start !== 1 ? { start } : {}) }, content: [] }
          list = { type: listType, node, next: start }
          out.push(node)
        }
        list.node.content?.push(listItem(b))
        list.next += 1
        continue
      }
      list = null
      if (isHeading(b.type)) {
        const uid = id(b.pieces)
        const { content, attrs } = line(b, uid, richOf(b.pieces, byN))
        if (top) {
          out.push({ type: 'heading', attrs: { uid, level: headingLevel(Number(b.type[1])), ...attrs }, content })
          out.push(...render(kids(b), true))
        } else {
          // Inside a bullet or a box a heading would break the outline: it is a bold line there.
          out.push({ type: 'paragraph', attrs: { uid, ...attrs }, content: content.map((c) => (c.type === 'text' && !/^(\s*(>>|::)\s*|\{\{|\}\})$/.test(c.text ?? '') ? { ...c, marks: [...(c.marks ?? []).filter((m) => m.type !== 'bold'), { type: 'bold' }] } : c)) })
          out.push(...render(kids(b), false))
        }
        continue
      }
      switch (b.type) {
        case 'callout':
          out.push(renderCallout(b))
          break
        case 'quote':
          out.push({ type: 'blockquote', attrs: { uid: newId() }, content: [paragraph(b), ...render(kids(b), false)] })
          break
        case 'question':
          out.push(...renderQuestion(b))
          break
        case 'answer':
          out.push(renderAnswer(b))
          break
        case 'equation':
          out.push(renderEquation(b), ...render(kids(b), top))
          break
        case 'table':
          out.push(...renderTable(b), ...render(kids(b), top))
          break
        case 'flow':
          out.push(b.pieces.length > 1 ? renderFlow(b) : paragraph(b), ...render(kids(b), top))
          break
        case 'figure':
          out.push(...renderFigure(b), ...render(kids(b), top))
          break
        case 'divider':
          out.push({ type: 'horizontalRule' }, ...(b.pieces.length ? [paragraph(b)] : []))
          break
        default:
          if (b.pieces.length) out.push(paragraph(b))
          out.push(...render(kids(b), top))
      }
    }
    return out
  }

  let level = 0
  function headingLevel(wanted: number): number {
    // h1, h3 → h1, h2: a level is never skipped.
    level = Math.min(wanted, level + 1)
    return level
  }

  const body = render(children.get(null) ?? [], true)
  if (settings.takeaways && plan.takeaways.length)
    body.unshift({
      type: 'callout',
      attrs: { uid: newId(), variant: 'summary', color: 'pink', title: strings.takeaways },
      content: [{ type: 'bulletList', attrs: { uid: newId() }, content: plan.takeaways.map((p) => ({ type: 'listItem', attrs: { uid: newId() }, content: [plainParagraph([p])] })) }],
    })

  const title = plan.title ? richOf([plan.title], byN).text : ''
  const doc: PageJsonContent = { type: 'doc', content: body.length ? body : [{ type: 'paragraph', attrs: { uid: newId() } }] }

  // Warnings that name a segment can point to the block that holds it.
  const uidOf = new Map<number, string>()
  for (const [uid, list] of Object.entries(sources)) for (const s of list) if (!uidOf.has(s)) uidOf.set(s, uid)
  const located = warnings.map((w) => (w.uid || w.s === undefined ? w : { ...w, ...(uidOf.has(w.s) ? { uid: uidOf.get(w.s) } : {}) }))

  const missing = compareWithSource({ doc, title, segments, plan })
  if (missing.length) located.push({ code: 'missingWords', detail: missing.slice(0, 20).join(' · ') })

  return { title: (title || plan.suggestedTitle || strings.untitled).slice(0, 200), doc, sources, figures, warnings: located }
}

/** All words of a page, with those that cards, questions and equations keep in attributes. */
export function pageWords(node: PageJsonContent): string[] {
  const parts: string[] = []
  const walk = (n: PageJsonContent, ordinal?: number) => {
    const a = n.attrs ?? {}
    if (ordinal !== undefined) parts.push(` ${ordinal} `)
    if (typeof n.text === 'string') parts.push(n.text)
    if (n.type === 'mathInline' || n.type === 'mathBlock') parts.push(` ${typeof a.src === 'string' ? a.src : typeof a.latex === 'string' ? a.latex : ''} `)
    if (typeof a.srcLabel === 'string') parts.push(` ${a.srcLabel} `)
    if (n.type === 'image' && typeof a.caption === 'string') parts.push(` ${a.caption} `)
    if (a.checked === true) parts.push(' x ')
    const start: number | null = n.type === 'orderedList' ? Number(a.start ?? 1) : null
    for (const [i, child] of (n.content ?? []).entries()) walk(child, start === null ? undefined : start + i)
    if (n.type !== 'text' && n.type !== 'mathInline') parts.push(' \n ')
  }
  walk(node)
  return wordsOf(parts.join('').replace(/\{\{|\}\}/g, ''))
}

/** Words of the source that are nowhere on the page. Empty means: all source text is in the page. */
export function compareWithSource(input: {
  doc: PageJsonContent
  title: string
  segments: readonly Segment[]
  plan: Pick<CheckedPlan, 'omitted' | 'inFigures'>
}): string[] {
  const left = new Set([...input.plan.omitted.map((o) => o.s), ...input.plan.inFigures])
  const source = input.segments.filter((s) => !left.has(s.n)).flatMap((s) => wordsOf(s.text))
  return missingWords(source, [...wordsOf(input.title), ...pageWords(input.doc)])
}
