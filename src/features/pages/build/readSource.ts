import type { PDFDocumentProxy } from 'pdfjs-dist'
import { looksScanned, openPdf, readPageText, renderPage } from '@/ai/pipeline/extract/pdf'
import { photoToCanvas } from '@/ai/pipeline/extract/ocr'
import { MAX_FILE_BYTES, MAX_PHOTO_BYTES, PHOTO_TYPES } from '@/ai/pipeline/extract/limits'
import { ExtractError } from '@/ai/pipeline/extract'
import { segmentsFromRuns, type RunPage, type StyledRun } from './pdfLayout'
import type { Segment, SourcePage } from './types'

/** Long side of a page picture: what vision models read best without paying for more. */
export const PAGE_IMAGE_SIDE = 1568
export const MAX_BUILD_PAGES = 40
export const MAX_BUILD_PHOTOS = 20

export interface ReadPage extends SourcePage {
  /** Null: no text layer, the picture has to be read. */
  segments: Segment[] | null
}

async function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.86))
  if (!blob) throw new ExtractError('unreadable')
  return blob
}

export async function openBuildPdf(file: File): Promise<PDFDocumentProxy> {
  if (file.size > MAX_FILE_BYTES) throw new ExtractError('too_big')
  const bytes = await file.arrayBuffer()
  if (new TextDecoder().decode(bytes.slice(0, 1024)).indexOf('%PDF') < 0) throw new ExtractError('bad_type')
  try {
    return await openPdf(bytes)
  } catch (e) {
    throw new ExtractError(e instanceof Error && e.name === 'PasswordException' ? 'encrypted' : 'unreadable')
  }
}

interface TextItem {
  str: string
  dir: string
  transform: number[]
  width: number
  height: number
  fontName: string
}

/** Font names tell bold and italic; they are known once the page's drawing list is loaded. */
async function pageRuns(doc: PDFDocumentProxy, n: number): Promise<RunPage> {
  const page = await doc.getPage(n)
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  await page.getOperatorList().catch(() => null)
  const names = new Map<string, string>()
  const nameOf = (id: string): string => {
    const known = names.get(id)
    if (known !== undefined) return known
    let name = ''
    try {
      if (page.commonObjs.has(id)) name = String((page.commonObjs.get(id) as { name?: unknown } | null)?.name ?? '')
    } catch {
      /* the font is not loaded: treated as regular */
    }
    names.set(id, name)
    return name
  }
  const [vx = 0, vy = 0] = viewport.viewBox as number[]
  const runs: StyledRun[] = []
  for (const it of content.items as Array<TextItem | { type: string }>) {
    if (!('str' in it)) continue
    const [, , c = 0, d = 0, e = 0, f = 0] = it.transform
    const font = nameOf(it.fontName)
    runs.push({
      str: it.str,
      x: e - vx,
      y: f - vy,
      width: it.width,
      size: Math.hypot(c, d) || it.height || 10,
      rtl: it.dir === 'rtl',
      ...(/bold|black|heavy|semibold|demi/i.test(font) ? { bold: true } : {}),
      ...(/italic|oblique/i.test(font) ? { italic: true } : {}),
    })
  }
  const size = { width: viewport.width, height: viewport.height }
  page.cleanup()
  return { page: n, ...size, runs }
}

const check = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

/** Text layer and picture of the chosen pages. Everything happens on this device. */
export async function readPdfPages(
  doc: PDFDocumentProxy,
  pages: readonly number[],
  opts: { images: boolean; signal?: AbortSignal; onPage?: (done: number) => void },
): Promise<ReadPage[]> {
  const out: ReadPage[] = []
  const runs: RunPage[] = []
  for (const [i, n] of pages.entries()) {
    check(opts.signal)
    const scanned = looksScanned(await readPageText(doc, n))
    if (!scanned) runs.push({ ...(await pageRuns(doc, n)), page: i + 1 })
    let image: Blob | null = null
    let width = 0
    let height = 0
    if (opts.images || scanned) {
      const base = (await doc.getPage(n)).getViewport({ scale: 1 })
      const canvas = await renderPage(doc, n, { scale: Math.min(3, PAGE_IMAGE_SIDE / Math.max(base.width, base.height)) })
      image = await canvasBlob(canvas)
      width = canvas.width
      height = canvas.height
      canvas.width = 0
    }
    out.push({ page: i + 1, image, width, height, segments: scanned ? null : [] })
    opts.onPage?.(i + 1)
  }
  // All pages together, so that headings are judged against the whole document's text size.
  for (const s of segmentsFromRuns(runs)) out[s.page - 1]?.segments?.push(s)
  return out
}

/** A photo, turned as the student sees it. */
export async function readPhoto(file: Blob, quarterTurns: number, page: number): Promise<ReadPage> {
  if (file.size > MAX_PHOTO_BYTES) throw new ExtractError('too_big')
  if (!PHOTO_TYPES.includes(file.type)) throw new ExtractError('bad_type')
  let source: HTMLCanvasElement
  try {
    source = await photoToCanvas(file)
  } catch {
    throw new ExtractError('unreadable')
  }
  const turns = ((quarterTurns % 4) + 4) % 4
  const scale = Math.min(1, PAGE_IMAGE_SIDE / Math.max(source.width, source.height))
  const w = Math.round(source.width * scale)
  const h = Math.round(source.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = turns % 2 ? h : w
  canvas.height = turns % 2 ? w : h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ExtractError('unreadable')
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((turns * Math.PI) / 2)
  ctx.drawImage(source, -w / 2, -h / 2, w, h)
  return { page, image: await canvasBlob(canvas), width: canvas.width, height: canvas.height, segments: null }
}

export async function blobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvas
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** "1-3, 5" → [1, 2, 3, 5]; null when it is not a range within the document. */
export function parsePageRange(raw: string, total: number): number[] | null {
  const out = new Set<number>()
  const text = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/،/g, ',')
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part)
    if (!m) return null
    const a = Number(m[1])
    const b = Number(m[2] ?? m[1])
    if (a < 1 || b < a || b > total) return null
    for (let i = a; i <= b; i += 1) out.add(i)
  }
  return out.size ? [...out].sort((a, b) => a - b) : null
}
