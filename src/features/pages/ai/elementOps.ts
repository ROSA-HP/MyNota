import type { ElementOp } from '@/ai/schemas/pageElement'
import type { PageJsonContent } from '@/lib/database.types'
import { toHex } from '../build/segments'
import { nearestHighlight } from '../build/richText'
import { hasContent, wordsOf } from '../build/words'
import { chartFromMatrix, readChart, type ChartData } from '../chart/chartData'
import { extractTableMatrix } from '../editor/TableNodes'
import { cropSchema, NO_EXTRAS, toRotation, type ImageExtras } from '../media/mediaTypes'
import { deleteLine, eachCell, insertLine, mergeCells, moveLine, paragraphOf, readGrid, sortRows, splitCell, splitColumn, transpose, writeGrid, type Grid } from './tableGrid'

/**
 * Applies what the model proposed to a copy of the element. Nothing is trusted: places have to
 * exist, and words have to come from the element, its source or the student's own request.
 */

export interface ElementState {
  /** The table, chart or image node. */
  node: PageJsonContent
  extras: ImageExtras
  /** New blocks that go below it: a chart of its numbers, an explanation. */
  after: PageJsonContent[]
}

export type RejectReason = 'invented' | 'place' | 'merged' | 'unknown'
export interface Rejected {
  op: string
  reason: RejectReason
  detail?: string
}

export interface OpContext {
  /** Everything the model may quote: source text, the page around it, the request. */
  sourceText: string
  explanationTitle: string
  /** Positions of the reply as fractions of the picture. */
  fraction?: (value: number, side: 'w' | 'h') => number
  newId?: () => string
}

const COLOR = /^[1-8]$/
const HUES: Array<[RegExp, string]> = [[/blue|blau|أزرق/i, '1'], [/orange|برتقالي/i, '2'], [/purple|violet|lila|violett|بنفسجي/i, '3'], [/lime|yellow-?green|hellgrün/i, '4'], [/pink|rosa|وردي/i, '5'], [/green|grün|أخضر/i, '6'], [/red|rot|coral|أحمر/i, '7'], [/yellow|gold|gelb|أصفر/i, '8']]
const chartColor = (raw: string): string | undefined => (COLOR.test(raw.trim()) ? raw.trim() : HUES.find(([re]) => re.test(raw))?.[1])

const FILL_WORDS: Record<string, string> = { red: '#fca5a5', orange: '#fdba74', yellow: '#fde047', lime: '#bef264', green: '#86efac', mint: '#99f6e4', teal: '#5eead4', blue: '#93c5fd', sky: '#7dd3fc', purple: '#c4b5fd', violet: '#c4b5fd', lavender: '#c4b5fd', pink: '#f9a8d4', coral: '#fda4af' }

/** Is every word of `text` in the material? */
export function isGrounded(text: string, material: ReadonlySet<string>): boolean {
  return wordsOf(text).every((w) => material.has(w))
}

export function applyOperations(
  start: ElementState,
  ops: readonly ElementOp[],
  ctx: OpContext,
): { state: ElementState; applied: number; rejected: Rejected[] } {
  const newId = ctx.newId ?? (() => crypto.randomUUID())
  const rejected: Rejected[] = []
  const state: ElementState = { node: start.node, extras: { ...start.extras, labels: [...start.extras.labels], covers: [...start.extras.covers] }, after: [...start.after] }
  let applied = 0
  const material = new Set(wordsOf(`${ctx.sourceText} ${wordsIn(start)}`))
  const attrs = (): Record<string, unknown> => state.node.attrs ?? {}
  const setAttrs = (patch: Record<string, unknown>) => {
    state.node = { ...state.node, attrs: { ...attrs(), ...patch } }
  }

  const refuse = (op: ElementOp, reason: RejectReason, detail?: string) => rejected.push({ op: op.op, reason, ...(detail ? { detail } : {}) })
  const known = (op: ElementOp, ...texts: Array<string | null | undefined>): boolean => {
    const bad = texts.find((x) => x && !isGrounded(x, material))
    if (bad) refuse(op, 'invented', bad.slice(0, 120))
    return !bad
  }
  const grid = (op: ElementOp, next: Grid | null, reason: RejectReason = 'place') => {
    if (!next) return refuse(op, reason)
    state.node = writeGrid(state.node, next)
    applied += 1
  }
  const x = (v: number) => ctx.fraction?.(v, 'w') ?? v
  const y = (v: number) => ctx.fraction?.(v, 'h') ?? v
  const boxOf = (raw: readonly number[] | null | undefined) => {
    if (raw?.length !== 4) return null
    const [a = 0, b = 0, c = 0, d = 0] = [x(raw[0] ?? 0), y(raw[1] ?? 0), x(raw[2] ?? 0), y(raw[3] ?? 0)]
    const r = cropSchema.safeParse({ x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a), h: Math.abs(d - b) })
    return r.success && r.data.w > 0.01 && r.data.h > 0.01 ? r.data : null
  }
  const chart = (): ChartData => readChart(attrs().data)
  const setChart = (patch: Partial<ChartData>) => {
    setAttrs({ data: readChart({ ...chart(), ...patch }) })
    applied += 1
  }

  for (const op of ops) {
    if (op.op === 'explain') {
      // The one place where the model writes itself, so it is always marked as such.
      if (!op.text?.trim()) refuse(op, 'unknown')
      else {
        state.after.push({
          type: 'callout',
          attrs: { uid: newId(), variant: 'note', color: 'lavender', title: ctx.explanationTitle },
          content: op.text.trim().split(/\n{1,}/).filter((l) => l.trim()).map((line) => ({ type: 'paragraph', attrs: { uid: newId() }, content: [{ type: 'text', text: line.trim() }] })),
        })
        applied += 1
      }
      continue
    }

    if (state.node.type === 'table') {
      const g = readGrid(state.node)
      switch (op.op) {
        case 'add_row':
        case 'add_column':
          if (known(op, ...(op.values ?? []))) grid(op, insertLine(g, op.op === 'add_row' ? 'row' : 'col', op.index ?? (op.op === 'add_row' ? g.rows : g.cols), op.values ?? []))
          break
        case 'delete_row':
        case 'delete_column':
          grid(op, deleteLine(g, op.op === 'delete_row' ? 'row' : 'col', op.index ?? -1))
          break
        case 'move_row':
        case 'move_column':
          grid(op, moveLine(g, op.op === 'move_row' ? 'row' : 'col', op.from ?? -1, op.to ?? -1), 'merged')
          break
        case 'merge':
          grid(op, mergeCells(g, op.row ?? -1, op.col ?? -1, op.rowSpan ?? 1, op.colSpan ?? 1))
          break
        case 'split':
          grid(op, splitCell(g, op.row ?? -1, op.col ?? -1))
          break
        case 'set_header':
          grid(op, eachCell(g, op, (c) => ({ ...c, header: op.on ?? true })))
          break
        case 'set_align':
          grid(op, op.align ? eachCell(g, op, (c) => ({ ...c, attrs: { ...c.attrs, align: op.align } })) : null)
          break
        case 'set_fill': {
          const raw = (op.color ?? '').trim().toLowerCase()
          const none = !raw || raw === 'none'
          const hex = toHex(raw) ?? FILL_WORDS[Object.keys(FILL_WORDS).find((k) => raw.includes(k)) ?? '']
          const bg = none ? 'none' : hex ? nearestHighlight(hex) : null
          grid(op, bg ? eachCell(g, op, (c) => ({ ...c, attrs: { ...c.attrs, bg } })) : null, 'unknown')
          break
        }
        case 'sort':
          grid(op, sortRows(g, op.col ?? -1, op.descending ?? false), 'merged')
          break
        case 'transpose':
          grid(op, transpose(g))
          break
        case 'split_column':
          grid(op, splitColumn(g, op.col ?? -1, op.separator ?? ''))
          break
        case 'set_cell':
          if (known(op, op.text))
            grid(op, op.row != null && op.col != null ? eachCell(g, op, (c) => ({ ...c, content: paragraphOf(op.text?.trim() ?? '') })) : null)
          break
        case 'to_chart': {
          const data = chartFromMatrix(extractTableMatrix(state.node), op.type ?? 'bar')
          if (!data) refuse(op, 'place')
          else {
            const uid = attrs().uid
            state.after.push({ type: 'chart', attrs: { uid: newId(), data: { ...data, table: typeof uid === 'string' ? uid : null } } })
            applied += 1
          }
          break
        }
        default:
          refuse(op, 'unknown')
      }
      continue
    }

    if (state.node.type === 'chart' || (state.node.type === 'image' && op.op === 'set_data')) {
      switch (op.op) {
        case 'set_type':
          if (op.type) setChart({ type: op.type })
          else refuse(op, 'unknown')
          break
        case 'set_title':
          if (known(op, op.title ?? op.text)) setChart({ title: op.title ?? op.text ?? '' })
          break
        case 'set_axis_labels':
          if (known(op, op.xLabel, op.yLabel)) setChart({ xLabel: op.xLabel ?? chart().xLabel, yLabel: op.yLabel ?? chart().yLabel })
          break
        case 'set_data': {
          const series = op.series ?? []
          const categories = op.categories ?? []
          if (!series.length || !categories.length) {
            refuse(op, 'unknown')
            break
          }
          const numbers = series.flatMap((s) => s.values).filter((v): v is number => v !== null)
          // A value that is printed nowhere can only be an estimate, whatever the model calls it.
          const estimated = op.origin === 'estimated' || !numbers.every((v) => isGrounded(String(v), material))
          // Names have to be printed; the numbers of an axis may be read off it.
          if (!known(op, ...series.map((s) => s.name), ...categories.filter((c) => !estimated || !/^[-\d.,\s]+$/.test(c)))) break
          const data = {
            ...(state.node.type === 'chart' ? chart() : readChart(null)),
            ...(state.node.type === 'image' ? { title: '', xLabel: '', yLabel: '', type: op.type ?? 'scatter' } : op.type ? { type: op.type } : {}),
            categories,
            series,
            origin: estimated ? ('estimated' as const) : (op.origin ?? ('manual' as const)),
            confirmed: false,
            table: null,
          }
          if (state.node.type === 'chart') setChart(data)
          else {
            state.after.push({ type: 'chart', attrs: { uid: newId(), data: readChart(data) } })
            applied += 1
          }
          break
        }
        case 'set_colors': {
          const colors = (op.colors ?? []).map(chartColor)
          if (!colors.length || colors.some((c) => !c)) refuse(op, 'unknown')
          else setChart({ series: chart().series.map((s, i) => ({ ...s, ...(colors[i] ? { color: colors[i] } : {}) })) })
          break
        }
        default:
          refuse(op, 'unknown')
      }
      continue
    }

    if (state.node.type === 'image') {
      switch (op.op) {
        case 'set_crop': {
          const crop = boxOf(op.box)
          if (!crop) refuse(op, 'place')
          else {
            setAttrs({ crop })
            applied += 1
          }
          break
        }
        case 'rotate':
          setAttrs({ rot: toRotation((Number(attrs().rot) || 0) + (op.degrees ?? 90)) })
          applied += 1
          break
        case 'set_caption':
        case 'set_alt':
          if (known(op, op.text)) {
            setAttrs({ [op.op === 'set_alt' ? 'alt' : 'caption']: (op.text ?? '').slice(0, 500) })
            applied += 1
          }
          break
        case 'add_label': {
          const px = x(op.x ?? NaN)
          const py = y(op.y ?? NaN)
          if (!(px >= 0 && px <= 1 && py >= 0 && py <= 1) || !hasContent(op.text ?? '') || state.extras.labels.length >= 40) refuse(op, 'place')
          else if (known(op, op.text)) {
            state.extras.labels.push({ id: newId(), x: px, y: py, style: 'pin', text: (op.text ?? '').trim().slice(0, 120), tx: Math.min(1.3, px + 0.12), ty: Math.max(-0.2, py - 0.08), color: 'palette', size: 'normal' })
            applied += 1
          }
          break
        }
        case 'move_label': {
          const i = state.extras.labels.findIndex((l) => l.id === op.id)
          const l = state.extras.labels[i]
          const px = x(op.x ?? NaN)
          const py = y(op.y ?? NaN)
          if (!l || !(px >= 0 && px <= 1 && py >= 0 && py <= 1)) refuse(op, 'place')
          else {
            state.extras.labels[i] = { ...l, x: px, y: py, tx: l.tx + px - l.x, ty: l.ty + py - l.y }
            applied += 1
          }
          break
        }
        case 'add_cover': {
          const b = boxOf(op.box)
          if (!b || state.extras.covers.length >= 60) refuse(op, 'place')
          else {
            state.extras.covers.push({ id: newId(), shape: 'rect', ...b, fill: 'solid', opacity: 1 })
            applied += 1
          }
          break
        }
        case 'move_cover': {
          const i = state.extras.covers.findIndex((c) => c.id === op.id)
          const c = state.extras.covers[i]
          const b = boxOf(op.box)
          if (!c || !b) refuse(op, 'place')
          else {
            state.extras.covers[i] = { ...c, ...b }
            applied += 1
          }
          break
        }
        default:
          refuse(op, 'unknown')
      }
      continue
    }
    refuse(op, 'unknown')
  }
  return { state, applied, rejected }
}

/** All words that are on the element already. */
export function wordsIn({ node, extras }: Pick<ElementState, 'node' | 'extras'>): string {
  const out: string[] = []
  const walk = (n: PageJsonContent) => {
    if (n.text) out.push(n.text)
    for (const k of ['latex', 'src', 'caption', 'alt', 'label', 'title']) if (typeof n.attrs?.[k] === 'string') out.push(String(n.attrs[k]))
    if (n.type === 'chart') out.push(JSON.stringify(readChart(n.attrs?.data)))
    n.content?.forEach(walk)
    out.push(' ')
  }
  walk(node)
  out.push(...extras.labels.map((l) => l.text), ...extras.covers.map((c) => c.note ?? ''))
  return out.join(' ')
}

export const emptyState = (node: PageJsonContent, extras: ImageExtras = NO_EXTRAS): ElementState => ({ node, extras, after: [] })
