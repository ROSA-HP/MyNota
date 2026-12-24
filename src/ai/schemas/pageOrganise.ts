import { z } from 'zod'

/**
 * The layout plan for a page (prompts/pageOrganise.v1.ts). It holds no study text: every part
 * points to a numbered segment of the source, and code copies the words. What a schema cannot
 * check (that the pointers are right, that nothing is missing) is done in build/verify.ts.
 */

export const PlanPartSchema = z.object({
  s: z.number().int(),
  q: z.string().nullish(),
})
export type PlanPart = z.infer<typeof PlanPartSchema>

export const PLAN_BLOCK_TYPES = [
  'h1',
  'h2',
  'h3',
  'h4',
  'text',
  'bullet',
  'number',
  'todo',
  'quote',
  'callout',
  'question',
  'option',
  'answer',
  'equation',
  'table',
  'flow',
  'figure',
  'divider',
] as const
export type PlanBlockType = (typeof PLAN_BLOCK_TYPES)[number]

export const PLAN_VARIANTS = ['definition', 'note', 'warning', 'tip', 'example', 'key', 'formula'] as const
export type PlanVariant = (typeof PLAN_VARIANTS)[number]

const parts = z.array(PlanPartSchema)
const box = z.array(z.number())

const CellSchema = z.object({
  parts,
  rowSpan: z.number().int().nullish(),
  colSpan: z.number().int().nullish(),
})

const CardSchema = z.object({
  front: z.string(),
  back: z.string().nullish(),
  separator: z.string().nullish(),
  direction: z.enum(['forward', 'both']).nullish(),
  list: z.boolean().nullish(),
})

export const PlanBlockSchema = z.object({
  key: z.string(),
  parent: z.string().nullable(),
  type: z.enum(PLAN_BLOCK_TYPES),
  parts,
  variant: z.enum(PLAN_VARIANTS).nullish(),
  label: z.string().nullish(),
  latex: z.string().nullish(),
  math: z.array(z.object({ q: z.string(), latex: z.string() })).nullish(),
  rows: z.array(z.array(CellSchema)).nullish(),
  headerRows: z.number().int().nullish(),
  figureId: z.string().nullish(),
  card: CardSchema.nullish(),
  gaps: z.array(z.string()).nullish(),
  mark: z.array(z.string()).nullish(),
})
export type PlanBlock = z.infer<typeof PlanBlockSchema>

export const CHART_KINDS = ['bar', 'line', 'scatter', 'pie', 'histogram'] as const
export type ChartKind = (typeof CHART_KINDS)[number]

const PlanChartSchema = z.object({
  chartType: z.enum(CHART_KINDS),
  title: PlanPartSchema.nullish(),
  xLabel: PlanPartSchema.nullish(),
  yLabel: PlanPartSchema.nullish(),
  categories: parts,
  series: z.array(z.object({ name: PlanPartSchema.nullish(), values: parts })),
})

export const PlanFigureSchema = z.object({
  id: z.string(),
  page: z.number().int(),
  kind: z.string(),
  box,
  caption: parts.nullish(),
  printedLabels: z.array(z.object({ s: z.number().int(), q: z.string().nullish(), box })).nullish(),
  labels: z.array(z.object({ part: PlanPartSchema, x: z.number(), y: z.number() })).nullish(),
  chart: PlanChartSchema.nullish(),
})
export type PlanFigure = z.infer<typeof PlanFigureSchema>

export const OMIT_REASONS = ['page_number', 'running_header', 'running_footer', 'decoration'] as const
export type OmitReason = (typeof OMIT_REASONS)[number]

/** Sent to the provider. */
export const PagePlanBaseSchema = z.object({
  title: PlanPartSchema.nullable(),
  suggestedTitle: z.string().nullable(),
  blocks: z.array(PlanBlockSchema),
  figures: z.array(PlanFigureSchema),
  takeaways: parts,
  omitted: z.array(z.object({ s: z.number().int(), reason: z.enum(OMIT_REASONS) })),
  uncertain: z.array(z.object({ s: z.number().int(), note: z.string() })),
})
export type PagePlan = z.infer<typeof PagePlanBaseSchema>

type Raw = Record<string, unknown>
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const isPart = (v: unknown) => isObject(v) && typeof v.s === 'number'

/**
 * Forgives what does no harm, so a good plan is not thrown away for its form: a cell written as
 * a bare list of parts, a single part where a list belongs, a missing empty list, an unknown
 * block type (becomes text) or variant (becomes none).
 */
export function tidyPlan(raw: unknown): unknown {
  if (!isObject(raw)) return raw
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : isPart(v) ? [v] : [])
  const part = (v: unknown) => (typeof v === 'number' ? { s: v } : v)
  const partList = (v: unknown) => list(v).map(part)
  const cell = (v: unknown) =>
    isObject(v) && 'parts' in v
      ? { ...v, parts: partList(v.parts) }
      : { parts: partList(v) }
  const blocks = list(raw.blocks)
    .filter(isObject)
    .map((b, i) => ({
      ...b,
      key: typeof b.key === 'string' ? b.key : `auto${i}`,
      parent: typeof b.parent === 'string' ? b.parent : null,
      type: (PLAN_BLOCK_TYPES as readonly unknown[]).includes(b.type) ? b.type : 'text',
      variant: (PLAN_VARIANTS as readonly unknown[]).includes(b.variant) ? b.variant : null,
      parts: partList(b.parts),
      ...(Array.isArray(b.rows)
        ? { rows: b.rows.map((r) => (Array.isArray(r) ? r : isObject(r) ? list(r.cells) : []).map(cell)) }
        : {}),
    }))
  const figures = list(raw.figures)
    .filter(isObject)
    .map((f) => ({ ...f, kind: typeof f.kind === 'string' ? f.kind : 'figure', caption: partList(f.caption) }))
  return {
    title: isPart(raw.title) ? raw.title : null,
    suggestedTitle: typeof raw.suggestedTitle === 'string' ? raw.suggestedTitle : null,
    blocks,
    figures,
    takeaways: partList(raw.takeaways),
    omitted: list(raw.omitted).filter(
      (o) => isObject(o) && (OMIT_REASONS as readonly unknown[]).includes(o.reason),
    ),
    uncertain: list(raw.uncertain).filter((u) => isObject(u) && typeof u.note === 'string'),
  }
}

export const PagePlanSchema: z.ZodType<PagePlan> = z.preprocess(
  tidyPlan,
  PagePlanBaseSchema.superRefine((plan, ctx) => {
    if (!plan.blocks.length && !plan.title)
      ctx.addIssue({ code: 'custom', path: ['blocks'], message: 'No blocks. Place every segment.' })
  }),
) as z.ZodType<PagePlan>
