import { z } from 'zod'
import { mapLatinDigits } from '../build/words'

/** The data of a chart block. The picture is always drawn from it, so there is nothing else to save. */

export const CHART_TYPES = ['bar', 'line', 'scatter', 'pie', 'histogram'] as const
export type ChartType = (typeof CHART_TYPES)[number]
/** Where the numbers come from. `estimated` ones are marked as approximate until confirmed. */
export const CHART_ORIGINS = ['printed', 'table', 'estimated', 'manual'] as const
export type ChartOrigin = (typeof CHART_ORIGINS)[number]

export const MAX_CHART_ROWS = 60
export const MAX_CHART_SERIES = 8
const MAX_TEXT = 120

const text = z.string().transform((s) => s.slice(0, MAX_TEXT))
const value = z.number().finite().nullable()

export const chartDataSchema = z.object({
  type: z.enum(CHART_TYPES).catch('bar'),
  title: text.catch(''),
  xLabel: text.catch(''),
  yLabel: text.catch(''),
  /** Names on the x axis, slices of a pie, or the x values of points and lines. */
  categories: z.array(text).max(MAX_CHART_ROWS).catch([]),
  series: z
    .array(
      z.object({
        name: text.catch(''),
        values: z.array(value.catch(null)).max(MAX_CHART_ROWS).catch([]),
        color: z.string().max(16).optional().catch(undefined),
      }),
    )
    .max(MAX_CHART_SERIES)
    .catch([]),
  origin: z.enum(CHART_ORIGINS).catch('manual'),
  confirmed: z.boolean().catch(false),
  /** uid of the table this chart follows. */
  table: z.string().max(80).nullable().catch(null),
})
export type ChartData = z.infer<typeof chartDataSchema>

export const EMPTY_CHART: ChartData = {
  type: 'bar',
  title: '',
  xLabel: '',
  yLabel: '',
  categories: ['A', 'B', 'C'],
  series: [{ name: '', values: [3, 5, 2] }],
  origin: 'manual',
  confirmed: false,
  table: null,
}

/** Reads stored data; every series gets exactly one value per category. */
export function readChart(raw: unknown): ChartData {
  const data = chartDataSchema.safeParse(raw ?? {}).data
  if (!data) return EMPTY_CHART
  const rows = data.categories.length
  return {
    ...data,
    series: data.series.map((s) => ({ ...s, values: Array.from({ length: rows }, (_, i) => s.values[i] ?? null) })),
  }
}

/** "1,200", "3.5 kg", "45 %", "٣٫٥", "3,5" (German) → a number; anything else → null. */
export function parseNumber(raw: string): number | null {
  const s = mapLatinDigits(raw.normalize('NFKC')).replace(/٫/g, '.').replace(/٬/g, ',').replace(/[−–]/g, '-').trim()
  const m = /^[^\d-]{0,4}(-?\s*\d[\d.,\s']*)(?:[eE]([+-]?\d+))?/.exec(s)
  if (!m?.[1]) return null
  let n = m[1].replace(/[\s']/g, '').replace(/[.,]+$/, '')
  const dot = n.lastIndexOf('.')
  const comma = n.lastIndexOf(',')
  if (dot >= 0 && comma >= 0) n = dot > comma ? n.replace(/,/g, '') : n.replace(/\./g, '').replace(',', '.')
  else if (comma >= 0) n = /^-?\d{1,3}(,\d{3})+$/.test(n) ? n.replace(/,/g, '') : n.replace(',', '.')
  else if ((n.match(/\./g) ?? []).length > 1) n = n.replace(/\./g, '')
  const out = Number(m[2] ? `${n}e${m[2]}` : n)
  return Number.isFinite(out) ? out : null
}

/**
 * A chart from a table's cells: the first row names the series, the first column the categories.
 * Columns without a single number are left out. Null when there is nothing to draw.
 */
export function chartFromMatrix(matrix: readonly (readonly string[])[], type: ChartType = 'bar'): Omit<ChartData, 'table'> | null {
  const [head, ...rows] = matrix
  if (!head || !rows.length) return null
  const body = rows.filter((r) => r.some((c) => c.trim())).slice(0, MAX_CHART_ROWS)
  const series = head
    .map((name, col) => ({ name: name.trim(), col, values: body.map((r) => parseNumber(r[col] ?? '')) }))
    .filter((s) => s.col > 0 && s.values.some((v) => v !== null))
    .slice(0, MAX_CHART_SERIES)
  if (!series.length) return null
  return {
    type,
    title: '',
    xLabel: (head[0] ?? '').trim().slice(0, MAX_TEXT),
    yLabel: series.length === 1 ? (series[0]?.name ?? '').slice(0, MAX_TEXT) : '',
    categories: body.map((r) => (r[0] ?? '').trim().slice(0, MAX_TEXT)),
    series: series.map(({ name, values }) => ({ name: name.slice(0, MAX_TEXT), values })),
    origin: 'table',
    confirmed: false,
  }
}

/** The chart's data as table rows: for screen readers, Markdown, copying and the data editor. */
export function chartRows(data: ChartData): string[][] {
  return [
    [data.xLabel, ...data.series.map((s) => s.name)],
    ...data.categories.map((c, i) => [c, ...data.series.map((s) => (s.values[i] == null ? '' : String(s.values[i])))]),
  ]
}

export function chartText(data: ChartData): string {
  return [data.title, data.xLabel, data.yLabel, ...data.series.map((s) => s.name), ...data.categories].filter(Boolean).join(' ')
}
