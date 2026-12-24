import { z } from 'zod'

/** The reply to "Ask AI" about one table, chart or picture. Every operation is checked again on use. */

export const TABLE_OPS = [
  'add_row', 'add_column', 'delete_row', 'delete_column', 'move_row', 'move_column', 'merge', 'split',
  'set_header', 'set_align', 'set_fill', 'sort', 'transpose', 'split_column', 'set_cell', 'to_chart',
] as const
export const CHART_OPS = ['set_type', 'set_title', 'set_axis_labels', 'set_data', 'set_colors'] as const
export const IMAGE_OPS = ['set_crop', 'rotate', 'set_caption', 'set_alt', 'add_label', 'move_label', 'add_cover', 'move_cover'] as const
const OPS = [...TABLE_OPS, ...CHART_OPS, ...IMAGE_OPS, 'explain'] as const
export type ElementOpName = (typeof OPS)[number]

const n = z.number().finite().nullish()
const s = z.string().max(4000).nullish()

const op = z.object({
  op: z.enum(OPS),
  row: n,
  col: n,
  index: n,
  from: n,
  to: n,
  rowSpan: n,
  colSpan: n,
  values: z.array(z.string().max(2000)).max(60).nullish(),
  text: s,
  on: z.boolean().nullish(),
  align: z.enum(['start', 'center', 'end']).nullish(),
  color: s,
  descending: z.boolean().nullish(),
  separator: s,
  type: z.enum(['bar', 'line', 'scatter', 'pie', 'histogram']).nullish(),
  title: s,
  xLabel: s,
  yLabel: s,
  categories: z.array(z.string().max(200)).max(60).nullish(),
  series: z
    .array(z.object({ name: z.string().max(200), values: z.array(z.number().finite().nullable()).max(60) }))
    .max(8)
    .nullish(),
  origin: z.enum(['printed', 'table', 'estimated', 'manual']).nullish(),
  colors: z.array(z.string().max(40)).max(8).nullish(),
  id: s,
  x: n,
  y: n,
  box: z.array(z.number().finite()).max(4).nullish(),
  degrees: n,
})
export type ElementOp = z.infer<typeof op>

export const ElementReplySchema = z.object({
  operations: z.array(op).max(60),
  question: z.string().max(500).nullable(),
  note: z.string().max(500),
})
export type ElementReply = z.infer<typeof ElementReplySchema>

/** Which fields each operation uses. Rows and columns are counted from 0. */
export const OP_FIELDS = `Rows and columns are counted from 0; the header is row 0. Every operation is an object with "op" and:
add_row: index, values (one per column) · add_column: index, values (one per row, header first)
delete_row, delete_column: index · move_row, move_column: from, to
merge: row, col, rowSpan, colSpan · split: row, col
set_header: row or col, on · set_align: row and/or col, align (start, center, end) · set_fill: row and/or col, color
sort: col, descending · transpose · split_column: col, separator · set_cell: row, col, text · to_chart: type
set_type: type · set_title: title · set_axis_labels: xLabel, yLabel · set_data: categories, series [{name, values}], origin · set_colors: colors
set_crop: box · rotate: degrees (90, 180 or 270 clockwise) · set_caption, set_alt: text
add_label: x, y, text · move_label: id, x, y · add_cover: box · move_cover: id, box
explain: text`
