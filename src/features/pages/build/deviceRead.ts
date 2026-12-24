import type { OcrLanguage, OcrWord } from '@/ai/pipeline/extract/ocr'
import { segmentsFromRuns, type StyledRun } from './pdfLayout'
import { blobToCanvas, type ReadPage } from './readSource'
import type { Segment } from './types'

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

/** The words of a scan as segments: the same layout rules as for the text layer of a PDF. */
export function segmentsFromWords(words: readonly OcrWord[], page: { page: number; width: number; height: number }): Segment[] {
  // Single words that are hardly readable are mostly specks and parts of drawings.
  const good = words.filter((w) => w.confidence >= 30 || (w.confidence >= 15 && w.text.length > 3))
  const heights = good.map((w) => w.lineHeight).sort((a, b) => a - b)
  const usual = heights[Math.floor(heights.length / 2)] ?? 10
  const runs = good.map((w): StyledRun => {
    // Line boxes vary by a few pixels; that is no other font size.
    const near = Math.abs(w.lineHeight - usual) < usual * 0.24
    return {
      str: w.text,
      x: w.x0,
      y: page.height - w.baseline,
      width: w.x1 - w.x0,
      size: (near ? usual : w.lineHeight) / 1.25,
      rtl: /[\u0600-\u06FF]/.test(w.text),
    }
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
