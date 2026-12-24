import { toProviderSchema } from '@/ai/jsonSchema'
import { AiError } from '@/ai/errors'
import { PAGE_ORGANISE_SYSTEM } from '@/ai/prompts/pageOrganise.v1'
import { PagePlanBaseSchema, PagePlanSchema, type PagePlan } from '@/ai/schemas/pageOrganise'
import { generateStructured } from '@/ai/structured'
import { MAX_PROMPT_IMAGES, type PromptImage, type ProviderAdapter } from '@/ai/types'
import { coordsFor, toBox, type Coords } from './coords'
import { onceAnswered, pictureMark } from './thrifty'
import type { BuildSettings, Segment } from './types'

/** One request's share of the source. The reply is about as long as the text it arranges. */
const MAX_CHARS = 26_000
/** Large, because free quotas count requests; a section whose reply is cut off is split again. */
export const MAX_SEGMENTS = 320
const MIN_SPLIT = 6
export const ORGANISE_MAX_TOKENS = 32_000
/** Gemini's models write up to 65k tokens in one reply. */
const GEMINI_MAX_TOKENS = 60_000

export interface Section {
  segments: Segment[]
}

const isHeadingLike = (s: Segment) => s.kind === 'title' || s.kind === 'heading' || s.size === 'xl' || s.size === 'l'

/**
 * Cuts long material into sections at headings, or between pages, or between lines that start
 * something new, and never inside a table. With pictures, one section holds at most eight pages.
 */
export function splitSections(segments: readonly Segment[], limits: { chars: number; segments: number; pages?: number } = { chars: MAX_CHARS, segments: MAX_SEGMENTS }): Section[] {
  const out: Section[] = []
  let rest = [...segments]
  while (rest.length) {
    let chars = 0
    let end = 0
    const pages = new Set<number>()
    while (end < rest.length) {
      const s = rest[end]
      if (!s) break
      const more = chars + s.text.length
      const newPage = !pages.has(s.page)
      if (end > 0 && (more > limits.chars || end >= limits.segments || (newPage && pages.size >= (limits.pages ?? MAX_PROMPT_IMAGES)))) break
      chars = more
      pages.add(s.page)
      end += 1
    }
    if (end < rest.length) {
      const score = (i: number): number => {
        const a = rest[i - 1]
        const b = rest[i]
        if (!a || !b || (a.table && a.table === b.table)) return -1
        return (isHeadingLike(b) && !isHeadingLike(a) ? 3 : 0) + (a.page !== b.page ? 1 : 0) + (b.indent === 0 ? 1 : 0)
      }
      let best = end
      let bestScore = score(end)
      for (let i = end - 1; i > end * 0.5; i -= 1) if (score(i) > bestScore) [best, bestScore] = [i, score(i)]
      // A table longer than a section has to be cut somewhere after all.
      end = Math.max(1, best)
    }
    out.push({ segments: rest.slice(0, end) })
    rest = rest.slice(end)
  }
  return out
}

/** `4: text  [page 1, indent 1]`: the form the prompt's example shows. */
export function segmentLine(s: Segment): string {
  const hints: string[] = []
  if (s.kind !== 'text' && s.kind !== 'number') hints.push(s.kind.replace('_', ' '))
  if (s.indent) hints.push(`indent ${s.indent}`)
  if (s.size !== 'm') hints.push(`size ${s.size}`)
  if (s.marker && s.kind !== 'bullet') hints.push('bullet')
  if (s.table) {
    hints.push(`table ${s.table} row ${s.row ?? 0} col ${s.col ?? 0}`)
    if ((s.rowSpan ?? 1) > 1) hints.push(`rowSpan ${s.rowSpan}`)
    if ((s.colSpan ?? 1) > 1) hints.push(`colSpan ${s.colSpan}`)
    if (s.header) hints.push('header')
    if (!s.text) hints.push('empty cell')
  }
  if (s.figure) hints.push(`figure ${s.figure}`)
  if (s.latex) hints.push(`latex ${s.latex}`)
  if (s.emphasis.length)
    hints.push(`emphasis ${s.emphasis.slice(0, 6).map((e) => `${e.style} "${e.q.slice(0, 60)}"`).join(', ')}`)
  return `${s.n}: ${s.text}${hints.length ? `  [${hints.join('; ')}]` : ''}`
}

export function organisePrompt(input: {
  segments: readonly Segment[]
  settings: BuildSettings
  language: string | null
  outline: readonly string[]
  figures: readonly string[]
}): string {
  let page = 0
  const lines = input.segments.map((s) => {
    const head = s.page !== page ? `(page ${s.page})\n` : ''
    page = s.page
    return head + segmentLine(s)
  })
  const { cards, keywordGaps, takeaways, figures } = input.settings
  return [
    `<segments>\n${lines.join('\n')}\n</segments>`,
    input.figures.length ? `<known_figures>\nAlready cut out. Place each one with a "figure" block and its "figureId"; do not repeat them in "figures".\n${input.figures.join('\n')}\n</known_figures>` : '',
    `<previous_outline>\n${input.outline.join('\n') || 'none: this is the beginning'}\n</previous_outline>`,
    `<settings>\n${JSON.stringify({ cards, keywordGaps, takeaways, figures, language: input.language ?? 'as written' })}\n</settings>`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

const jsonSchema = toProviderSchema(PagePlanBaseSchema)

/** Figure positions as fractions, whatever the model counts in. */
export function planToFractions(plan: PagePlan, sizes: ReadonlyMap<number, { width: number; height: number }>, coords: Coords): PagePlan {
  return {
    ...plan,
    figures: plan.figures.map((f) => {
      const size = sizes.get(f.page) ?? { width: 1, height: 1 }
      const fix = (raw: readonly number[]) => {
        const b = toBox(raw, size, coords)
        return b ? [b.x0, b.y0, b.x1, b.y1] : []
      }
      const whole = f.labels?.every((l) => l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1)
      return {
        ...f,
        box: fix(f.box),
        printedLabels: f.printedLabels?.map((l) => ({ ...l, box: fix(l.box) })),
        labels: whole
          ? f.labels
          : f.labels?.map((l) => ({ ...l, x: coords.toFraction(l.x, size.width), y: coords.toFraction(l.y, size.height) })),
      }
    }),
  }
}

/** Plans of several sections become one; keys and figure names stay apart. */
export function mergePlans(plans: readonly PagePlan[]): PagePlan {
  const out: PagePlan = { title: null, suggestedTitle: null, blocks: [], figures: [], takeaways: [], omitted: [], uncertain: [] }
  plans.forEach((p, i) => {
    const key = (k: string) => (plans.length > 1 ? `${i}:${k}` : k)
    // Only the first section can hold the page's title; a later one is a heading.
    if (p.title && !out.title && i === 0) out.title = p.title
    else if (p.title) out.blocks.push({ key: key('title'), parent: null, type: 'h1', parts: [p.title] })
    out.suggestedTitle ??= p.suggestedTitle
    out.blocks.push(...p.blocks.map((b) => ({ ...b, key: key(b.key), parent: b.parent ? key(b.parent) : null })))
    for (const f of p.figures) if (!out.figures.some((x) => x.id === f.id)) out.figures.push(f)
    out.takeaways.push(...p.takeaways)
    out.omitted.push(...p.omitted)
    out.uncertain.push(...p.uncertain)
  })
  return out
}

export interface OrganiseInput {
  adapter: ProviderAdapter
  segments: readonly Segment[]
  settings: BuildSettings
  language: string | null
  /** Page pictures by page number, or null when the model reads no images. */
  images: ReadonlyMap<number, PromptImage> | null
  sizes: ReadonlyMap<number, { width: number; height: number }>
  /** One line per figure that the transcription found. */
  figures?: ReadonlyArray<{ page: number; line: string }>
  signal?: AbortSignal
  onRequest?: (done: number, total: number) => void
  run?: <T>(job: () => Promise<T>) => Promise<T>
  /** Asks again even if this section was answered before. */
  fresh?: boolean
}

export interface OrganiseResult {
  plan: PagePlan
  /** Sections that failed: their text is on the page as it was, without a layout. */
  failed: Section[]
  /** Sections that were not sent any more because the quota is used up or the service is down. */
  unsent: Section[]
  /** The model turned out to read no images. */
  textOnly: boolean
}

/** The rest of the page is worth having without the AI, rather than nothing at all. */
const outOfQuota = (e: unknown) => e instanceof AiError && ['rate_limited', 'overloaded', 'network'].includes(e.kind)

/** A gap in the plan is filled from the source later, so a failed section costs layout, not text. */
const nothing = (): PagePlan => ({ title: null, suggestedTitle: null, blocks: [], figures: [], takeaways: [], omitted: [], uncertain: [] })

const worthStopping = (e: unknown) =>
  !(e instanceof AiError) || !['invalid_output', 'truncated', 'blocked', 'too_long', 'bad_request', 'unknown'].includes(e.kind)

export async function organise(input: OrganiseInput): Promise<OrganiseResult> {
  const coords = coordsFor(input.adapter.provider)
  const system = PAGE_ORGANISE_SYSTEM.replaceAll('{{coords}}', coords.text)
  const run = input.run ?? ((job) => job())
  const outline: string[] = []
  const failed: Section[] = []
  const plans: PagePlan[] = []
  let images = input.images
  const unsent: Section[] = []
  const limits = { chars: MAX_CHARS, segments: MAX_SEGMENTS, pages: images ? MAX_PROMPT_IMAGES : Infinity }
  const queue = splitSections(input.segments, limits)
  let done = 0

  const ask = (section: Section): Promise<PagePlan> => {
    const pages = [...new Set(section.segments.map((s) => s.page))]
    const pictures = images ? pages.flatMap((p) => images?.get(p) ?? []).slice(0, MAX_PROMPT_IMAGES) : []
    const prompt = organisePrompt({
      segments: section.segments,
      settings: input.settings,
      language: input.language,
      outline,
      figures: (input.figures ?? []).filter((f) => pages.includes(f.page)).map((f) => f.line),
    })
    const request = () => run(async () => {
      const result = await generateStructured({
        adapter: input.adapter,
        system,
        prompt,
        images: pictures,
        schema: PagePlanSchema,
        jsonSchema,
        maxOutputTokens: input.adapter.provider === 'gemini' ? GEMINI_MAX_TOKENS : ORGANISE_MAX_TOKENS,
        signal: input.signal,
      })
      return planToFractions(result.data, input.sizes, coords)
    })
    return input.fresh ? request() : onceAnswered([input.adapter.provider, 'organise', prompt, ...pictures.map((p) => pictureMark(p.base64))], request)
  }

  while (queue.length) {
    const section = queue.shift()
    if (!section) break
    input.onRequest?.(done, done + queue.length + 1)
    try {
      const plan = await ask(section)
      plans.push(plan)
      const byN = new Map(section.segments.map((s) => [s.n, s.text]))
      for (const b of plan.blocks)
        if (/^h[1-4]$/.test(b.type)) outline.push(`${'#'.repeat(Number(b.type[1]))} ${b.parts.map((p) => p.q ?? byN.get(p.s) ?? '').join(' ')}`)
      if (outline.length > 40) outline.splice(0, outline.length - 40)
    } catch (e) {
      if (e instanceof AiError && e.kind === 'no_images' && images) {
        images = null
        queue.unshift(section)
        continue
      }
      if (!input.signal?.aborted && outOfQuota(e)) {
        unsent.push(section, ...queue.splice(0))
        break
      }
      if (input.signal?.aborted || worthStopping(e)) throw e
      // Too long for one reply: two halves, each cut where something new begins.
      const n = section.segments.length
      if (e instanceof AiError && (e.kind === 'truncated' || e.kind === 'too_long') && n >= MIN_SPLIT) {
        const chars = section.segments.reduce((sum, s) => sum + s.text.length, 0)
        queue.unshift(...splitSections(section.segments, { ...limits, chars: Math.ceil(chars * 0.6), segments: Math.ceil(n * 0.6) }))
        continue
      }
      failed.push(section)
      plans.push(nothing())
    }
    done += 1
  }
  input.onRequest?.(done, done)
  if (failed.length && plans.every((p) => !p.blocks.length && !p.title))
    throw new AiError('invalid_output', 'No part of the material could be organised.')
  return { plan: mergePlans(plans), failed, unsent, textOnly: Boolean(input.images) && images === null }
}
