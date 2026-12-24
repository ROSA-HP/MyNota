import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AiError } from '@/ai/errors'
import type { GenerateRequest, ProviderAdapter } from '@/ai/types'
import { segmentsFromWords } from '@/features/pages/build/deviceRead'
import { addMissedLabels, figuresOfPage, inkGrid, type InkGrid } from '@/features/pages/build/figureDetect'
import { planLocally } from '@/features/pages/build/localPlan'
import { buildPlan } from '@/features/pages/build/pipeline'
import type { ReadPage } from '@/features/pages/build/readSource'
import { newSegment, segmentsFromText } from '@/features/pages/build/segments'
import { forgetAnswers, onceAnswered, ThriftyAdapter } from '@/features/pages/build/thrifty'
import { DEFAULT_BUILD_SETTINGS } from '@/features/pages/build/types'

type Area = [x0: number, y0: number, x1: number, y1: number]
/** A white page with dark boxes, 400 by 600 pixels. */
function drawn(areas: Area[], paper = 255) {
  const [width, height] = [400, 600]
  const data = new Uint8ClampedArray(width * height * 4).fill(paper)
  for (const [x0, y0, x1, y1] of areas)
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) data.set([20, 20, 20, 255], (y * width + x) * 4)
  return { width, height, data }
}
const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0: x0 / 400, y0: y0 / 600, x1: x1 / 400, y1: y1 / 600 })
/** The outline of a rectangle, as a drawing has it. */
const outline = (x0: number, y0: number, x1: number, y1: number, t = 6): Area[] => [
  [x0, y0, x1, y0 + t],
  [x0, y1 - t, x1, y1],
  [x0, y0, x0 + t, y1],
  [x1 - t, y0, x1, y1],
]

describe('labels that a pointer line touches', () => {
  const figure = () => ({ id: 'd1.1', page: 1, kind: 'figure', box: box(50, 100, 350, 400), labels: [{ s: 2, box: box(250, 120, 300, 135) }] })
  const known = [
    newSegment(1, 'A sentence above the drawing.', { box: box(30, 40, 370, 60) }),
    newSegment(2, 'Retina', { box: box(250, 120, 300, 135), figure: 'd1.1', kind: 'figure_label' }),
  ]

  it('adds what only the second look found', () => {
    const f = figure()
    const out = addMissedLabels(f, known, [
      newSegment(1, 'Lens', { box: box(60, 120, 90, 135) }),
      newSegment(2, 'Retina', { box: box(251, 121, 299, 136) }),
      newSegment(3, 'Outside', { box: box(60, 500, 90, 515) }),
    ])
    expect(out.map((s) => s.text)).toEqual([...known.map((s) => s.text), 'Lens'])
    expect(out[2]).toMatchObject({ n: 3, figure: 'd1.1', kind: 'figure_label', page: 1 })
    expect(f.labels.map((l) => l.s)).toEqual([2, 3])
  })
})

describe('finding pictures without AI', () => {
  it('finds a drawing with its labels and leaves the text alone', () => {
    const segs = [
      newSegment(1, 'The cell is the smallest unit of life and has many parts.', { box: box(30, 40, 370, 60) }),
      newSegment(2, 'Nucleus', { box: box(150, 260, 210, 275) }),
      newSegment(3, 'Figure 1: an animal cell', { box: box(100, 420, 300, 435) }),
    ]
    const areas: Area[] = [...outline(100, 200, 300, 400), [130, 300, 180, 360], ...segs.map((s): Area => [s.box!.x0 * 400, s.box!.y0 * 600, s.box!.x1 * 400, s.box!.y1 * 600])]
    const { figures, segments } = figuresOfPage(4, inkGrid(drawn(areas)), segs)
    expect(figures).toHaveLength(1)
    expect(figures[0]).toMatchObject({ id: 'd4.1', page: 4, labels: [{ s: 2 }] })
    expect(figures[0]?.box.x0).toBeCloseTo(0.25, 1)
    expect(figures[0]?.box.y1).toBeCloseTo(0.667, 1)
    expect(segments.map((s) => s.figure ?? null)).toEqual([null, 'd4.1', null])
  })

  it('takes neither rules, nor a frame around text, nor grey paper for a picture', () => {
    const lines = Array.from({ length: 9 }, (_, i) => newSegment(i + 1, 'A line of text that is long enough to be a sentence.', { box: box(45, 110 + i * 20, 355, 124 + i * 20) }))
    const areas: Area[] = [[20, 60, 380, 62], ...outline(30, 100, 370, 300, 4), ...lines.map((s): Area => [s.box!.x0 * 400, s.box!.y0 * 600, s.box!.x1 * 400, s.box!.y1 * 600])]
    expect(figuresOfPage(1, inkGrid(drawn(areas, 190)), lines).figures).toEqual([])
  })
})

describe('reading a scan on the device', () => {
  it('joins words into lines and tells headings by their size', () => {
    const line = (text: string, y: number, h: number, x = 50) =>
      text.split(' ').map((t, i) => ({ text: t, confidence: 92, x0: x + i * h * 3, x1: x + i * h * 3 + h * 2.7, baseline: y, lineHeight: h }))
    const words = [
      ...line('Cell Biology', 90, 50),
      ...line('Every cell has a wall', 200, 20),
      ...line('that keeps it safe', 226, 22),
      ...line('More about the parts', 330, 21),
      { text: '~', confidence: 5, x0: 500, x1: 505, baseline: 700, lineHeight: 20 },
    ]
    const segs = segmentsFromWords(words, { page: 1, width: 800, height: 1000 })
    expect(segs[0]).toMatchObject({ text: 'Cell Biology', kind: 'heading' })
    expect(segs.slice(1).every((s) => s.kind !== 'heading')).toBe(true)
    expect(segs.map((s) => s.text).join(' ')).toContain('Every cell has a wall that keeps it safe')
    expect(segs.some((s) => s.text.includes('~'))).toBe(false)
  })
})

describe('reading an Arabic scan', () => {
  it('knows the bullet at the right end and ignores the specks above a line', () => {
    const w = (text: string, x0: number, x1: number, baseline: number, lineHeight = 35, confidence = 90) => ({ text, x0, x1, baseline, lineHeight, confidence })
    const words = [
      w('-', 896, 909, 92, 13, 70),
      w('النواة', 1030, 1079, 434),
      w('تتحكم', 965, 1021, 434),
      w('٠', 1091, 1098, 434, 35, 49),
      w('الميتوكوندريا', 950, 1079, 484),
      w('الطاقة', 890, 940, 484),
      w('٠', 1091, 1098, 484, 35, 80),
    ]
    const segs = segmentsFromWords(words, { page: 1, width: 1200, height: 1568 })
    expect(segs.map((s) => [s.text, s.kind])).toEqual([
      ['النواة تتحكم', 'bullet'],
      ['الميتوكوندريا الطاقة', 'bullet'],
    ])
  })
})

describe('laying a page out without AI', () => {
  it('builds headings, nested bullets, tables and cards', () => {
    const at = (y: number, x = 0.1, w = 0.3) => ({ x0: x, x1: x + w, y0: y, y1: y + 0.02 })
    const segs = [
      newSegment(1, 'Osmosis', { size: 'xl', kind: 'heading', box: at(0.1) }),
      newSegment(2, 'Basics', { size: 'l', kind: 'heading', box: at(0.15) }),
      newSegment(3, 'Water moves', { marker: '•', kind: 'bullet', box: at(0.2) }),
      newSegment(4, 'through the membrane', { marker: '–', kind: 'bullet', indent: 1, box: at(0.23) }),
      newSegment(5, 'Solvent: the liquid that dissolves', { box: at(0.27) }),
      newSegment(6, 'Name', { box: at(0.4, 0.1, 0.1) }),
      newSegment(7, 'Size', { box: at(0.4, 0.6, 0.1) }),
      newSegment(8, 'Cell', { box: at(0.44, 0.1, 0.1) }),
      newSegment(9, '10', { box: at(0.44, 0.6, 0.1) }),
      newSegment(10, '3', { box: at(0.95, 0.5, 0.02) }),
    ]
    const plan = planLocally(segs, [], { cards: true })
    expect(plan.title).toEqual({ s: 1 })
    expect(plan.blocks.map((b) => b.type)).toEqual(['h2', 'bullet', 'bullet', 'text', 'table'])
    expect(plan.blocks[2]?.parent).toBe(plan.blocks[1]?.key)
    expect(plan.blocks[3]?.card).toMatchObject({ front: 'Solvent', back: 'the liquid that dissolves' })
    expect(plan.blocks[4]?.rows).toHaveLength(2)
    expect(plan.omitted).toEqual([{ s: 10, reason: 'page_number' }])
  })
})

// ------------------------------------------------------------------ quota

const segNumbers = (prompt: string) => [...(/<segments>\n([\s\S]*?)\n<\/segments>/.exec(prompt)?.[1] ?? '').matchAll(/^(\d+): /gm)].map((m) => Number(m[1]))
const plain = (prompt: string) => ({
  title: null,
  suggestedTitle: 'T',
  blocks: segNumbers(prompt).map((s) => ({ key: `b${s}`, parent: null, type: 'text', parts: [{ s }] })),
  figures: [],
  takeaways: [],
  omitted: [],
  uncertain: [],
})
const model = (name: string, reply: (req: GenerateRequest) => unknown) => {
  const requests: GenerateRequest[] = []
  const adapter = {
    provider: 'gemini',
    model: name,
    generate: vi.fn(async (req: GenerateRequest) => {
      requests.push(req)
      return { text: JSON.stringify(await reply(req)) }
    }),
  } as unknown as ProviderAdapter
  return { adapter, requests }
}
const used = () => new AiError('rate_limited', 'Quota exceeded: GenerateRequestsPerDayPerProjectPerModel', { final: true })
const scan = (page: number): ReadPage => ({ page, image: new Blob(['x'], { type: 'image/jpeg' }), width: 100, height: 100, segments: null })
const look = (): Promise<InkGrid | null> => Promise.resolve(null)
const reads = (confidence: number) => (p: ReadPage) =>
  Promise.resolve({ segments: segmentsFromText(`Page ${p.page} first fact\nPage ${p.page} second fact`), confidence, words: 8 })

describe('sparing a free quota', () => {
  beforeEach(forgetAnswers)

  it('needs one request, without pictures, for 26 scans that the device can read', async () => {
    const { adapter, requests } = model('a', (r) => plain(r.prompt))
    const { plan } = await buildPlan({ adapter, text: [], pages: Array.from({ length: 26 }, (_, i) => scan(i + 1)), settings: DEFAULT_BUILD_SETTINGS, language: 'en', read: reads(93), look })
    expect(requests).toHaveLength(1)
    expect(requests[0]?.images ?? []).toHaveLength(0)
    expect(plan.blocks).toHaveLength(52)
  })

  it('sends only the pages that the device cannot read', async () => {
    const { adapter, requests } = model('a', (r) =>
      r.images?.length ? { segments: [{ n: 1, page: 2, text: 'Handwritten', kind: 'text' }], figures: [], unreadable: [] } : plain(r.prompt),
    )
    const read = (p: ReadPage) => reads(p.page === 2 ? 30 : 95)(p)
    const { source } = await buildPlan({ adapter, text: [], pages: [scan(1), scan(2), scan(3)], settings: DEFAULT_BUILD_SETTINGS, language: 'en', read, look })
    expect(requests[0]?.images?.map((i) => i.label)).toEqual(['Page 2'])
    expect(requests).toHaveLength(2)
    expect(source.segments.map((s) => s.page)).toEqual([1, 1, 2, 3, 3])
  })

  it('finishes the page on the device when the quota is used up', async () => {
    const { adapter } = model('a', () => {
      throw used()
    })
    const { plan } = await buildPlan({ adapter, text: segmentsFromText('One fact\nAnother fact'), pages: [], settings: DEFAULT_BUILD_SETTINGS, language: 'en' })
    expect(plan.blocks).toHaveLength(2)
    expect(plan.warnings.map((w) => w.code)).toEqual(['quota'])
  })

  it('works without any model in the modes without AI', async () => {
    const { plan } = await buildPlan({ adapter: null, text: segmentsFromText('One fact'), pages: [], settings: { ...DEFAULT_BUILD_SETTINGS, mode: 'extract' }, language: null })
    expect(plan.blocks).toHaveLength(1)
    await expect(buildPlan({ adapter: null, text: [], pages: [scan(1)], settings: { ...DEFAULT_BUILD_SETTINGS, mode: 'pictures' }, language: null, read: reads(90), look })).rejects.toMatchObject({ kind: 'no_pictures' })
  })

  it('goes on with the next model when one is used up, and stays there', async () => {
    const a = model('a', () => {
      throw used()
    })
    const b = model('b', () => ({ ok: true }))
    const thrifty = new ThriftyAdapter([a.adapter, b.adapter])
    const req = { system: '', prompt: '', jsonSchema: {} } as GenerateRequest
    await thrifty.generate(req)
    await thrifty.generate(req)
    expect([a.requests.length, b.requests.length, thrifty.model]).toEqual([1, 2, 'b'])
  })

  it('gives up a request that hangs, but reports a cancel as a cancel', async () => {
    const hang = model('a', (r) => new Promise((_, no) => r.signal?.addEventListener('abort', () => no(new DOMException('Aborted', 'AbortError')))))
    const req = { system: '', prompt: '', jsonSchema: {} } as GenerateRequest
    await expect(new ThriftyAdapter([hang.adapter], 5).generate(req)).rejects.toMatchObject({ kind: 'overloaded' })
    const ctrl = new AbortController()
    const cancelled = new ThriftyAdapter([hang.adapter], 5000).generate({ ...req, signal: ctrl.signal })
    ctrl.abort()
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('does not ask twice for an answer it has', async () => {
    const ask = vi.fn(() => Promise.resolve({ n: 1 }))
    await onceAnswered(['x'], ask)
    expect(await onceAnswered(['x'], ask)).toEqual({ n: 1 })
    expect(ask).toHaveBeenCalledTimes(1)
  })
})
