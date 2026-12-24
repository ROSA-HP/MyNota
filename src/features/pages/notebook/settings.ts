import { z } from 'zod'
import type {
  NotebookLookSettings,
  PageArrowFlip,
  PageBorder,
  PageBulletStyle,
  PageCanvasMode,
  PageDensity,
  PageFontPair,
  PagePalette,
  PagePaper,
  PageRings,
  PageSettings,
  PageTextSize,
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
export const PAGE_WIDTHS = ['a4', 'wide', 'full', 'fluid'] as const
export const PAGE_DENSITIES = ['compact', 'normal', 'relaxed'] as const
export const PAGE_TEXT_SIZES = ['small', 'normal', 'large', 'xlarge', 'huge'] as const
/** Letters and lines grow together, so text stays on the ruled lines. */
export const TEXT_SCALE: Record<PageTextSize, number> = { small: 0.9, normal: 1, large: 1.15, xlarge: 1.3, huge: 1.5 }
export const PAGE_TITLE_STYLES = ['brush', 'ribbon', 'tape', 'outline', 'plain'] as const
export const PAGE_BULLET_STYLES = ['dot', 'dash', 'arrow', 'star', 'heart', 'check'] as const
export const PAGE_BORDERS = ['none', 'line', 'double', 'dashed', 'corners'] as const
export const PAGE_ARROW_FLIPS = ['auto', 'off'] as const
/**
 * `paged` / `infinite` belong to sketch pages. Writing pages use `sheets` (A4 guides),
 * `continuous` (one endless sheet, the default for new pages) or `board` (free canvas).
 */
export const PAGE_CANVAS_MODES = ['paged', 'infinite', 'sheets', 'continuous', 'board'] as const
export const WRITING_MODES = ['sheets', 'continuous', 'board'] as const
export type WritingMode = (typeof WRITING_MODES)[number]

export const DENSITY_LINE_STEPS: Record<PageDensity, number> = {
  compact: 26,
  normal: 30,
  relaxed: 36,
}

/** A drawing page that has not been turned into a board (or a page) yet. */
export function isSketchCanvas(page: { kind: string; settings?: PageSettings | null } | null | undefined): boolean {
  if (page?.kind !== 'sketch') return false
  const canvas = page.settings?.canvas
  return !canvas || canvas === 'paged' || canvas === 'infinite'
}

export const SHEET_WIDTH_PX: Record<PageWidth, number | null> = {
  a4: 794,
  wide: 1360,
  full: null,
  fluid: null,
}

export const A4_HEIGHT_PX = 1123
export const SHEET_MIN_HEIGHT_PX = A4_HEIGHT_PX * 2

export const paperSchema = z.enum(PAGE_PAPERS)
export const paletteSchema = z.enum(PAGE_PALETTES)
export const fontPairSchema = z.enum(PAGE_FONT_PAIRS)
export const ringsSchema = z.enum(PAGE_RINGS)
export const widthSchema = z.enum(PAGE_WIDTHS)
export const densitySchema = z.enum(PAGE_DENSITIES)
export const textSizeSchema = z.enum(PAGE_TEXT_SIZES)
export const titleStyleSchema = z.enum(PAGE_TITLE_STYLES)
export const bulletStyleSchema = z.enum(PAGE_BULLET_STYLES)
export const borderSchema = z.enum(PAGE_BORDERS)
export const arrowFlipSchema = z.enum(PAGE_ARROW_FLIPS)
export const canvasModeSchema = z.enum(PAGE_CANVAS_MODES)
export const PAGE_MATH_SIZES = ['small', 'normal', 'large'] as const
export const mathSizeSchema = z.enum(PAGE_MATH_SIZES)
export const langSchema = z.enum(['en', 'ar', 'de'])

export interface NotebookSettings {
  paper: PagePaper
  palette: PagePalette
  fontPair: PageFontPair
  rings: PageRings
  width: PageWidth
  density: PageDensity
  titleStyle: PageTitleStyle
  bulletStyle: PageBulletStyle
  border: PageBorder
  sketchy: boolean
  smartSymbols: boolean
  arrowFlip: PageArrowFlip
  textSize: PageTextSize
  lang?: 'en' | 'ar' | 'de'
  moveDoneToBottom?: boolean
  canvas?: PageCanvasMode
  pageCount?: number
  lineStep?: number
  mathSize?: 'small' | 'normal' | 'large'
}

export const DEFAULT_NOTEBOOK_SETTINGS: NotebookSettings = {
  paper: 'ruled',
  palette: 'mint-teal',
  fontPair: 'pencil',
  rings: 'none',
  width: 'full',
  density: 'normal',
  titleStyle: 'brush',
  bulletStyle: 'dot',
  border: 'none',
  sketchy: false,
  smartSymbols: true,
  arrowFlip: 'auto',
  textSize: 'large',
}

export const notebookLookSchema = z.object({
  paper: paperSchema.default(DEFAULT_NOTEBOOK_SETTINGS.paper),
  palette: paletteSchema.default(DEFAULT_NOTEBOOK_SETTINGS.palette),
  fontPair: fontPairSchema.default(DEFAULT_NOTEBOOK_SETTINGS.fontPair),
  rings: ringsSchema.default(DEFAULT_NOTEBOOK_SETTINGS.rings),
  width: widthSchema.default(DEFAULT_NOTEBOOK_SETTINGS.width),
  density: densitySchema.default(DEFAULT_NOTEBOOK_SETTINGS.density),
  titleStyle: titleStyleSchema.default(DEFAULT_NOTEBOOK_SETTINGS.titleStyle),
  bulletStyle: bulletStyleSchema.default(DEFAULT_NOTEBOOK_SETTINGS.bulletStyle),
  border: borderSchema.default(DEFAULT_NOTEBOOK_SETTINGS.border),
  sketchy: z.boolean().default(DEFAULT_NOTEBOOK_SETTINGS.sketchy),
  smartSymbols: z.boolean().default(DEFAULT_NOTEBOOK_SETTINGS.smartSymbols),
  arrowFlip: arrowFlipSchema.default(DEFAULT_NOTEBOOK_SETTINGS.arrowFlip),
  textSize: textSizeSchema.default(DEFAULT_NOTEBOOK_SETTINGS.textSize),
})

export const pageSettingsSchema = notebookLookSchema.extend({
  lang: langSchema.optional(),
  moveDoneToBottom: z.boolean().optional(),
  canvas: canvasModeSchema.optional(),
  pageCount: z.number().int().min(1).max(20).optional(),
  lineStep: z.number().finite().min(20).max(56).optional(),
  mathSize: mathSizeSchema.optional(),
})

/** The writing mode of a page. Pages saved before modes existed have no value and stay Sheets. */
export function writingMode(settings: unknown): WritingMode {
  const canvas = (settings as { canvas?: unknown } | null | undefined)?.canvas
  return canvas === 'continuous' || canvas === 'board' ? canvas : 'sheets'
}

function safeEnum<T extends string>(schema: z.ZodType<T>, value: unknown, fallback: T): T {
  const parsed = schema.safeParse(value)
  return parsed.success ? parsed.data : fallback
}

/**
 * Resolves the effective ruled-line step (px). Existing pages that saved an explicit
 * `lineStep` keep it until the user picks a density preset.
 */
export function resolveLineStep(
  settings: Pick<NotebookSettings, 'density' | 'lineStep'>,
): number {
  if (typeof settings.lineStep === 'number' && Number.isFinite(settings.lineStep)) {
    return Math.max(20, Math.min(56, Math.round(settings.lineStep)))
  }
  return DENSITY_LINE_STEPS[settings.density] ?? DENSITY_LINE_STEPS.normal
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
  const baseDensity = safeEnum(densitySchema, fallback.density, DEFAULT_NOTEBOOK_SETTINGS.density)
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
  const lineStepRaw =
    typeof obj.lineStep === 'number' && Number.isFinite(obj.lineStep)
      ? Math.max(20, Math.min(56, Math.round(obj.lineStep)))
      : undefined
  const mathSizeParsed = mathSizeSchema.safeParse(obj.mathSize)

  return {
    paper: safeEnum(paperSchema, obj.paper, basePaper),
    palette: safeEnum(paletteSchema, obj.palette, basePalette),
    fontPair: safeEnum(fontPairSchema, obj.fontPair, baseFont),
    rings: safeEnum(ringsSchema, obj.rings, baseRings),
    width: safeEnum(widthSchema, obj.width, baseWidth),
    density: safeEnum(densitySchema, obj.density, baseDensity),
    titleStyle: safeEnum(titleStyleSchema, obj.titleStyle, baseTitle),
    bulletStyle: safeEnum(bulletStyleSchema, obj.bulletStyle, baseBullet),
    border: safeEnum(borderSchema, obj.border, baseBorder),
    sketchy: typeof obj.sketchy === 'boolean' ? obj.sketchy : baseSketchy,
    smartSymbols: typeof obj.smartSymbols === 'boolean' ? obj.smartSymbols : baseSmart,
    arrowFlip: safeEnum(arrowFlipSchema, obj.arrowFlip, baseArrowFlip),
    textSize: safeEnum(textSizeSchema, obj.textSize, safeEnum(textSizeSchema, fallback.textSize, DEFAULT_NOTEBOOK_SETTINGS.textSize)),
    ...(langParsed.success ? { lang: langParsed.data } : {}),
    ...(moveDone !== undefined ? { moveDoneToBottom: moveDone } : {}),
    ...(canvasParsed.success ? { canvas: canvasParsed.data } : {}),
    ...(pageCountRaw !== undefined ? { pageCount: pageCountRaw } : {}),
    ...(lineStepRaw !== undefined ? { lineStep: lineStepRaw } : {}),
    ...(mathSizeParsed.success ? { mathSize: mathSizeParsed.data } : {}),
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
  const d = densitySchema.safeParse(obj.density)
  if (d.success) out.density = d.data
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
  const size = textSizeSchema.safeParse(obj.textSize)
  if (size.success) out.textSize = size.data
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
    density: norm.density,
    titleStyle: norm.titleStyle,
    bulletStyle: norm.bulletStyle,
    border: norm.border,
    sketchy: norm.sketchy,
    smartSymbols: norm.smartSymbols,
    arrowFlip: norm.arrowFlip,
    textSize: norm.textSize,
  }
}

export const ZOOM_MIN = 50
export const ZOOM_MAX = 200
export const ZOOM_STEP = 10
export const ZOOM_DEFAULT = 100

const ZOOM_STORAGE_KEY = 'mynota.pages.zoom'

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return ZOOM_DEFAULT
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(value / ZOOM_STEP) * ZOOM_STEP))
}

export function computeFitWidthZoom(
  viewportWidth: number,
  sheetBaseWidth: number,
  gutter = 48,
): number {
  if (!Number.isFinite(viewportWidth) || !Number.isFinite(sheetBaseWidth) || sheetBaseWidth <= 0) {
    return ZOOM_DEFAULT
  }
  const usable = Math.max(120, viewportWidth - gutter)
  return clampZoom((usable / sheetBaseWidth) * 100)
}

export function computeFitPageZoom(
  viewportWidth: number,
  viewportHeight: number,
  sheetBaseWidth: number,
  sheetBaseHeight = A4_HEIGHT_PX,
  gutter = 48,
): number {
  if (
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(sheetBaseWidth) ||
    !Number.isFinite(sheetBaseHeight) ||
    sheetBaseWidth <= 0 ||
    sheetBaseHeight <= 0
  ) {
    return ZOOM_DEFAULT
  }
  const wScale = (Math.max(120, viewportWidth - gutter) / sheetBaseWidth) * 100
  const hScale = (Math.max(120, viewportHeight - gutter) / sheetBaseHeight) * 100
  return clampZoom(Math.min(wScale, hScale))
}

export function computeZoomCenteredScroll(input: {
  scrollTop: number
  scrollLeft: number
  viewportHeight: number
  viewportWidth: number
  prevZoom: number
  nextZoom: number
}): { scrollTop: number; scrollLeft: number } {
  const prev = Math.max(ZOOM_MIN, input.prevZoom)
  const next = Math.max(ZOOM_MIN, input.nextZoom)
  const ratio = next / prev
  const centerY = input.scrollTop + input.viewportHeight / 2
  const centerX = input.scrollLeft + input.viewportWidth / 2
  return {
    scrollTop: Math.max(0, Math.round(centerY * ratio - input.viewportHeight / 2)),
    scrollLeft: Math.max(0, Math.round(centerX * ratio - input.viewportWidth / 2)),
  }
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
