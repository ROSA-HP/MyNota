import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AiError } from '@/ai/errors'
import type { GenerateRequest, ProviderAdapter } from '@/ai/types'
import { coordsFor, toBox } from '@/features/pages/build/coords'
import { mergePlans, segmentLine, splitSections } from '@/features/pages/build/organise'
import { segmentsFromRuns, type RunPage, type StyledRun } from '@/features/pages/build/pdfLayout'
import { buildPlan, estimateRequests } from '@/features/pages/build/pipeline'
import { parsePageRange, type ReadPage } from '@/features/pages/build/readSource'
import { forgetAnswers } from '@/features/pages/build/thrifty'
import { newSegment, segmentsFromText } from '@/features/pages/build/segments'
import { flagDisagreements, fromReply, namedColor } from '@/features/pages/build/transcribe'
import { DEFAULT_BUILD_SETTINGS } from '@/features/pages/build/types'

const run = (str: string, x: number, y: number, more: Partial<StyledRun> = {}): StyledRun => ({
  str,
  x,
  y,
  size: 10,
  width: str.length * 5,
  rtl: false,
  ...more,
})
const page = (runs: StyledRun[], n = 1): RunPage => ({ page: n, width: 600, height: 800, runs })

describe('reading a PDF page', () => {
  it('joins wrapped and hyphenated lines, and keeps bold words', () => {
    const segs = segmentsFromRuns([
      page([
        run('Die Zelle', 50, 760, { size: 20 }),
        run('Jede Zelle ist von einer dünnen Haut umgeben, der Zell-', 50, 720),
        run('membran. Sie lässt ', 50, 706),
        run('Wasser', 145, 706, { bold: true }),
        run(' hindurch und hält', 175, 706),
        run('andere Stoffe zurück.', 50, 692),
        run('• Der Zellkern steuert die Zelle.', 60, 660),
        run('• Die Mitochondrien liefern Energie.', 60, 646),
      ]),
    ])
    expect(segs.map((s) => s.text)).toEqual([
      'Die Zelle',
      'Jede Zelle ist von einer dünnen Haut umgeben, der Zellmembran. Sie lässt Wasser hindurch und hält andere Stoffe zurück.',
      'Der Zellkern steuert die Zelle.',
      'Die Mitochondrien liefern Energie.',
    ])
    expect(segs[0]).toMatchObject({ kind: 'heading', size: 'xl' })
    expect(segs[1]?.emphasis).toEqual([{ style: 'bold', q: 'Wasser' }])
    expect(segs[2]?.kind).toBe('bullet')
    expect(segs[0]?.box?.y0).toBeLessThan(0.06)
  })

  it('reads two columns one after the other, but a table row by row', () => {
    const long = (s: string) => s.padEnd(48, ' x')
    const cols = Array.from({ length: 7 }, (_, i) => [run(long(`Left ${i}.`), 40, 700 - i * 30), run(long(`Right ${i}.`), 330, 700 - i * 30)]).flat()
    const words = segmentsFromRuns([page(cols)]).map((s) => s.text.slice(0, 6).trim())
    expect(words.findIndex((w) => w.startsWith('Right'))).toBe(7)
    const table = Array.from({ length: 7 }, (_, i) => [run(`Name ${i}`, 60, 700 - i * 20), run(`${i * 3}`, 350, 700 - i * 20)]).flat()
    expect(segmentsFromRuns([page(table)]).slice(0, 4).map((s) => s.text)).toEqual(['Name 0', '0', 'Name 1', '3'])
  })

  it('reads Arabic lines from the right', () => {
    const segs = segmentsFromRuns([page([run('الخلية', 450, 700, { rtl: true, width: 40 }), run('هي وحدة الحياة.', 350, 700, { rtl: true, width: 95 })])])
    expect(segs.map((s) => s.text)).toEqual(['الخلية هي وحدة الحياة.'])
  })

  it('understands page ranges', () => {
    expect(parsePageRange('1-3, 5', 9)).toEqual([1, 2, 3, 5])
    expect(parsePageRange('٢-٣', 9)).toEqual([2, 3])
    expect(parsePageRange('8-12', 9)).toBeNull()
    expect(parsePageRange('x', 9)).toBeNull()
  })
})

describe('positions', () => {
  it('turns pixels and thousandths into fractions', () => {
    const size = { width: 1000, height: 1500 }
    expect(toBox([100, 150, 500, 750], size, coordsFor('anthropic'))).toEqual({ x0: 0.1, y0: 0.1, x1: 0.5, y1: 0.5 })
    expect(toBox([100, 100, 500, 500], size, coordsFor('gemini'))).toEqual({ x0: 0.1, y0: 0.1, x1: 0.5, y1: 0.5 })
    expect(toBox([5, 5, 5, 5], size, coordsFor('gemini'))).toBeNull()
  })
})

describe('sections', () => {
  it('cuts at headings and never inside a table', () => {
    const segs = Array.from({ length: 30 }, (_, i) => newSegment(i + 1, `Line ${i + 1}`, i === 8 ? { size: 'l' } : i > 14 && i < 22 ? { table: 'T1', row: i - 15, col: 0 } : {}))
    const parts = splitSections(segs, { chars: 9999, segments: 12 })
    expect(parts[0]?.segments).toHaveLength(8)
    for (const p of parts.slice(1)) {
      const first = p.segments[0]
      expect(first?.table && first.row !== 0).toBeFalsy()
    }
    expect(parts.flatMap((p) => p.segments).map((s) => s.n)).toEqual(segs.map((s) => s.n))
  })

  it('sends at most eight pages at once with pictures', () => {
    const segs = Array.from({ length: 20 }, (_, i) => newSegment(i + 1, `P${i}`, { page: i + 1 }))
    expect(splitSections(segs, { chars: 9999, segments: 99, pages: 8 }).every((p) => p.segments.length <= 8)).toBe(true)
  })

  it('writes hints the way the prompt shows them', () => {
    expect(segmentLine(newSegment(4, 'Cell', { indent: 1, size: 'xl' }))).toBe('4: Cell  [indent 1; size xl]')
    expect(segmentLine(newSegment(5, '', { table: 'T1', row: 0, col: 2, colSpan: 2, kind: 'table_cell' }))).toContain('colSpan 2; empty cell')
  })

  it('keeps block keys of different sections apart', () => {
    const plan = (s: number) => ({ title: { s }, suggestedTitle: null, blocks: [{ key: 'a', parent: null, type: 'text' as const, parts: [{ s }] }, { key: 'b', parent: 'a', type: 'text' as const, parts: [{ s }] }], figures: [], takeaways: [], omitted: [], uncertain: [] })
    const merged = mergePlans([plan(1), plan(2)])
    expect(new Set(merged.blocks.map((b) => b.key)).size).toBe(merged.blocks.length)
    expect(merged.blocks.filter((b) => b.type === 'h1')).toHaveLength(1)
    expect(merged.blocks.at(-1)?.parent).toBe('1:a')
  })
})

describe('two readings of a scan', () => {
  it('flags a number the device read differently', () => {
    const words = 'the cell membrane is made of two layers and keeps water inside at 37 degrees'
    const [ok, wrong] = flagDisagreements([newSegment(1, 'at 37 degrees'), newSegment(2, 'at 87 degrees')], new Map([[1, words]]))
    expect(ok?.check).toBeUndefined()
    expect(wrong?.check).toBe('ocr')
  })

  it('renames ids, fixes positions and reads colours', () => {
    const pages = [{ page: 4, width: 1000, height: 1000, image: { mediaType: 'image/jpeg' as const, base64: '', label: '' } }]
    const read = fromReply(
      {
        segments: [
          { n: 1, page: 1, text: 'Nucleus', kind: 'figure_label', figure: 'F1', box: [100, 100, 200, 120], emphasis: [{ q: 'Nucleus', style: 'highlighted', color: 'light yellow' }] },
        ],
        figures: [{ id: 'F1', page: 1, kind: 'diagram', box: [50, 50, 500, 500], labels: [{ s: 1, box: [100, 100, 200, 120] }] }],
        unreadable: [1],
      } as unknown as Parameters<typeof fromReply>[0],
      pages,
      coordsFor('gemini'),
      8,
      'p4.',
    )
    expect(read.segments[0]).toMatchObject({ n: 8, page: 4, figure: 'p4.F1', check: 'illegible' })
    expect(read.segments[0]?.emphasis[0]).toMatchObject({ style: 'highlight', color: '#fde047' })
    expect(read.figures[0]).toMatchObject({ id: 'p4.F1', page: 4, labels: [{ s: 8 }] })
    expect(namedColor('no colour')).toBeUndefined()
  })
})

// ------------------------------------------------------------------ whole pipeline

const segNumbers = (prompt: string) => [...(/<segments>\n([\s\S]*?)\n<\/segments>/.exec(prompt)?.[1] ?? '').matchAll(/^(\d+): /gm)].map((m) => Number(m[1]))
/** A model that puts every segment into its own paragraph. */
const plain = (prompt: string) => ({
  title: null,
  suggestedTitle: 'T',
  blocks: segNumbers(prompt).map((s) => ({ key: `b${s}`, parent: null, type: 'text', parts: [{ s }] })),
  figures: [],
  takeaways: [],
  omitted: [],
  uncertain: [],
})
const fake = (reply: (req: GenerateRequest, call: number) => unknown) => {
  const requests: GenerateRequest[] = []
  const adapter = {
    provider: 'gemini',
    model: 'fake',
    generate: vi.fn((req: GenerateRequest) => {
      requests.push(req)
      const out = reply(req, requests.length)
      return Promise.resolve({ text: typeof out === 'string' ? out : JSON.stringify(out), usage: { inputTokens: 1, outputTokens: 1 }, truncated: false, stopReason: 'stop' })
    }),
  } as unknown as ProviderAdapter
  return { adapter, requests }
}
const base = { pages: [] as ReadPage[], settings: DEFAULT_BUILD_SETTINGS, language: null }

describe('from source to checked plan', () => {
  beforeEach(forgetAnswers)

  it('puts back what the model left out', async () => {
    const { adapter } = fake((r) => {
      const p = plain(r.prompt)
      return { ...p, blocks: p.blocks.filter((b) => b.key !== 'b2') }
    })
    const { plan } = await buildPlan({ ...base, adapter, text: segmentsFromText('One line\nTwo lines\nThree lines') })
    expect(plan.blocks).toHaveLength(3)
    expect(plan.warnings).toContainEqual(expect.objectContaining({ code: 'restored', s: 2 }))
  })

  it('halves a section whose reply was cut off', async () => {
    const text = Array.from({ length: 24 }, (_, i) => `Fact number ${i + 1}`).join('\n')
    const { adapter, requests } = fake((r) => {
      if (segNumbers(r.prompt).length > 20) throw new AiError('truncated', 'too long')
      return plain(r.prompt)
    })
    const { plan } = await buildPlan({ ...base, adapter, text: segmentsFromText(text) })
    expect(requests.length).toBeGreaterThan(2)
    expect(plan.blocks).toHaveLength(24)
    expect(plan.warnings).toEqual([])
  })

  it('keeps the text of a section that cannot be organised', async () => {
    const text = Array.from({ length: 400 }, (_, i) => `Fact number ${i + 1}`).join('\n')
    const { adapter } = fake((r) => (segNumbers(r.prompt).includes(1) ? plain(r.prompt) : 'sorry'))
    const { plan } = await buildPlan({ ...base, adapter, text: segmentsFromText(text) })
    expect(plan.blocks).toHaveLength(400)
    expect(plan.warnings.map((w) => w.code)).toEqual(['unorganised'])
  })

  it('reads photos with the device alone when the model sees no images', async () => {
    const image = new Blob(['x'], { type: 'image/jpeg' })
    const { adapter, requests } = fake((r) => {
      if (r.images?.length) throw new AiError('no_images', 'text only')
      return plain(r.prompt)
    })
    const { plan, source } = await buildPlan({
      ...base,
      adapter,
      text: [],
      pages: [{ page: 1, image, width: 10, height: 10, segments: null }],
      settings: { ...DEFAULT_BUILD_SETTINGS, reader: 'ai' },
      read: () => Promise.resolve({ segments: segmentsFromText('Osmosis\nWater moves'), confidence: 90, words: 3 }),
      look: () => Promise.resolve(null),
    })
    expect(source.segments.map((s) => s.text)).toEqual(['Osmosis', 'Water moves'])
    expect(plan.warnings.some((w) => w.code === 'textOnly')).toBe(true)
    expect(requests.at(-1)?.images ?? []).toHaveLength(0)
  })

  it('stops for a wrong key instead of trying every section', async () => {
    const { adapter, requests } = fake(() => {
      throw new AiError('invalid_key', 'bad key')
    })
    await expect(buildPlan({ ...base, adapter, text: segmentsFromText('A\nB') })).rejects.toMatchObject({ kind: 'invalid_key' })
    expect(requests).toHaveLength(1)
  })

  it('estimates the number of requests', () => {
    expect(estimateRequests({ segments: 2, pages: 0, scans: 0 })).toBe(1)
    const organise = { mode: 'organise' as const }
    expect(estimateRequests({ segments: 0, pages: 26, scans: 26, settings: { ...organise, reader: 'auto' } })).toBe(4)
    expect(estimateRequests({ segments: 0, pages: 26, scans: 26, settings: { ...organise, reader: 'ai' } })).toBe(11)
    expect(estimateRequests({ segments: 0, pages: 26, scans: 26, settings: { mode: 'extract', reader: 'ai' } })).toBe(0)
  })
})
