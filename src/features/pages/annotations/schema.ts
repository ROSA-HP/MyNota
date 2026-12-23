import { z } from 'zod'

export const ANNOTATION_TYPES = [
  'arrow',
  'sticker',
  'note',
  'brace',
  'circle',
  'underline',
  'label',
  'ink',
] as const

export type AnnotationType = (typeof ANNOTATION_TYPES)[number]

export const ANCHOR_SIDES = ['top', 'right', 'bottom', 'left', 'auto'] as const
export type AnchorSide = (typeof ANCHOR_SIDES)[number]

export const ARROW_CURVES = ['auto', 'straight', 'elbow', 'loop'] as const
export type ArrowCurve = (typeof ARROW_CURVES)[number]

export const ARROW_DASHES = ['solid', 'dashed', 'dotted'] as const
export type ArrowDash = (typeof ARROW_DASHES)[number]

export const ARROW_HEADS = ['none', 'arrow', 'open', 'dot', 'bar'] as const
export type ArrowHead = (typeof ARROW_HEADS)[number]

export const INK_COLORS = [
  'palette',
  'ink-red',
  'ink-blue',
  'ink-green',
  'ink-purple',
  'ink-teal',
  'ink-orange',
  'ink-grey',
] as const

export const HIGHLIGHTER_COLORS = ['yellow', 'pink', 'mint', 'sky'] as const

export const strokeToolSchema = z.enum([
  'pen',
  'pencil',
  'marker',
  'highlighter',
  'line',
  'arrow',
  'rect',
  'ellipse',
  'triangle',
  'brace',
])
export type StrokeTool = z.infer<typeof strokeToolSchema>

export const strokeRecordSchema = z.object({
  id: z.string().min(1).max(64),
  tool: strokeToolSchema,
  color: z.string().min(1).max(32),
  size: z.number().min(0.5).max(80),
  /** Base64 delta-encoded integer point buffer (x,y in 0.1px, pressure 0..255). */
  pts: z.string(),
  t: z.number(),
})
export type StrokeRecord = z.infer<typeof strokeRecordSchema>

export const anchorSchema = z.object({
  /** `card`: a Board item, by its id in `uid`. */
  kind: z.enum(['block', 'cell', 'range', 'point', 'card']),
  uid: z.string().optional(),
  /** Optional relative position encoded as base64 Yjs RelativePosition. */
  rel: z.string().optional(),
  side: z.enum(ANCHOR_SIDES).default('auto'),
  /** Normalized or pixel offset relative to the anchored block/sheet. */
  dx: z.number().default(0),
  dy: z.number().default(0),
  /** For point anchors relative to sheet top-left. */
  x: z.number().optional(),
  y: z.number().optional(),
})
export type AnnotationAnchor = z.infer<typeof anchorSchema>

export const arrowStyleSchema = z.object({
  color: z.string().default('palette'),
  width: z.number().min(1).max(8).default(2.2),
  dash: z.enum(ARROW_DASHES).default('solid'),
  curve: z.enum(ARROW_CURVES).default('auto'),
  headStart: z.enum(ARROW_HEADS).default('none'),
  headEnd: z.enum(ARROW_HEADS).default('arrow'),
})
export type ArrowStyle = z.infer<typeof arrowStyleSchema>

export const DEFAULT_ARROW_STYLE: ArrowStyle = {
  color: 'palette',
  width: 2.2,
  dash: 'solid',
  curve: 'auto',
  headStart: 'none',
  headEnd: 'arrow',
}

export const annotationItemSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(ANNOTATION_TYPES),
  z: z.number().default(0),
  locked: z.boolean().default(false),
  color: z.string().default('palette'),
  /** Position for floating elements (note, sticker, label, ink overlay). */
  anchor: anchorSchema.optional(),
  /** Source & target for connector arrows. */
  from: anchorSchema.optional(),
  to: anchorSchema.optional(),
  style: arrowStyleSchema.optional(),
  label: z.string().max(120).optional(),
  /** Sticker fields. */
  stickerId: z.string().optional(),
  size: z.number().min(16).max(240).default(44),
  rotation: z.number().min(-180).max(180).default(0),
  /** Sticky note / label fields. */
  text: z.string().max(2000).optional(),
  width: z.number().min(40).max(600).default(180),
  height: z.number().min(28).max(600).optional(),
  /** Freehand ink overlay stroke anchored to a block. */
  stroke: strokeRecordSchema.optional(),
  createdAt: z.number().default(0),
  updatedAt: z.number().default(0),
})

export type AnnotationItem = z.infer<typeof annotationItemSchema>

export function parseAnnotation(raw: unknown): AnnotationItem | null {
  const res = annotationItemSchema.safeParse(raw)
  return res.success ? res.data : null
}

/** Resolves a semantic ink/palette/highlighter token to a CSS variable reference. */
export function resolveInkCss(token: string | undefined): string {
  if (!token || token === 'palette') return 'var(--nb-a, #0f766e)'
  if (token === 'ink-red' || token === 'ink-blue' || token === 'ink-green' || token === 'ink-purple' || token === 'ink-teal' || token === 'ink-orange' || token === 'ink-grey') {
    return `var(--${token})`
  }
  if (token === 'yellow' || token === 'coral' || token === 'sky' || token === 'mint' || token === 'lavender' || token === 'pink' || token === 'orange' || token === 'lime') {
    return `var(--ch-${token})`
  }
  if (token === 'default') return 'var(--nb-ink, #121c1b)'
  return 'var(--nb-a, #0f766e)'
}
