import type { ProviderAdapter } from '@/ai/types'
import type { PageJsonContent } from '@/lib/database.types'
import { pageCardDrafts } from '@/features/pages/cards/pageCardDrafts'
import { assemblePage, compareWithSource, type FigureCrop } from '@/features/pages/build/assemble'
import { buildPlan, type BuildResult } from '@/features/pages/build/pipeline'
import type { ReadPage } from '@/features/pages/build/readSource'
import { segmentsFromHtml, segmentsFromText } from '@/features/pages/build/segments'
import { DEFAULT_BUILD_SETTINGS } from '@/features/pages/build/types'
import { missingWords, wordsOf } from '@/features/pages/build/words'

/** One source of the page builder's test set (tests/prompt-set/samples/pages/*.json). */
export interface PageBuildSample {
  id: string
  language: 'en' | 'ar' | 'de'
  text?: string
  html?: string
  /** Pictures to be read by the model; `truth` is what is printed on them. */
  images?: Array<{ file: string; width: number; height: number }>
  truth?: string
  expect: {
    /** Node types the page should have. */
    types: string[]
    /** How many flashcards make sense, from and to. */
    cards: [number, number]
    fronts?: string[]
    /** Text and the heading it belongs under. */
    under?: Array<[string, string]>
    /** Texts in their reading order. */
    order?: string[]
    questions?: number
    figures?: number
    printedLabels?: number
    /** Cells that span more than one row or column. */
    merged?: number
    /** Sentences that must stay on the page as they are. */
    keeps?: string[]
  }
}

export interface PageBuildScore {
  id: string
  /** Share of the source's words on the page. Anything below 1 is a failure of the builder. */
  complete: number
  /** Share of the lines that the model placed itself, before code put the rest back. */
  placed: number
  types: number
  hierarchy: number
  cards: number
  score: number
  problems: string[]
  seconds: number
  error?: string
}

const flat = (s: string) => wordsOf(s).join(' ')
const share = (hits: number, all: number) => (all ? hits / all : 1)

interface Line {
  text: string
  /** Headings above the line. */
  above: string[]
}

function readPage(doc: PageJsonContent) {
  const types = new Map<string, number>()
  const lines: Line[] = []
  let merged = 0
  let headings: Array<{ level: number; text: string }> = []
  const textOf = (n: PageJsonContent): string => n.text ?? (typeof n.attrs?.src === 'string' && n.type?.startsWith('math') ? n.attrs.src : (n.content ?? []).map(textOf).join(''))
  const walk = (n: PageJsonContent) => {
    if (n.type) types.set(n.type, (types.get(n.type) ?? 0) + 1)
    if (Number(n.attrs?.colspan ?? 1) > 1 || Number(n.attrs?.rowspan ?? 1) > 1) merged += 1
    if (n.type === 'heading') {
      const level = Number(n.attrs?.level) || 1
      headings = [...headings.filter((h) => h.level < level), { level, text: flat(textOf(n)) }]
    }
    if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'mathBlock' || n.type === 'detailsSummary')
      lines.push({ text: flat(textOf(n).replace(/\{\{|\}\}/g, '')), above: headings.map((h) => h.text) })
    for (const c of n.content ?? []) walk(c)
  }
  walk(doc)
  return { types, lines, merged }
}

/** Scores a finished plan the way the app would show it. */
export function scorePageBuild(sample: PageBuildSample, result: BuildResult): Omit<PageBuildScore, 'seconds'> {
  const { source, plan } = result
  const { expect: want } = sample
  const problems: string[] = []
  // The pictures are not cut out here; the page only has to say where they go.
  const crops = new Map(plan.figures.map((f): [string, FigureCrop] => [f.id, { mediaId: f.id, nw: 400, nh: 300 }]))
  const page = assemblePage({ plan, segments: source.segments, settings: DEFAULT_BUILD_SETTINGS, strings: { answer: 'Answer', takeaways: 'Key takeaways', untitled: 'Untitled' }, crops })

  // ---- Completeness: against the segments always, against the print for pictures.
  const all = source.segments.flatMap((s) => wordsOf(s.text))
  const lost = compareWithSource({ doc: page.doc, title: page.title, segments: source.segments, plan })
  const printed = sample.truth ? wordsOf(sample.truth) : []
  const unread = missingWords(printed, all)
  const complete = share(all.length + printed.length - lost.length - unread.length, all.length + printed.length)
  if (lost.length) problems.push(`not on the page: ${lost.slice(0, 8).join(' ')}`)
  if (unread.length) problems.push(`not read: ${unread.slice(0, 8).join(' ')}`)
  const restored = plan.warnings.filter((w) => w.code === 'restored').length
  if (restored) problems.push(`${restored} lines skipped by the model`)
  const whole = flat([page.title, ...readPage(page.doc).lines.map((l) => l.text)].join(' '))
  for (const k of want.keeps ?? []) if (!whole.includes(flat(k))) problems.push(`changed: ${k.slice(0, 40)}`)

  // ---- Block types.
  const { types, lines, merged } = readPage(page.doc)
  const checks: Array<[boolean, string]> = want.types.map((x) => [types.has(x), `no ${x}`])
  const labels = plan.figures.reduce((n, f) => n + f.printedLabels.length, 0)
  if (want.questions !== undefined) {
    const asked = lines.filter((l) => /^ex\s?\d+/i.test(l.text)).length
    checks.push([asked === want.questions, `${asked} questions instead of ${want.questions}`])
  }
  if (want.figures !== undefined) checks.push([plan.figures.length === want.figures, `${plan.figures.length} figures instead of ${want.figures}`])
  if (want.printedLabels !== undefined) checks.push([labels === want.printedLabels, `${labels} printed labels instead of ${want.printedLabels}`])
  if (want.merged !== undefined) checks.push([merged === want.merged, `${merged} merged cells instead of ${want.merged}`])
  const typeScore = share(checks.filter(([ok]) => ok).length, checks.length)
  problems.push(...checks.filter(([ok]) => !ok).map(([, why]) => why))

  // ---- Hierarchy and order.
  const nesting = (want.under ?? []).map(([text, head]): [boolean, string] => [
    lines.some((l) => l.text.includes(flat(text)) && l.above.includes(flat(head))),
    `"${text.slice(0, 30)}" is not under "${head}"`,
  ])
  const places = (want.order ?? []).map((x) => whole.indexOf(flat(x)))
  places.slice(1).forEach((p, i) => nesting.push([p > (places[i] ?? -1) && (places[i] ?? -1) >= 0, `out of order: ${want.order?.[i + 1] ?? ''}`]))
  const hierarchy = share(nesting.filter(([ok]) => ok).length, nesting.length)
  problems.push(...nesting.filter(([ok]) => !ok).map(([, why]) => why))

  // ---- Cards: a sensible number, short fronts, the expected ones.
  const cards = pageCardDrafts(page.doc, 'pg')
  const [min, max] = want.cards
  const cardChecks: Array<[boolean, string]> = [
    [cards.length >= min && cards.length <= max, `${cards.length} cards instead of ${min} to ${max}`],
    [cards.every((c) => c.type === 'cloze' || c.front.length <= 120), 'a card front is longer than 120 characters'],
    ...(want.fronts ?? []).map((x): [boolean, string] => [cards.some((c) => flat(c.front) === flat(x)), `no card for "${x}"`]),
  ]
  const cardScore = share(cardChecks.filter(([ok]) => ok).length, cardChecks.length)
  problems.push(...cardChecks.filter(([ok]) => !ok).map(([, why]) => why))

  const placed = 1 - share(restored, source.segments.length)
  return {
    id: sample.id,
    complete,
    placed,
    types: typeScore,
    hierarchy,
    cards: cardScore,
    // Without all of the source nothing else counts.
    score: complete < 1 ? 0 : Math.round(100 * (0.4 * placed + 0.25 * typeScore + 0.2 * hierarchy + 0.15 * cardScore)),
    problems,
  }
}

export async function runPageBuildSample(adapter: ProviderAdapter, sample: PageBuildSample, readImage: (file: string) => Uint8Array<ArrayBuffer>): Promise<PageBuildScore> {
  const started = Date.now()
  const seconds = () => Math.round((Date.now() - started) / 100) / 10
  try {
    const pages = (sample.images ?? []).map(
      (x, i): ReadPage => ({ page: i + 1, image: new Blob([readImage(x.file)], { type: 'image/jpeg' }), width: x.width, height: x.height, segments: null }),
    )
    const text = sample.html ? segmentsFromHtml(sample.html) : segmentsFromText(sample.text ?? '')
    // The second reading on the device needs a browser; without it nothing is flagged.
    const result = await buildPlan({ adapter, text, pages, settings: { ...DEFAULT_BUILD_SETTINGS, reader: 'ai' }, language: sample.language, read: () => Promise.resolve({ segments: [], confidence: 0, words: 0 }), look: () => Promise.resolve(null) })
    return { ...scorePageBuild(sample, result), seconds: seconds() }
  } catch (e) {
    return { id: sample.id, complete: 0, placed: 0, types: 0, hierarchy: 0, cards: 0, score: 0, problems: [], seconds: seconds(), error: e instanceof Error ? e.message : String(e) }
  }
}

export function pageBuildTable(model: string, results: readonly PageBuildScore[]): string {
  const pct = (n: number) => `${Math.floor(n * 100)}%`
  const avg = results.length ? Math.round(results.reduce((n, r) => n + r.score, 0) / results.length) : 0
  return [
    `### Page builder, ${model}: average score ${avg}`,
    '',
    '| Source | Score | Complete | Placed by the model | Block types | Hierarchy | Cards | Time | Notes |',
    '|---|---|---|---|---|---|---|---|---|',
    ...results.map((r) => `| ${r.id} | ${r.score} | ${pct(r.complete)} | ${pct(r.placed)} | ${pct(r.types)} | ${pct(r.hierarchy)} | ${pct(r.cards)} | ${r.seconds}s | ${(r.error ?? r.problems.join('; ')).replace(/\|/g, '/')} |`),
  ].join('\n')
}
