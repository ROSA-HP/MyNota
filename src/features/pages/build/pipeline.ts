import { AiError } from '@/ai/errors'
import type { OcrLanguage } from '@/ai/pipeline/extract/ocr'
import { AiQueue } from '@/ai/queue'
import type { PromptImage, ProviderAdapter } from '@/ai/types'
import type { PagePlan } from '@/ai/schemas/pageOrganise'
import { organise, splitSections } from './organise'
import { blobToBase64, blobToCanvas, type ReadPage } from './readSource'
import { appendSegments } from './segments'
import { flagDisagreements, transcribe, PAGES_PER_REQUEST } from './transcribe'
import type { BuildSettings, BuildWarning, Segment, Source, SourceFigure, SourcePage } from './types'
import { verifyPlan, type CheckedPlan } from './verify'

export type BuildStage = 'transcribe' | 'organise' | 'check'
export interface BuildProgress {
  stage: BuildStage
  done: number
  total: number
}

export interface BuildInput {
  adapter: ProviderAdapter
  /** Pasted text, already as segments. */
  text: Segment[]
  pages: ReadPage[]
  settings: BuildSettings
  /** null: work it out from the source. */
  language: 'en' | 'ar' | 'de' | null
  signal?: AbortSignal
  onProgress?: (p: BuildProgress) => void
  /** Reads a page picture on the device; replaced in tests. */
  ocr?: (page: ReadPage) => Promise<string>
}

export interface BuildResult {
  source: Source
  plan: CheckedPlan
}

const queue = new AiQueue({ concurrency: 1 })

export function ocrLanguage(language: BuildInput['language']): OcrLanguage {
  return language ?? 'mixed'
}

async function deviceOcr(page: ReadPage, language: OcrLanguage): Promise<string> {
  if (!page.image) return ''
  const { ocrImage } = await import('@/ai/pipeline/extract/ocr')
  const { lines } = await ocrImage(await blobToCanvas(page.image), language)
  return lines.map((l) => l.text).join('\n')
}

/** How many requests this will take, before anything is sent. */
export function estimateRequests(input: { text: readonly Segment[]; textPages: readonly Segment[]; scans: number }): number {
  const known = splitSections([...input.text, ...input.textPages]).length
  return Math.ceil(input.scans / PAGES_PER_REQUEST) + known + (input.scans ? Math.max(1, Math.ceil(input.scans / 3)) : 0)
}

const promptImage = async (p: ReadPage): Promise<PromptImage | null> =>
  p.image ? { mediaType: 'image/jpeg', base64: await blobToBase64(p.image), label: `Page ${p.page}` } : null

/** Without figures every printed word is text again, and no box may take it away. */
export function withoutFigures(plan: PagePlan): PagePlan {
  return { ...plan, figures: [], blocks: plan.blocks.filter((b) => b.type !== 'figure' || b.parts.length > 0).map((b) => (b.type === 'figure' ? { ...b, type: 'text' as const, figureId: null } : b)) }
}

/**
 * Source → checked plan. Reading happened on the device already; here the AI reads scans, then
 * arranges the numbered segments. What it returns is only ever used as pointers.
 */
export async function buildPlan(input: BuildInput): Promise<BuildResult> {
  const { adapter, signal, onProgress } = input
  const run = <T>(job: () => Promise<T>) => queue.run('page-build', job, signal)
  const images = new Map<number, PromptImage>()
  for (const p of input.pages) {
    const image = await promptImage(p)
    if (image) images.set(p.page, image)
  }
  const sizes = new Map(input.pages.map((p) => [p.page, { width: p.width, height: p.height }]))
  const notes: BuildWarning[] = []
  let textOnly = false

  // ---- Scans and photos: the model reads, the device reads too, and the two are compared.
  const scans = input.pages.filter((p) => p.segments === null)
  let read: { segments: Segment[]; figures: SourceFigure[] } = { segments: [], figures: [] }
  if (scans.length) {
    onProgress?.({ stage: 'transcribe', done: 0, total: Math.ceil(scans.length / PAGES_PER_REQUEST) })
    const ocr = input.ocr ?? ((p: ReadPage) => deviceOcr(p, ocrLanguage(input.language)))
    const texts = Promise.all(scans.map(async (p) => [p.page, await ocr(p).catch(() => '')] as const))
    try {
      read = await transcribe({
        adapter,
        pages: scans.flatMap((p) => {
          const image = images.get(p.page)
          return image ? [{ page: p.page, width: p.width, height: p.height, image }] : []
        }),
        signal,
        run,
        onRequest: (done, total) => onProgress?.({ stage: 'transcribe', done, total }),
      })
      read = { ...read, segments: flagDisagreements(read.segments, new Map(await texts)) }
    } catch (e) {
      if (!(e instanceof AiError) || e.kind !== 'no_images') throw e
      // The model reads text only: the device's own reading is all there is.
      textOnly = true
      const { segmentsFromText } = await import('./segments')
      for (const [page, text] of await texts)
        read.segments = appendSegments(read.segments, segmentsFromText(text).map((s) => ({ ...s, page, check: 'ocr' as const })))
      if (!read.segments.length) throw e
    }
    signal?.throwIfAborted()
  }

  // ---- One numbered list, in the order of the source: pasted text, then page after page.
  let segments: Segment[] = appendSegments([], input.text)
  const renumbered = new Map<number, number>()
  for (const p of input.pages) {
    const own = p.segments ?? read.segments.filter((s) => s.page === p.page)
    own.forEach((s, i) => {
      if (p.segments === null) renumbered.set(s.n, segments.length + i + 1)
    })
    segments = appendSegments(segments, own.map((s) => ({ ...s, page: p.page })))
  }
  const figures: SourceFigure[] = input.settings.figures
    ? read.figures.map((f) => ({ ...f, labels: f.labels.flatMap((l) => (renumbered.has(l.s) ? [{ ...l, s: renumbered.get(l.s) ?? l.s }] : [])) }))
    : []

  // ---- Arrange.
  const result = await organise({
    adapter,
    segments,
    settings: input.settings,
    language: input.language,
    images: textOnly || !images.size ? null : images,
    sizes,
    figures: figures.map((f) => ({
      page: f.page,
      line: `${f.id}: ${f.kind}, page ${f.page}, printed labels: ${f.labels.map((l) => l.s).join(', ') || 'none'}`,
    })),
    signal,
    run,
    onRequest: (done, total) => onProgress?.({ stage: 'organise', done, total }),
  })
  textOnly ||= result.textOnly
  onProgress?.({ stage: 'check', done: 0, total: 1 })

  const usable = input.settings.figures && !textOnly
  const known = usable ? figures : []
  const plan = verifyPlan(usable ? result.plan : withoutFigures(result.plan), segments, known)
  if (textOnly) notes.push({ code: 'textOnly' })
  for (const section of result.failed) {
    const first = section.segments[0]
    if (first) notes.push({ code: 'unorganised', s: first.n, detail: first.text.slice(0, 80) })
  }
  const failed = new Set(result.failed.flatMap((x) => x.segments.map((s) => s.n)))
  return {
    source: { segments, figures: known, pages: input.pages.map(({ page, image, width, height }): SourcePage => ({ page, image, width, height })) },
    // One note for a whole failed section instead of one for each of its lines.
    plan: { ...plan, warnings: [...notes, ...plan.warnings.filter((w) => !(w.code === 'restored' && w.s !== undefined && failed.has(w.s)))] },
  }
}
