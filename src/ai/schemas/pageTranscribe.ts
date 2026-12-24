import { z } from 'zod'

/** Reply of prompts/pageTranscribe.v1.ts: a scan or photo as numbered segments. */

export const SEGMENT_KINDS = [
  'title',
  'heading',
  'text',
  'bullet',
  'number',
  'table_cell',
  'equation',
  'caption',
  'figure_label',
  'page_furniture',
] as const
export type SegmentKind = (typeof SEGMENT_KINDS)[number]

export const SEGMENT_SIZES = ['xl', 'l', 'm', 's'] as const
export type SegmentSize = (typeof SEGMENT_SIZES)[number]

const box = z.array(z.number())

export const TranscribeBaseSchema = z.object({
  segments: z.array(
    z.object({
      n: z.number().int(),
      text: z.string(),
      kind: z.enum(SEGMENT_KINDS),
      page: z.number().int(),
      indent: z.number().int().nullish(),
      size: z.enum(SEGMENT_SIZES).nullish(),
      emphasis: z
        .array(z.object({ q: z.string(), style: z.string(), color: z.string().nullish() }))
        .nullish(),
      latex: z.string().nullish(),
      table: z.string().nullish(),
      row: z.number().int().nullish(),
      col: z.number().int().nullish(),
      rowSpan: z.number().int().nullish(),
      colSpan: z.number().int().nullish(),
      header: z.boolean().nullish(),
      fill: z.string().nullish(),
      figure: z.string().nullish(),
      box: box.nullish(),
    }),
  ),
  figures: z.array(
    z.object({
      id: z.string(),
      page: z.number().int(),
      kind: z.string(),
      box,
      labels: z.array(z.object({ s: z.number().int(), box })).nullish(),
    }),
  ),
  unreadable: z.array(z.number().int()),
})
export type TranscribeReply = z.infer<typeof TranscribeBaseSchema>

function tidy(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw
  const r = raw as Record<string, unknown>
  const segments = Array.isArray(r.segments)
    ? r.segments.map((s: unknown, i) => {
        if (typeof s !== 'object' || s === null) return s
        const seg = s as Record<string, unknown>
        return {
          ...seg,
          n: typeof seg.n === 'number' ? seg.n : typeof seg.id === 'number' ? seg.id : i + 1,
          text: typeof seg.text === 'string' ? seg.text : '',
          kind: (SEGMENT_KINDS as readonly unknown[]).includes(seg.kind) ? seg.kind : 'text',
          size: (SEGMENT_SIZES as readonly unknown[]).includes(seg.size) ? seg.size : null,
          table: seg.table == null ? null : String(seg.table),
        }
      })
    : r.segments
  return {
    ...r,
    segments,
    figures: Array.isArray(r.figures) ? r.figures : [],
    unreadable: Array.isArray(r.unreadable)
      ? r.unreadable.filter((n) => typeof n === 'number')
      : [],
  }
}

export const TranscribeSchema: z.ZodType<TranscribeReply> = z.preprocess(
  tidy,
  TranscribeBaseSchema.superRefine((reply, ctx) => {
    if (!reply.segments.length && !reply.figures.length)
      ctx.addIssue({ code: 'custom', path: ['segments'], message: 'No segments.' })
  }),
) as z.ZodType<TranscribeReply>
