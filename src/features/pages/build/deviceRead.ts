import type { OcrLanguage, OcrWord } from '@/ai/pipeline/extract/ocr'
import { segmentsFromRuns, type StyledRun } from './pdfLayout'
import { blobToCanvas, type ReadPage } from './readSource'
import type { Box, Segment } from './types'

/** What the device itself could read on a scan or photo. */
export interface DeviceReading {
  segments: Segment[]
  /** 0 to 100: how sure the reader is of its words. */
  confidence: number
  words: number
}

/** Below this the page is probably handwriting or a poor photo, and a model reads it better. */
export const GOOD_CONFIDENCE = 72

/** Whether the device's reading can be used as it is. A page without words has nothing to read. */
export const readsWell = (r: DeviceReading) => r.confidence >= GOOD_CONFIDENCE || r.words === 0

/** Round bullets are no letter of any language: this is what the reader makes of them. */
const LIKE_BULLET = /^[•·«»°¢©®*+~¥§]$/u

const letterWidth = (w: OcrWord) => (w.x1 - w.x0) / w.text.length

function linesOf(words: readonly OcrWord[]): OcrWord[][] {
  const lines: OcrWord[][] = []
  for (const w of words) {
    const last = lines.at(-1)?.[0]
    if (last && last.baseline === w.baseline && last.lineHeight === w.lineHeight) lines.at(-1)?.push(w)
    else lines.push([w])
  }
  return lines
}

/** The words of a scan as segments: the same layout rules as for the text layer of a PDF. */
export function segmentsFromWords(words: readonly OcrWord[], page: { page: number; width: number; height: number }): Segment[] {
  const middle = (values: number[]) => values.sort((x, y) => x - y)[Math.floor(values.length / 2)]
  const rough = middle(words.map((w) => w.lineHeight)) ?? 10
  const good = linesOf(words).flatMap((found) => {
    // In a line from the right, the bullet stands at the right end, but is reported last.
    const last = found.at(-1)
    const line = last?.text === '٠' && found.length > 1 && last.x0 > (found[0]?.x0 ?? 0) ? [last, ...found.slice(0, -1)] : found
    const letters = line.reduce((n, w) => n + w.text.length, 0)
    const sure = line.reduce((n, w) => n + w.confidence * w.text.length, 0) / Math.max(1, letters)
    // A line of signs, or one that is hardly readable, is mostly a speck or a part of a drawing.
    if ((line[0]?.lineHeight ?? 0) < rough * 0.5 && letters < 6) return []
    if (sure < (letters < 3 ? 70 : 45) || !line.some((w) => /[\p{L}\p{N}]/u.test(w.text))) return []
    const [first, ...rest] = line
    const bullet = first && rest.length > 0 && (LIKE_BULLET.test(first.text) || (first.confidence < 70 && /^[eo]$/.test(first.text)) || (first.text === '٠' && !/^[\d٠-٩]/.test(rest[0]?.text ?? '')))
    return (bullet ? [{ ...first, text: '•' }, ...rest] : line).filter((w, i) => (bullet && i === 0) || w.confidence >= (/[\p{L}\p{N}]{3}/u.test(w.text) ? 25 : 55))
  })
  const usual = middle(good.map((w) => w.lineHeight)) ?? 10
  const usualWidth = middle(good.map(letterWidth)) ?? 5
  const runs = linesOf(good).flatMap((line) => {
    const height = line[0]?.lineHeight ?? usual
    const width = line.reduce((n, w) => n + w.x1 - w.x0, 0) / line.reduce((n, w) => n + w.text.length, 0)
    // Heights are uncertain, above all in Arabic: letters of another size are wider or narrower too.
    const same = Math.abs(height - usual) < usual * 0.16 || (height > usual ? width < usualWidth * 1.12 : width > usualWidth * 0.88)
    return line.map((w): StyledRun => ({
      str: w.text,
      x: w.x0,
      y: page.height - w.baseline,
      width: w.x1 - w.x0,
      size: (same ? usual : height) / 1.25,
      rtl: /[\u0600-\u06FF]/.test(w.text),
    }))
  })
  return segmentsFromRuns([{ ...page, runs }])
}

export async function readOnDevice(page: ReadPage, language: OcrLanguage): Promise<DeviceReading> {
  if (!page.image) return { segments: [], confidence: 0, words: 0 }
  const { ocrWords } = await import('@/ai/pipeline/extract/ocr')
  const words = await ocrWords(await blobToCanvas(page.image), language)
  const letters = words.reduce((n, w) => n + w.text.length, 0)
  const confidence = letters ? words.reduce((n, w) => n + w.confidence * w.text.length, 0) / letters : 0
  return { segments: segmentsFromWords(words, page), confidence, words: words.length }
}

/** How sure the reader must be of a word it finds inside a drawing; strokes look like letters. */
const SURE_LABEL = 70

/** Reads one picture of a page again, looking for single words only. Boxes are of the page. */
export async function readLabelsOnDevice(page: ReadPage, box: Box, language: OcrLanguage): Promise<Segment[]> {
  if (!page.image) return []
  const { ocrWords } = await import('@/ai/pipeline/extract/ocr')
  const whole = await blobToCanvas(page.image)
  const [x, y] = [Math.floor(box.x0 * whole.width), Math.floor(box.y0 * whole.height)]
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil((box.x1 - box.x0) * whole.width))
  canvas.height = Math.max(1, Math.ceil((box.y1 - box.y0) * whole.height))
  canvas.getContext('2d')?.drawImage(whole, -x, -y)
  const words = (await ocrWords(canvas, language, true)).filter((w) => w.confidence >= SURE_LABEL && /[\p{L}\p{N}]{2}/u.test(w.text))
  // The page picture and the page itself may be measured in different units.
  const [kx, ky] = [page.width / whole.width, page.height / whole.height]
  const onPage = words.map((w) => ({ ...w, x0: (w.x0 + x) * kx, x1: (w.x1 + x) * kx, baseline: (w.baseline + y) * ky, lineHeight: w.lineHeight * ky }))
  return segmentsFromWords(onPage, page)
}
