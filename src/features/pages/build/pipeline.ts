import { AiError } from '@/ai/errors'
import { ExtractError } from '@/ai/pipeline/extract'
import type { OcrLanguage } from '@/ai/pipeline/extract/ocr'
import { AiQueue } from '@/ai/queue'
import { createAdapter, type ProviderCredentials } from '@/ai/providers'
import { GEMINI_PREFERRED } from '@/ai/providers/gemini'
import type { PromptImage, ProviderAdapter } from '@/ai/types'
import type { PagePlan } from '@/ai/schemas/pageOrganise'
import { readLabelsOnDevice, readOnDevice, readsWell, type DeviceReading } from './deviceRead'
import { addMissedLabels, figuresOfPage, gridOfCanvas, type InkGrid } from './figureDetect'
import { planLocally, planPictures } from './localPlan'
import { MAX_SEGMENTS, mergePlans, organise } from './organise'
import { blobToBase64, blobToCanvas, type ReadPage } from './readSource'
import { appendSegments } from './segments'
import { flagDisagreements, transcribe, PAGES_PER_REQUEST, type Transcribed } from './transcribe'
import { forgetAnswers, ThriftyAdapter } from './thrifty'
import type { Box, BuildSettings, BuildWarning, Segment, Source, SourceFigure, SourcePage } from './types'
import { verifyPlan, type CheckedPlan } from './verify'

export type BuildStage = 'ocr' | 'pictures' | 'transcribe' | 'organise' | 'check'
export interface BuildProgress {
  stage: BuildStage
  done: number
  total: number
  /** The provider asked for a pause until then (epoch ms). */
  waitUntil?: number
}

export interface BuildInput {
  /** Null in the modes that work without AI. */
  adapter: ProviderAdapter | null
  /** Pasted text, already as segments. */
  text: Segment[]
  pages: ReadPage[]
  settings: BuildSettings
  /** null: work it out from the source. */
  language: 'en' | 'ar' | 'de' | null
  signal?: AbortSignal
  onProgress?: (p: BuildProgress) => void
  /** Reads a page picture on the device; replaced in tests. */
  read?: (page: ReadPage) => Promise<DeviceReading>
  /** Looks at a page picture for drawings; replaced in tests. */
  look?: (page: ReadPage) => Promise<InkGrid | null>
  /** Reads one drawing of a scan again, for single words; replaced in tests. */
  readLabels?: (page: ReadPage, box: Box) => Promise<Segment[]>
}

export interface BuildResult {
  source: Source
  plan: CheckedPlan
}

/** Free keys allow a few requests a minute, so one at a time; three pauses, then on without AI. */
const newQueue = (onWait: (until: number) => void) => new AiQueue({ concurrency: 1, maxRetries: 3, maxDelayMs: 35_000, onWait: (_, until) => onWait(until) })

/** The chosen model, and for Gemini the other free one behind it: free limits count per model. */
export function buildAdapter(key: ProviderCredentials): ProviderAdapter {
  const others = key.provider === 'gemini' ? GEMINI_PREFERRED.filter((m) => m !== key.model) : []
  return new ThriftyAdapter([key.model, ...others].map((model) => createAdapter({ ...key, model })))
}

export function ocrLanguage(language: BuildInput['language']): OcrLanguage {
  return language ?? 'mixed'
}

const lookAt = async (page: ReadPage) => (page.image ? gridOfCanvas(await blobToCanvas(page.image)) : null)

/**
 * How many requests this will take at most, before anything is sent. A page holds about 40 lines.
 * With `auto`, scans that the device reads well cost nothing, so they are not counted.
 */
export function estimateRequests(input: { segments: number; pages: number; scans: number; settings?: Pick<BuildSettings, 'mode' | 'reader'> }): number {
  if (input.settings && input.settings.mode !== 'organise') return 0
  const reading = input.settings?.reader === 'ai' ? Math.ceil(input.scans / PAGES_PER_REQUEST) : 0
  return reading + Math.max(1, Math.ceil((input.segments + input.pages * 40) / MAX_SEGMENTS))
}

const promptImage = async (p: ReadPage): Promise<PromptImage | null> =>
  p.image ? { mediaType: 'image/jpeg', base64: await blobToBase64(p.image), label: `Page ${p.page}` } : null

/** Without figures every printed word is text again, and no box may take it away. */
export function withoutFigures(plan: PagePlan): PagePlan {
  return { ...plan, figures: [], blocks: plan.blocks.filter((b) => b.type !== 'figure' || b.parts.length > 0).map((b) => (b.type === 'figure' ? { ...b, type: 'text' as const, figureId: null } : b)) }
}

/** The device measured where these pictures are; what a model says about it is only a guess. */
export function keepMeasured(plan: PagePlan, measured: ReadonlySet<string>, sawPages: boolean): PagePlan {
  return {
    ...plan,
    figures: plan.figures.flatMap((f) => (measured.has(f.id) ? [{ ...f, box: [], printedLabels: null }] : sawPages ? [f] : [])),
  }
}

/**
 * Source → checked plan. The device reads the pages and finds the pictures; the AI reads only
 * the scans that the device cannot, and arranges the numbered segments. What it returns is only
 * ever used as pointers.
 */
export async function buildPlan(input: BuildInput): Promise<BuildResult> {
  const { settings, signal, onProgress } = input
  const adapter = settings.mode === 'organise' ? input.adapter : null
  if (settings.mode === 'organise' && !adapter) throw new AiError('no_key', 'No model to ask.')
  let now: BuildProgress = { stage: 'ocr', done: 0, total: 1 }
  const show = (stage: BuildStage, done: number, total: number) => {
    now = { stage, done, total }
    onProgress?.(now)
  }
  const queue = newQueue((waitUntil) => onProgress?.({ ...now, waitUntil }))
  const run = <T>(job: () => Promise<T>) => queue.run('page-build', job, signal)
  const sizes = new Map(input.pages.map((p) => [p.page, { width: p.width, height: p.height }]))
  const notes: BuildWarning[] = []
  let textOnly = false

  // ---- Scans and photos: the device reads them all, and says how sure it is.
  const scans = input.pages.filter((p) => p.segments === null)
  const readPage = input.read ?? ((p: ReadPage) => readOnDevice(p, ocrLanguage(input.language)))
  const readings = new Map<number, DeviceReading>()
  for (const [i, p] of scans.entries()) {
    signal?.throwIfAborted()
    show('ocr', i, scans.length)
    readings.set(p.page, await readPage(p).catch(() => ({ segments: [], confidence: 0, words: 0 })))
  }
  const poor = (p: ReadPage) => {
    const r = readings.get(p.page)
    return !r || !readsWell(r)
  }
  const forAi = !adapter || settings.reader === 'device' ? [] : settings.reader === 'ai' ? scans : scans.filter(poor)

  // ---- Only what the device cannot read goes to the model; the two readings are compared.
  let read: Transcribed = { segments: [], figures: [] }
  const byAi = new Set<number>()
  if (adapter && forAi.length) {
    show('transcribe', 0, Math.ceil(forAi.length / PAGES_PER_REQUEST))
    const pages = await Promise.all(forAi.map(async (p) => ({ page: p, image: await promptImage(p) })))
    try {
      read = await transcribe({
        adapter,
        pages: pages.flatMap(({ page: p, image }) => (image ? [{ page: p.page, width: p.width, height: p.height, image }] : [])),
        signal,
        run,
        onRequest: (done, total) => show('transcribe', done, total),
      })
      const texts = new Map(forAi.map((p) => [p.page, (readings.get(p.page)?.segments ?? []).map((s) => s.text).join('\n')]))
      read = { ...read, segments: flagDisagreements(read.segments, texts) }
      const missed = new Set(read.missed)
      if (missed.size) notes.push({ code: 'quota' })
      for (const p of forAi) if (!missed.has(p.page)) byAi.add(p.page)
    } catch (e) {
      const why = e instanceof AiError ? e.kind : null
      if (signal?.aborted || (why !== 'no_images' && why !== 'rate_limited' && why !== 'overloaded')) throw e
      // The device's own reading is all there is.
      if (!forAi.some((p) => readings.get(p.page)?.segments.length) && !input.text.length && forAi.length === input.pages.length) throw e
      if (why === 'no_images') textOnly = true
      else notes.push({ code: 'quota' })
    }
    signal?.throwIfAborted()
  }

  // ---- Pictures and their labels, on the pages that the model did not look at.
  const measured: SourceFigure[] = []
  const own = new Map<number, Segment[]>()
  const wantPictures = settings.figures || settings.mode === 'pictures'
  for (const [i, p] of input.pages.entries()) {
    if (byAi.has(p.page)) continue
    let segments = p.segments ?? (readings.get(p.page)?.segments ?? []).map((s) => (poor(p) ? { ...s, check: 'ocr' as const } : s))
    segments = segments.map((s) => ({ ...s, page: p.page }))
    if (wantPictures && p.image) {
      signal?.throwIfAborted()
      show('pictures', i, input.pages.length)
      const grid = await (input.look ?? lookAt)(p).catch(() => null)
      const found = grid ? figuresOfPage(p.page, grid, segments) : null
      if (found) {
        measured.push(...found.figures)
        segments = found.segments
        // The first reading loses labels that a pointer line touches; a scan gets a second look.
        const again = input.readLabels ?? (input.read ? null : (page: ReadPage, box: Box) => readLabelsOnDevice(page, box, ocrLanguage(input.language)))
        if (again && p.segments === null)
          for (const f of found.figures) {
            signal?.throwIfAborted()
            segments = addMissedLabels(f, segments, await again(p, f.box).catch(() => []))
          }
      }
    }
    own.set(p.page, segments)
  }

  // ---- One numbered list, in the order of the source: pasted text, then page after page.
  const labelsOnly = settings.mode === 'pictures'
  let segments: Segment[] = labelsOnly ? [] : appendSegments([], input.text)
  const renumbered = new Map<string, number>()
  for (const p of input.pages) {
    const list = (own.get(p.page) ?? read.segments.filter((s) => s.page === p.page)).filter((s) => !labelsOnly || s.figure)
    list.forEach((s, i) => renumbered.set(`${p.page}:${s.n}`, segments.length + i + 1))
    segments = appendSegments(segments, list.map((s) => ({ ...s, page: p.page })))
  }
  const figures: SourceFigure[] = wantPictures
    ? [...measured, ...read.figures].map((f) => ({
        ...f,
        labels: f.labels.flatMap((l) => {
          const s = renumbered.get(`${f.page}:${l.s}`)
          return s === undefined ? [] : [{ ...l, s }]
        }),
      }))
    : []
  const pages = input.pages.map(({ page, image, width, height }): SourcePage => ({ page, image, width, height }))

  if (!adapter) {
    if (labelsOnly ? !figures.length : !segments.length && !figures.length) throw new ExtractError(labelsOnly ? 'no_pictures' : 'empty')
    const plan = labelsOnly ? planPictures(figures) : planLocally(segments, figures, { cards: settings.cards })
    show('check', 0, 1)
    const checked = verifyPlan(plan, segments, figures)
    return { source: { segments, figures, pages }, plan: { ...checked, warnings: [...notes, ...checked.warnings.filter((w) => w.code !== 'restored')] } }
  }
  if (!segments.length && !figures.length) throw new ExtractError('empty')

  // ---- Arrange. The pictures are cut out already and their words belong to them, so the model
  // gets text only; it sees pages again only where it had to read them itself.
  const measuredIds = new Set(measured.map((f) => f.id))
  const inPicture = new Set(figures.filter((f) => measuredIds.has(f.id)).flatMap((f) => f.labels.map((l) => l.s)))
  const images = new Map<number, PromptImage>()
  if (!textOnly)
    for (const p of input.pages) {
      const image = byAi.has(p.page) && settings.reader === 'ai' ? await promptImage(p) : null
      if (image) images.set(p.page, image)
    }
  const result = await organise({
    adapter,
    segments: segments.filter((s) => !inPicture.has(s.n)),
    settings,
    language: input.language,
    images: images.size ? images : null,
    sizes,
    figures: figures.map((f) => ({
      page: f.page,
      line: `${f.id}: ${f.kind}, page ${f.page}, ${measuredIds.has(f.id) ? placeOf(f, segments, inPicture) : `printed labels: ${f.labels.map((l) => l.s).join(', ') || 'none'}`}`,
    })),
    signal,
    run,
    onRequest: (done, total) => show('organise', done, total),
  })
  textOnly ||= result.textOnly
  show('check', 0, 1)

  const usable = wantPictures && (!textOnly || measured.length > 0)
  const known = usable ? figures : []
  let raw = keepMeasured(result.plan, measuredIds, images.size > 0 && !textOnly)
  if (result.unsent.length) {
    // The quota is used up. The rest is laid out here, and "Rebuild this section" can ask later.
    const rest = result.unsent.flatMap((x) => x.segments)
    const placed = new Set(raw.blocks.flatMap((b) => b.figureId ?? []))
    const restPages = new Set(rest.map((s) => s.page))
    const local = planLocally(rest, figures.filter((f) => restPages.has(f.page) && !placed.has(f.id)), { cards: settings.cards, title: !raw.blocks.length })
    raw = raw.blocks.length || raw.title ? mergePlans([raw, local]) : local
    if (!notes.some((n) => n.code === 'quota')) notes.push({ code: 'quota' })
  }
  const plan = verifyPlan(usable ? raw : withoutFigures(raw), segments, known)
  if (textOnly) notes.push({ code: 'textOnly' })
  for (const section of result.failed) {
    const first = section.segments[0]
    if (first) notes.push({ code: 'unorganised', s: first.n, detail: first.text.slice(0, 80) })
  }
  // Kept only to go on after a pause: building a finished page once more should ask afresh.
  if (!notes.some((n) => n.code === 'quota')) forgetAnswers()
  const failed = new Set(result.failed.flatMap((x) => x.segments.map((s) => s.n)))
  return {
    source: { segments, figures: known, pages },
    // One note for a whole failed section instead of one for each of its lines.
    plan: { ...plan, warnings: [...notes, ...plan.warnings.filter((w) => !(w.code === 'restored' && w.s !== undefined && failed.has(w.s)))] },
  }
}

/** Where a picture stands in the text, as the model does not see the page. */
function placeOf(f: SourceFigure, segments: readonly Segment[], inPicture: ReadonlySet<number>): string {
  const above = segments.filter((s) => s.page === f.page && !inPicture.has(s.n) && s.box && s.box.y0 < f.box.y0).at(-1)
  const words = f.labels.flatMap((l) => segments.find((s) => s.n === l.s)?.text ?? []).slice(0, 8)
  return `${above ? `below segment ${above.n}` : 'at the top of the page'}${words.length ? `, shows: ${words.join(', ').slice(0, 160)}` : ''}`
}
