import { describe, expect, it, vi } from 'vitest'
import { ElementReplySchema, type ElementOp } from '@/ai/schemas/pageElement'
import type { GenerateRequest, ProviderAdapter } from '@/ai/types'
import type { PageJsonContent } from '@/lib/database.types'
import { applyOperations, emptyState } from '@/features/pages/ai/elementOps'
import { askElement } from '@/features/pages/ai/runElementAi'
import { plainText, readGrid, writeGrid } from '@/features/pages/ai/tableGrid'
import { getPageSchema } from '@/features/pages/editor/extensions'
import { extractTableMatrix } from '@/features/pages/editor/TableNodes'
import { readChart } from '@/features/pages/chart/chartData'

const cell = (text: string, header = false, attrs = {}): PageJsonContent => ({
  type: header ? 'tableHeader' : 'tableCell',
  attrs,
  content: [{ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }],
})
const table = (rows: string[][]): PageJsonContent => ({
  type: 'table',
  attrs: { uid: 't1' },
  content: rows.map((r, i) => ({ type: 'tableRow', content: r.map((c) => cell(c, i === 0)) })),
})
const BASE = table([
  ['Planet', 'Mass'],
  ['Mars', '0.64'],
  ['Earth', '5.97'],
  ['Venus', '4.87'],
])
const op = (o: Partial<ElementOp> & { op: ElementOp['op'] }): ElementOp => ElementReplySchema.shape.operations.element.parse(o)
const ctx = { sourceText: 'Mars Earth Venus Jupiter 1898 Mass heavy', explanationTitle: 'AI explanation' }
const run = (node: PageJsonContent, ops: ElementOp[], more = {}) => applyOperations(emptyState(node), ops, { ...ctx, ...more })
const rows = (n: PageJsonContent) => extractTableMatrix(n)
const valid = (n: PageJsonContent) => getPageSchema().nodeFromJSON({ type: 'doc', content: [n] }).check()

describe('table operations', () => {
  it('adds, moves, deletes and sorts rows and columns', () => {
    const r = run(BASE, [
      op({ op: 'add_row', values: ['Jupiter', '1898'] }),
      op({ op: 'sort', col: 1, descending: true }),
      op({ op: 'move_column', from: 1, to: 0 }),
      op({ op: 'delete_row', index: 4 }),
    ])
    expect(r.rejected).toEqual([])
    expect(rows(r.state.node)).toEqual([['Mass', 'Planet'], ['1898', 'Jupiter'], ['5.97', 'Earth'], ['4.87', 'Venus']])
    valid(r.state.node)
  })

  it('merges without losing a word, splits again, and refuses to move through a merged cell', () => {
    const merged = run(BASE, [op({ op: 'merge', row: 1, col: 0, rowSpan: 2, colSpan: 1 })]).state.node
    expect(plainText(readGrid(merged).cells.find((c) => c.rs === 2)?.content ?? [])).toBe('Mars Earth')
    valid(merged)
    expect(run(merged, [op({ op: 'move_row', from: 1, to: 3 })]).rejected[0]?.reason).toBe('merged')
    const split = run(merged, [op({ op: 'split', row: 2, col: 0 })]).state.node
    expect(readGrid(split).cells).toHaveLength(8)
    expect(run(BASE, [op({ op: 'merge', row: 3, col: 1, rowSpan: 2, colSpan: 1 })]).rejected[0]?.reason).toBe('place')
  })

  it('keeps merged cells whole when a row is added inside or deleted from them', () => {
    const merged = run(BASE, [op({ op: 'merge', row: 1, col: 0, rowSpan: 2, colSpan: 1 })]).state.node
    const more = run(merged, [op({ op: 'add_row', index: 2, values: [] })]).state.node
    expect(readGrid(more).cells.find((c) => c.r === 1 && c.c === 0)?.rs).toBe(3)
    const less = run(merged, [op({ op: 'delete_row', index: 1 })]).state.node
    expect(readGrid(less).rows).toBe(3)
    expect(JSON.stringify(less)).toContain('Mars')
    valid(more)
    valid(less)
  })

  it('swaps rows and columns, splits a column, sets header, align and fill', () => {
    expect(rows(run(BASE, [op({ op: 'transpose' })]).state.node)[0]).toEqual(['Planet', 'Mars', 'Earth', 'Venus'])
    const pairs = table([['A'], ['x: 1'], ['y: 2']])
    expect(rows(run(pairs, [op({ op: 'split_column', col: 0, separator: ':' })]).state.node)).toEqual([['A', ''], ['x', '1'], ['y', '2']])
    const styled = run(BASE, [op({ op: 'set_header', col: 0 }), op({ op: 'set_align', col: 1, align: 'end' }), op({ op: 'set_fill', row: 1, color: 'light green' })])
    expect(styled.rejected).toEqual([])
    const g = readGrid(styled.state.node)
    expect(g.cells.filter((c) => c.c === 0).every((c) => c.header)).toBe(true)
    expect(g.cells.filter((c) => c.c === 1).every((c) => c.attrs.align === 'end')).toBe(true)
    expect(g.cells.find((c) => c.r === 1)?.attrs.bg).toBeTruthy()
    valid(styled.state.node)
  })

  it('reading and writing a grid changes nothing', () => {
    expect(rows(writeGrid(BASE, readGrid(BASE)))).toEqual(rows(BASE))
  })
})

describe('what Ask AI may not do', () => {
  it('rejects words that are neither in the element, the source nor the request', () => {
    const r = run(BASE, [op({ op: 'set_cell', row: 1, col: 1, text: '0.64 kg invented' }), op({ op: 'add_row', values: ['Pluto', '0.01'] }), op({ op: 'set_cell', row: 1, col: 0, text: 'Jupiter' })])
    expect(r.rejected.map((x) => x.reason)).toEqual(['invented', 'invented'])
    expect(r.applied).toBe(1)
    expect(rows(r.state.node)[1]).toEqual(['Jupiter', '0.64'])
  })

  it('ignores places that do not exist and operations of another element', () => {
    const r = run(BASE, [op({ op: 'delete_row', index: 9 }), op({ op: 'rotate', degrees: 90 }), op({ op: 'set_cell', text: 'Mars' })])
    expect(r.applied).toBe(0)
    expect(r.rejected).toHaveLength(3)
    expect(r.state.node).toEqual(BASE)
  })

  it('puts an explanation in a box of its own that says who wrote it', () => {
    const { state } = run(BASE, [op({ op: 'explain', text: 'Heavier planets pull harder.' })])
    expect(state.node).toEqual(BASE)
    expect(state.after[0]).toMatchObject({ type: 'callout', attrs: { title: 'AI explanation' } })
    valid(state.after[0] ?? {})
  })

  it('marks values that are printed nowhere as estimated, whatever the model says', () => {
    const image: PageJsonContent = { type: 'image', attrs: { uid: 'i1', mediaId: 'm' } }
    const data = { op: 'set_data' as const, categories: ['1', '2'], series: [{ name: 'Mass', values: [3.3, 4.1] }] }
    const r = run(image, [op({ ...data, origin: 'printed' })])
    expect(readChart(r.state.after[0]?.attrs?.data)).toMatchObject({ origin: 'estimated', confirmed: false })
    expect(run(image, [op({ ...data, origin: 'estimated', series: [{ name: 'Invented', values: [1, 2] }] })]).rejected[0]?.reason).toBe('invented')
  })

  it('makes a chart that follows its table', () => {
    const { state } = run(BASE, [op({ op: 'to_chart', type: 'bar' })])
    expect(readChart(state.after[0]?.attrs?.data)).toMatchObject({ table: 't1', categories: ['Mars', 'Earth', 'Venus'] })
  })

  it('places labels and covers only inside the picture', () => {
    const image: PageJsonContent = { type: 'image', attrs: { uid: 'i1', mediaId: 'm' } }
    const fraction = (v: number) => v / 1000
    const r = run(image, [op({ op: 'add_label', x: 500, y: 250, text: 'Mars' }), op({ op: 'add_label', x: 1500, y: 2, text: 'Mars' }), op({ op: 'add_cover', box: [100, 100, 300, 200] })], { fraction })
    expect(r.state.extras.labels).toHaveLength(1)
    expect(r.state.extras.labels[0]).toMatchObject({ x: 0.5, y: 0.25, text: 'Mars' })
    expect(r.state.extras.covers[0]).toMatchObject({ x: 0.1, y: 0.1 })
    expect(r.rejected).toHaveLength(1)
  })
})

describe('asking', () => {
  it('sends the element, the source and the request, and returns the checked reply', async () => {
    const generate = vi.fn((req: GenerateRequest) => Promise.resolve({ sent: req, text: '{"operations":[{"op":"sort","col":0}],"question":null,"note":"Sorted."}', tokensIn: 1, tokensOut: 1, truncated: false }))
    const adapter = { provider: 'gemini', model: 'x', generate } as unknown as ProviderAdapter
    const a = await askElement({ adapter, state: emptyState(BASE), picture: null, source: 'Mars', request: 'Sort it' })
    expect(a.operations[0]).toMatchObject({ op: 'sort', col: 0 })
    const sent = generate.mock.calls[0]?.[0]
    expect(sent?.prompt).toContain('<request>\nSort it\n</request>')
    expect(sent?.prompt).toContain('"text":"Mars"')
    expect(sent?.system).not.toContain('{{coords}}')
  })
})
