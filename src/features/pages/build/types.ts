import type { SegmentKind, SegmentSize } from '@/ai/schemas/pageTranscribe'
import type { OmitReason } from '@/ai/schemas/pageOrganise'

/** Fractions of the page picture: left, top, right, bottom. */
export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

export type EmphasisStyle = 'bold' | 'italic' | 'underline' | 'highlight' | 'color'

export interface Emphasis {
  q: string
  style: EmphasisStyle
  /** `#rrggbb`, for highlight and colour. */
  color?: string
}

/** One line of meaning of the source, numbered from 1. The AI points to `n`; code copies `text`. */
export interface Segment {
  n: number
  text: string
  page: number
  kind: SegmentKind
  indent: number
  size: SegmentSize
  emphasis: Emphasis[]
  /** The bullet sign that stood before the text; the page draws its own. */
  marker?: string
  latex?: string
  table?: string
  row?: number
  col?: number
  rowSpan?: number
  colSpan?: number
  header?: boolean
  fill?: string
  align?: 'start' | 'center' | 'end'
  figure?: string
  box?: Box
  /** Why this segment should be compared with the original. */
  check?: 'illegible' | 'ocr'
}

export interface SourceFigure {
  id: string
  page: number
  kind: string
  box: Box
  labels: Array<{ s: number; box: Box }>
}

/** A page of the source as a picture, for the model and for the left side of the preview. */
export interface SourcePage {
  /** 1-based, over all files. */
  page: number
  image: Blob | null
  width: number
  height: number
}

export interface Source {
  segments: Segment[]
  pages: SourcePage[]
  figures: SourceFigure[]
}

/** `organise`: the AI arranges the page. The others work on this device alone. */
export const BUILD_MODES = ['organise', 'extract', 'pictures'] as const
export type BuildMode = (typeof BUILD_MODES)[number]
/** Who reads scans: the device, the AI, or the AI only where the device cannot. */
export const SCAN_READERS = ['auto', 'device', 'ai'] as const
export type ScanReader = (typeof SCAN_READERS)[number]
/** What to put on the pictures: nothing, covers over the labels, or the labels as text. */
export const PICTURE_MARKS = ['none', 'covers', 'labels'] as const
export type PictureMarks = (typeof PICTURE_MARKS)[number]

export interface BuildSettings {
  mode: BuildMode
  reader: ScanReader
  marks: PictureMarks
  cards: boolean
  keywordGaps: boolean
  takeaways: boolean
  keepNumbers: boolean
  figures: boolean
}

export const DEFAULT_BUILD_SETTINGS: BuildSettings = {
  mode: 'organise',
  reader: 'auto',
  marks: 'none',
  cards: true,
  keywordGaps: false,
  takeaways: false,
  keepNumbers: false,
  figures: true,
}

export type WarningCode =
  | 'restored'
  | 'badQuote'
  | 'usedTwice'
  | 'notFurniture'
  | 'badLatex'
  | 'mathDiffers'
  | 'badFigure'
  | 'tableShape'
  | 'badCard'
  | 'unsure'
  | 'unorganised'
  | 'illegible'
  | 'ocr'
  | 'missingWords'
  | 'labelPositions'
  | 'textOnly'
  /** The free quota ran out: this part was laid out on the device. */
  | 'quota'

export interface BuildWarning {
  code: WarningCode
  /** The segment it is about, if any. */
  s?: number
  /** The block on the page, once there is one. */
  uid?: string
  /** A short quotation from the source, or the model's own note. */
  detail?: string
}

export interface OmittedSegment {
  s: number
  reason: OmitReason
  text: string
}
