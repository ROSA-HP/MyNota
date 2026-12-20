import { z } from 'zod'
import type {
  NotebookLookSettings,
  PageArrowFlip,
  PageBorder,
  PageBulletStyle,
  PageFontPair,
  PagePalette,
  PagePaper,
  PageRings,
  PageSettings,
  PageTitleStyle,
  PageWidth,
} from '@/lib/database.types'

export const PAGE_PAPERS = ['blank', 'ruled', 'margin', 'grid', 'dot', 'cornell'] as const
export const PAGE_PALETTES = [
  'mint-teal',
  'cherry',
  'golden',
  'lavender',
  'rose',
  'navy-ink',
  'graphite',
] as const
export const PAGE_FONT_PAIRS = ['pencil', 'pen', 'script', 'clean'] as const
export const PAGE_RINGS = ['none', 'binder', 'spiral'] as const
export const PAGE_WIDTHS = ['a4', 'wide', 'fluid'] as const
export const PAGE_TITLE_STYLES = ['brush', 'ribbon', 'tape', 'outline', 'plain'] as const
export const PAGE_BULLET_STYLES = ['dot', 'dash', 'arrow', 'star', 'heart', 'check'] as const
export const PAGE_BORDERS = ['none', 'line', 'double', 'dashed', 'corners'] as const
export const PAGE_ARROW_FLIPS = ['auto', 'off'] as const
export const PAGE_CANVAS_MODES = ['paged', 'infinite'] as const

export const paperSchema = z.enum(PAGE_PAPERS)
export const paletteSchema = z.enum(PAGE_PALETTES)
export const fontPairSchema = z.enum(PAGE_FONT_PAIRS)
export const ringsSchema = z.enum(PAGE_RINGS)
export const widthSchema = z.enum(PAGE_WIDTHS)
export const titleStyleSchema = z.enum(PAGE_TITLE_STYLES)
export const bulletStyleSchema = z.enum(PAGE_BULLET_STYLES)
export const borderSchema = z.enum(PAGE_BORDERS)
export const arrowFlipSchema = z.enum(PAGE_ARROW_FLIPS)
export const canvasModeSchema = z.enum(PAGE_CANVAS_MODES)
export const langSchema = z.enum(['en', 'ar', 'de'])

export interface NotebookSettings {
  paper: PagePaper
  palette: PagePalette
  fontPair: PageFontPair
  rings: PageRings
  width: PageWidth
  titleStyle: PageTitleStyle
  bulletStyle: PageBulletStyle
  border: PageBorder
  sketchy: boolean
  smartSymbols: boolean
  arrowFlip: PageArrowFlip
  lang?: 'en' | 'ar' | 'de'
  moveDoneToBottom?: boolean
  canvas?: 'paged' | 'infinite'
  pageCount?: number
}

export const DEFAULT_NOTEBOOK_SETTINGS: NotebookSettings = {
  paper: 'ruled',
  palette: 'mint-teal',
  fontPair: 'pencil',
  rings: 'none',
  width: 'a4',
  titleStyle: 'brush',
  bulletStyle: 'dot',
  border: 'none',
  sketchy: false,
  smartSymbols: true,
  arrowFlip: 'auto',
}

export const notebookLookSchema = z.object({
  paper: paperSchema.default(DEFAULT_NOTEBOOK_SETTINGS.paper),
  palette: paletteSchema.default(DEFAULT_NOTEBOOK_SETTINGS.palette),
  fontPair: fontPairSchema.default(DEFAULT_NOTEBOOK_SETTINGS.fontPair),
  rings: ringsSchema.default(DEFAULT_NOTEBOOK_SETTINGS.rings),
  width: widthSchema.default(DEFAULT_NOTEBOOK_SETTINGS.width),
  titleStyle: titleStyleSchema.default(DEFAULT_NOTEBOOK_SETTINGS.titleStyle),
  bulletStyle: bulletStyleSchema.default(DEFAULT_NOTEBOOK_SETTINGS.bulletStyle),
  border: borderSchema.default(DEFAULT_NOTEBOOK_SETTINGS.border),
  sketchy: z.boolean().default(DEFAULT_NOTEBOOK_SETTINGS.sketchy),
  smartSymbols: z.boolean().default(DEFAULT_NOTEBOOK_SETTINGS.smartSymbols),
  arrowFlip: arrowFlipSchema.default(DEFAULT_NOTEBOOK_SETTINGS.arrowFlip),
})

export const pageSettingsSchema = notebookLookSchema.extend({
  lang: langSchema.optional(),
  moveDoneToBottom: z.boolean().optional(),
  canvas: canvasModeSchema.optional(),
  pageCount: z.number().int().min(1).max(20).optional(),
})

function safeEnum<T extends string>(schema: z.ZodType<T>, value: unknown, fallback: T): T {
  const parsed = schema.safeParse(value)
  return parsed.success ? parsed.data : fallback
}

/**
 * Normalizes untrusted page settings from Postgres, IndexedDB, or Yjs field-by-field so one bad
 * value falls back to its safe default without discarding valid sibling choices.
 */
export function normalizeNotebookSettings(
  raw: unknown,
  fallback: Partial<NotebookLookSettings> = DEFAULT_NOTEBOOK_SETTINGS,
): NotebookSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const basePaper = safeEnum(paperSchema, fallback.paper, DEFAULT_NOTEBOOK_SETTINGS.paper)
  const basePalette = safeEnum(paletteSchema, fallback.palette, DEFAULT_NOTEBOOK_SETTINGS.palette)
  const baseFont = safeEnum(fontPairSchema, fallback.fontPair, DEFAULT_NOTEBOOK_SETTINGS.fontPair)
  const baseRings = safeEnum(ringsSchema, fallback.rings, DEFAULT_NOTEBOOK_SETTINGS.rings)
  const baseWidth = safeEnum(widthSchema, fallback.width, DEFAULT_NOTEBOOK_SETTINGS.width)
  const baseTitle = safeEnum(
    titleStyleSchema,
    fallback.titleStyle,
    DEFAULT_NOTEBOOK_SETTINGS.titleStyle,
  )
  const baseBullet = safeEnum(
    bulletStyleSchema,
    fallback.bulletStyle,
    DEFAULT_NOTEBOOK_SETTINGS.bulletStyle,
  )
  const baseBorder = safeEnum(borderSchema, fallback.border, DEFAULT_NOTEBOOK_SETTINGS.border)
  const baseSketchy =
    typeof fallback.sketchy === 'boolean' ? fallback.sketchy : DEFAULT_NOTEBOOK_SETTINGS.sketchy
  const baseSmart =
    typeof fallback.smartSymbols === 'boolean'
      ? fallback.smartSymbols
      : DEFAULT_NOTEBOOK_SETTINGS.smartSymbols
  const baseArrowFlip = safeEnum(
    arrowFlipSchema,
    fallback.arrowFlip,
    DEFAULT_NOTEBOOK_SETTINGS.arrowFlip,
  )

  const langParsed = langSchema.safeParse(obj.lang)
  const moveDone =
    typeof obj.moveDoneToBottom === 'boolean' ? obj.moveDoneToBottom : undefined
  const canvasParsed = canvasModeSchema.safeParse(obj.canvas)
  const pageCountRaw = typeof obj.pageCount === 'number' && Number.isFinite(obj.pageCount)
    ? Math.max(1, Math.min(20, Math.round(obj.pageCount)))
    : undefined

  return {
    paper: safeEnum(paperSchema, obj.paper, basePaper),
    palette: safeEnum(paletteSchema, obj.palette, basePalette),
    fontPair: safeEnum(fontPairSchema, obj.fontPair, baseFont),
    rings: safeEnum(ringsSchema, obj.rings, baseRings),
    width: safeEnum(widthSchema, obj.width, baseWidth),
    titleStyle: safeEnum(titleStyleSchema, obj.titleStyle, baseTitle),
    bulletStyle: safeEnum(bulletStyleSchema, obj.bulletStyle, baseBullet),
    border: safeEnum(borderSchema, obj.border, baseBorder),
    sketchy: typeof obj.sketchy === 'boolean' ? obj.sketchy : baseSketchy,
    smartSymbols: typeof obj.smartSymbols === 'boolean' ? obj.smartSymbols : baseSmart,
    arrowFlip: safeEnum(arrowFlipSchema, obj.arrowFlip, baseArrowFlip),
    ...(langParsed.success ? { lang: langParsed.data } : {}),
    ...(moveDone !== undefined ? { moveDoneToBottom: moveDone } : {}),
    ...(canvasParsed.success ? { canvas: canvasParsed.data } : {}),
    ...(pageCountRaw !== undefined ? { pageCount: pageCountRaw } : {}),
  }
}

/** Extracts only the valid look keys from a partial update or map default look. */
export function sanitizeLookPatch(raw: unknown): NotebookLookSettings {
  if (!raw || typeof raw !== 'object') return {}
  const obj = raw as Record<string, unknown>
  const out: NotebookLookSettings = {}
  const p = paperSchema.safeParse(obj.paper)
  if (p.success) out.paper = p.data
  const pal = paletteSchema.safeParse(obj.palette)
  if (pal.success) out.palette = pal.data
  const fp = fontPairSchema.safeParse(obj.fontPair)
  if (fp.success) out.fontPair = fp.data
  const r = ringsSchema.safeParse(obj.rings)
  if (r.success) out.rings = r.data
  const w = widthSchema.safeParse(obj.width)
  if (w.success) out.width = w.data
  const ts = titleStyleSchema.safeParse(obj.titleStyle)
  if (ts.success) out.titleStyle = ts.data
  const bs = bulletStyleSchema.safeParse(obj.bulletStyle)
  if (bs.success) out.bulletStyle = bs.data
  const b = borderSchema.safeParse(obj.border)
  if (b.success) out.border = b.data
  if (typeof obj.sketchy === 'boolean') out.sketchy = obj.sketchy
  if (typeof obj.smartSymbols === 'boolean') out.smartSymbols = obj.smartSymbols
  const af = arrowFlipSchema.safeParse(obj.arrowFlip)
  if (af.success) out.arrowFlip = af.data
  return out
}

export function extractLookFromSettings(settings: PageSettings | null | undefined): NotebookLookSettings {
  const norm = normalizeNotebookSettings(settings)
  return {
    paper: norm.paper,
    palette: norm.palette,
    fontPair: norm.fontPair,
    rings: norm.rings,
    width: norm.width,
    titleStyle: norm.titleStyle,
    bulletStyle: norm.bulletStyle,
    border: norm.border,
    sketchy: norm.sketchy,
    smartSymbols: norm.smartSymbols,
    arrowFlip: norm.arrowFlip,
  }
}

export const ZOOM_MIN = 80
export const ZOOM_MAX = 140
export const ZOOM_STEP = 10
export const ZOOM_DEFAULT = 100

const ZOOM_STORAGE_KEY = 'mynota.pages.zoom'

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return ZOOM_DEFAULT
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(value / ZOOM_STEP) * ZOOM_STEP))
}

export function readStoredZoom(): number {
  try {
    const raw = localStorage.getItem(ZOOM_STORAGE_KEY)
    if (!raw) return ZOOM_DEFAULT
    return clampZoom(Number(raw))
  } catch {
    return ZOOM_DEFAULT
  }
}

export function writeStoredZoom(zoom: number): void {
  try {
    localStorage.setItem(ZOOM_STORAGE_KEY, String(clampZoom(zoom)))
  } catch {
    /* ignore storage errors */
  }
}
