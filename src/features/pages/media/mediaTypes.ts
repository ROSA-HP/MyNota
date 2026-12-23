import { z } from 'zod'

/** Pictures on pages (V2 Prompt 15): what a picture, its labels and its covers look like. */

export const IMAGE_MIMES = ['image/webp', 'image/jpeg', 'image/png'] as const
export type ImageMime = (typeof IMAGE_MIMES)[number]
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp'

export const MAX_SOURCE_BYTES = 12 * 1024 * 1024
export const MAX_SOURCE_SIDE = 8000
export const MAX_STORED_SIDE = 2000
/** What we aim for; the database allows a little more (`media.max_image_bytes`). */
export const TARGET_BYTES = 1_258_291

export const IMAGE_FRAMES = ['none', 'line', 'polaroid', 'shadow', 'sketch', 'tape'] as const
export type ImageFrame = (typeof IMAGE_FRAMES)[number]
export const IMAGE_ALIGNS = ['start', 'center', 'end', 'full'] as const
export type ImageAlign = (typeof IMAGE_ALIGNS)[number]
export type Rotation = 0 | 90 | 180 | 270
export type ImageStatus = 'ready' | 'uploading' | 'failed'

const fraction = z.number().min(0).max(1)

export const cropSchema = z.object({ x: fraction, y: fraction, w: z.number().gt(0).max(1), h: z.number().gt(0).max(1) })
export type Crop = z.infer<typeof cropSchema>

export const MAX_LABELS = 40
export const MAX_LABEL_CHARS = 120
export const MAX_COVERS = 60
export const MAX_COVER_POINTS = 40

export const LABEL_STYLES = ['pin', 'arrow', 'box', 'number'] as const
export type LabelStyle = (typeof LABEL_STYLES)[number]
export const LABEL_SIZES = ['small', 'normal', 'large'] as const

/** All positions are fractions of the original picture, before crop and rotation. */
export const imageLabelSchema = z.object({
  id: z.string().min(1).max(64),
  x: fraction,
  y: fraction,
  style: z.enum(LABEL_STYLES).catch('pin'),
  text: z.string().transform((s) => s.slice(0, MAX_LABEL_CHARS)),
  tx: z.number().min(-0.5).max(1.5),
  ty: z.number().min(-0.5).max(1.5),
  color: z.string().max(32).catch('palette'),
  size: z.enum(LABEL_SIZES).catch('normal'),
  n: z.number().int().min(1).max(999).optional().catch(undefined),
})
export type ImageLabel = z.infer<typeof imageLabelSchema>

export const COVER_SHAPES = ['rect', 'ellipse', 'polygon'] as const
export type CoverShape = (typeof COVER_SHAPES)[number]
export const COVER_FILLS = ['solid', 'paper', 'hatch', 'blur'] as const
export type CoverFill = (typeof COVER_FILLS)[number]

export const imageCoverSchema = z.object({
  id: z.string().min(1).max(64),
  shape: z.enum(COVER_SHAPES),
  x: fraction,
  y: fraction,
  w: fraction,
  h: fraction,
  pts: z.array(z.object({ x: fraction, y: fraction })).max(MAX_COVER_POINTS).optional().catch(undefined),
  fill: z.enum(COVER_FILLS).catch('solid'),
  opacity: z.number().min(0.5).max(1).catch(1),
  group: z.string().max(64).optional().catch(undefined),
  note: z.string().max(300).optional().catch(undefined),
})
export type ImageCover = z.infer<typeof imageCoverSchema>

/** One flashcard per cover: hide only that one, or all of them and ask for one. */
export const COVER_CARD_MODES = ['one', 'all'] as const
export type CoverCardMode = (typeof COVER_CARD_MODES)[number]

export interface ImageExtras {
  labels: ImageLabel[]
  covers: ImageCover[]
  cards?: CoverCardMode
}
export const NO_EXTRAS: ImageExtras = { labels: [], covers: [] }

const attr = <T>(schema: z.ZodType<T>, raw: unknown, fallback: T): T => {
  const r = schema.safeParse(raw)
  return r.success ? r.data : fallback
}

/** The picture as a page block or board item shows it. */
export interface PictureLook {
  mediaId: string | null
  alt: string
  crop: Crop | null
  rot: Rotation
  frame: ImageFrame
  /** Size of the stored file, so that the space is right before it has loaded. */
  nw: number
  nh: number
}

export function toRotation(raw: unknown): Rotation {
  const n = typeof raw === 'number' ? ((Math.round(raw / 90) * 90) % 360 + 360) % 360 : 0
  return n as Rotation
}

export function readPictureLook(attrs: Record<string, unknown>): PictureLook {
  const side = z.number().min(1).max(MAX_SOURCE_SIDE)
  return {
    mediaId: attr(z.string().uuid().nullable(), attrs.mediaId, null),
    alt: attr(z.string().max(500), attrs.alt, ''),
    crop: attr(cropSchema.nullable(), attrs.crop ?? null, null),
    rot: toRotation(attrs.rot),
    frame: attr(z.enum(IMAGE_FRAMES), attrs.frame, 'none'),
    nw: attr(side, attrs.nw, 800),
    nh: attr(side, attrs.nh, 600),
  }
}

/** "Diagram with labels: 1 Nucleus, 2 Membrane", for screen readers when nobody wrote more. */
export function altFromLabels(labels: readonly ImageLabel[], intro: string): string {
  const named = labels.filter((l) => l.text.trim())
  if (!named.length) return ''
  const list = named.map((l) => (l.style === 'number' && l.n ? `${l.n} ${l.text.trim()}` : l.text.trim()))
  return `${intro} ${list.join(', ')}`.slice(0, 500)
}
