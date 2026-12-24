import { toProviderSchema } from '@/ai/jsonSchema'
import { AiError } from '@/ai/errors'
import { PAGE_TRANSCRIBE_SYSTEM } from '@/ai/prompts/pageTranscribe.v1'
import { TranscribeBaseSchema, TranscribeSchema, type TranscribeReply } from '@/ai/schemas/pageTranscribe'
import { generateStructured } from '@/ai/structured'
import type { PromptImage, ProviderAdapter } from '@/ai/types'
import { coordsFor, toBox, type Coords } from './coords'
import { newSegment, splitMarker, toHex } from './segments'
import type { Emphasis, EmphasisStyle, Segment, SourceFigure } from './types'
import { onceAnswered, pictureMark } from './thrifty'
import { hasContent, isNumber, wordsOf } from './words'

/** Free quotas count requests, not pages. A reply that gets too long is split up again below. */
export const PAGES_PER_REQUEST = 4
const MAX_TOKENS = 32_000

export interface Transcribed {
  segments: Segment[]
  figures: SourceFigure[]
  /** Pages that were not read any more because the quota is used up. */
  missed?: number[]
}

export interface ScanPage {
  page: number
  width: number
  height: number
  image: PromptImage
}

const STYLES: Record<string, EmphasisStyle> = {
  bold: 'bold',
  italic: 'italic',
  italics: 'italic',
  underline: 'underline',
  underlined: 'underline',
  highlight: 'highlight',
  highlighted: 'highlight',
  color: 'color',
  colour: 'color',
  colored: 'color',
  coloured: 'color',
}

const COLOR_WORDS: Record<string, string> = { red: '#dc2626', blue: '#2563eb', green: '#16a34a', yellow: '#fde047', orange: '#f97316', purple: '#9333ea', violet: '#8b5cf6', pink: '#ec4899', teal: '#0d9488', turquoise: '#14b8a6', lime: '#84cc16' }
/** "#ffe", "light yellow", "yellow" → a colour, else nothing. */
export function namedColor(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined
  const hex = toHex(raw)
  if (hex) return hex
  const word = Object.keys(COLOR_WORDS).find((w) => raw.toLowerCase().includes(w))
  return word ? COLOR_WORDS[word] : undefined
}

/** The reply in the app's own form: numbers continue, positions are fractions, ids are unique. */
export function fromReply(reply: TranscribeReply, pages: readonly ScanPage[], coords: Coords, firstN: number, prefix: string): Transcribed {
  const known = new Map(pages.map((p) => [p.page, p]))
  const pageOf = (n: number) => (known.has(n) ? n : (pages[n - 1]?.page ?? pages[0]?.page ?? 1))
  const number = new Map<number, number>()
  const unreadable = new Set(reply.unreadable)
  const segments = reply.segments.map((s, i): Segment => {
    const n = firstN + i
    if (!number.has(s.n)) number.set(s.n, n)
    const page = pageOf(s.page)
    const size = known.get(page)
    const { marker, text } = s.kind === 'table_cell' ? { marker: undefined, text: s.text } : splitMarker(s.text.trim())
    const box = s.box && size ? toBox(s.box, size, coords) : null
    const emphasis = (s.emphasis ?? []).flatMap((e): Emphasis[] => {
      const style = STYLES[e.style.toLowerCase().trim()] ?? (/high|mark/i.test(e.style) ? 'highlight' : undefined)
      const color = namedColor(e.color) ?? (style === 'highlight' || style === 'color' ? namedColor(e.style) : undefined)
      return style && e.q && text.includes(e.q) ? [{ q: e.q, style, ...(color ? { color } : {}) }] : []
    })
    const fill = namedColor(s.fill)
    return newSegment(n, text, {
      page,
      kind: s.kind,
      indent: Math.min(8, Math.max(0, s.indent ?? 0)),
      size: s.size ?? 'm',
      emphasis,
      ...(marker ? { marker } : {}),
      ...(s.latex ? { latex: s.latex } : {}),
      ...(s.table ? { table: `${prefix}${s.table}`, row: s.row ?? 0, col: s.col ?? 0 } : {}),
      ...((s.rowSpan ?? 1) > 1 ? { rowSpan: s.rowSpan ?? 1 } : {}),
      ...((s.colSpan ?? 1) > 1 ? { colSpan: s.colSpan ?? 1 } : {}),
      ...(s.header ? { header: true } : {}),
      ...(fill ? { fill } : {}),
      ...(s.figure ? { figure: `${prefix}${s.figure}` } : {}),
      ...(box ? { box } : {}),
      ...(unreadable.has(s.n) || s.text.includes('[?]') ? { check: 'illegible' as const } : {}),
    })
  })
  const figures = reply.figures.flatMap((f): SourceFigure[] => {
    const page = pageOf(f.page)
    const size = known.get(page)
    const box = size ? toBox(f.box, size, coords) : null
    if (!box || !size) return []
    const id = `${prefix}${f.id}`
    const labels = (f.labels ?? []).flatMap((l) => {
      const s = number.get(l.s)
      const at = toBox(l.box, size, coords)
      const seg = segments.find((x) => x.n === s)
      if (seg && !seg.figure) seg.figure = id
      return s !== undefined && at ? [{ s, box: at }] : []
    })
    return [{ id, page, kind: f.kind, box, labels }]
  })
  return { segments, figures }
}

/**
 * Compares the model's reading with the one made on the device. Tesseract is weak on layout,
 * so only words that carry facts count: a number, formula or long word on which they disagree.
 */
export function flagDisagreements(segments: readonly Segment[], ocrText: ReadonlyMap<number, string>): Segment[] {
  const seen = new Map<number, Set<string>>()
  for (const [page, text] of ocrText) seen.set(page, new Set(wordsOf(text)))
  return segments.map((s) => {
    const words = seen.get(s.page)
    // A page that OCR could hardly read says nothing about the other reading.
    if (!words || words.size < 12 || s.check || !hasContent(s.text)) return s
    const own = wordsOf(s.text)
    const numbers = own.filter(isNumber)
    const wrongNumber = numbers.some((n) => !words.has(n) && ![...words].some((w) => w.includes(n)))
    const long = own.filter((w) => w.length >= 5 && !isNumber(w))
    const lost = long.filter((w) => !words.has(w)).length
    return wrongNumber || (long.length >= 4 && lost > long.length * 0.6) ? { ...s, check: 'ocr' as const } : s
  })
}

const jsonSchema = toProviderSchema(TranscribeBaseSchema)

export async function transcribe(input: {
  adapter: ProviderAdapter
  pages: readonly ScanPage[]
  signal?: AbortSignal
  onRequest?: (done: number, total: number) => void
  run?: <T>(job: () => Promise<T>) => Promise<T>
}): Promise<Transcribed> {
  const coords = coordsFor(input.adapter.provider)
  const system = PAGE_TRANSCRIBE_SYSTEM.replaceAll('{{coords}}', coords.text)
  const run = input.run ?? ((job) => job())
  const queue: ScanPage[][] = []
  for (let i = 0; i < input.pages.length; i += PAGES_PER_REQUEST) queue.push(input.pages.slice(i, i + PAGES_PER_REQUEST))
  const out: Transcribed = { segments: [], figures: [] }
  let done = 0
  while (queue.length) {
    const batch = queue.shift()
    if (!batch) break
    input.onRequest?.(done, done + queue.length + 1)
    try {
      const data = await onceAnswered([input.adapter.provider, 'transcribe', ...batch.map((p) => `${p.page} ${pictureMark(p.image.base64)}`)], () => run(async () => (
        await generateStructured({
          adapter: input.adapter,
          system,
          prompt: `Transcribe ${batch.map((p) => `page ${p.page} (${p.width} × ${p.height} pixels)`).join(' and ')}. Use these page numbers in "page".`,
          images: batch.map((p) => p.image),
          schema: TranscribeSchema,
          jsonSchema,
          maxOutputTokens: MAX_TOKENS,
          signal: input.signal,
        })
      ).data))
      const part = fromReply(data, batch, coords, out.segments.length + 1, `p${batch[0]?.page ?? 0}.`)
      out.segments.push(...part.segments)
      out.figures.push(...part.figures)
    } catch (e) {
      if (e instanceof AiError && (e.kind === 'truncated' || e.kind === 'too_long') && batch.length > 1) {
        queue.unshift(...batch.map((p) => [p]))
        continue
      }
      if (done > 0 && !input.signal?.aborted && e instanceof AiError && ['rate_limited', 'overloaded', 'network'].includes(e.kind))
        return { ...out, missed: [batch, ...queue].flat().map((p) => p.page) }
      throw e
    }
    done += 1
  }
  input.onRequest?.(done, done)
  return out
}
