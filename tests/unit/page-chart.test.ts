import { createElement } from 'react'
import { render, screen } from '@testing-library/react'
import { Editor } from '@tiptap/core'
import Collaboration from '@tiptap/extension-collaboration'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { chartFromMatrix, chartRows, parseNumber, readChart, type ChartData } from '@/features/pages/chart/chartData'
import { followTable, storeFollowed } from '@/features/pages/chart/ChartNode'
import { ChartSvg } from '@/features/pages/chart/ChartSvg'
import { chartScale, numericCategories } from '@/features/pages/chart/chartScale'
import { toMarkdown } from '@/features/pages/markdown'
import { createBasePageExtensions } from '@/features/pages/editor/extensions'
import '@/lib/i18n'

const chart = (more: Partial<ChartData> = {}): ChartData =>
  readChart({
    type: 'bar',
    title: 'Growth',
    xLabel: 'Year',
    yLabel: 'cm',
    categories: ['2001', '2002', '2003'],
    series: [{ name: 'A', values: [3, -1, 5] }, { name: 'B', values: [1, null, 2] }],
    origin: 'printed',
    ...more,
  })

describe('chart data', () => {
  it('reads numbers as they are printed', () => {
    const cases: Array<[string, number | null]> = [
      ['1,200', 1200], ['1,200.5', 1200.5], ['1.200,5', 1200.5], ['3,5', 3.5], ['45 %', 45], ['−7', -7],
      ['٣٫٥', 3.5], ['٢٠٠١', 2001], ['3.5 kg', 3.5], ['$20', 20], ['2e3', 2000], ['n/a', null], ['', null],
    ]
    for (const [raw, value] of cases) expect([raw, parseNumber(raw)]).toEqual([raw, value])
  })

  it('makes a chart from a table and leaves columns of words out', () => {
    const made = chartFromMatrix([['Year', 'Sales', 'Note', 'Cost'], ['2001', '10', 'ok', '4'], ['2002', '20', '', 'x']])
    expect(made).toMatchObject({ xLabel: 'Year', categories: ['2001', '2002'], series: [{ name: 'Sales', values: [10, 20] }, { name: 'Cost', values: [4, null] }] })
    expect(chartFromMatrix([['a', 'b'], ['c', 'd']])).toBeNull()
  })

  it('follows its table but keeps title, type and colours', () => {
    const data = chart({ type: 'line', table: 't', series: [{ name: 'old', values: [1], color: '4' }] })
    const next = followTable(data, [['Year', 'New'], ['1999', '8']])
    expect(next).toMatchObject({ type: 'line', title: 'Growth', categories: ['1999'], series: [{ name: 'New', values: [8], color: '4' }], origin: 'table' })
    expect(followTable(data, null)).toBe(data)
  })

  it('survives damaged data', () => {
    expect(readChart('nonsense').series.length).toBeGreaterThan(0)
    expect(readChart({ type: 'donut', categories: ['a', 'b'], series: [{ values: [1, 'x', 3] }] })).toMatchObject({ type: 'bar', series: [{ values: [1, null] }] })
  })

  it('uses round steps, zero for bars and real numbers for points', () => {
    expect(chartScale([3, 97], 5, true).ticks).toEqual([0, 20, 40, 60, 80, 100])
    expect(chartScale([101, 104], 4, false).min).toBe(101)
    expect(chartScale([-3, 4], 5, true).min).toBeLessThan(0)
    expect(chartScale([5, 5], 5, true).ticks[0]).toBe(0)
    expect(numericCategories(['1', '2.5', '٣'])).toEqual([1, 2.5, 3])
    expect(numericCategories(['Jan', '2'])).toBeNull()
  })
})

describe('drawing', () => {
  it('draws each type, with the data as a table for screen readers', () => {
    for (const type of ['bar', 'line', 'scatter', 'pie', 'histogram'] as const) {
      const { container, unmount } = render(createElement(ChartSvg, { data: chart({ type }) }))
      expect(container.querySelectorAll('svg[role="img"] path, svg[role="img"] circle').length).toBeGreaterThan(1)
      expect(container.innerHTML).not.toContain('NaN')
      expect(container.querySelectorAll('table tbody tr')).toHaveLength(3)
      unmount()
    }
  })

  it('says when values are only estimated, until they are confirmed', () => {
    const { rerender } = render(createElement(ChartSvg, { data: chart({ origin: 'estimated' }) }))
    expect(screen.getByText(/Approximate values/)).toBeTruthy()
    rerender(createElement(ChartSvg, { data: chart({ origin: 'estimated', confirmed: true }) }))
    expect(screen.queryByText(/Approximate values/)).toBeNull()
  })

  it('becomes a table in Markdown', () => {
    const md = toMarkdown({ type: 'doc', content: [{ type: 'chart', attrs: { data: chart() } }] })
    expect(md).toContain('*Growth · cm*\n\n| Year | A | B |\n| --- | --- | --- |\n| 2001 | 3 | 1 |\n| 2002 | -1 |  |')
    expect(chartRows(chart())[0]).toEqual(['Year', 'A', 'B'])
  })
})

describe('undo', () => {
  it('goes back over the change to the table, not over the chart that followed it', () => {
    const editor = new Editor({
      extensions: [...createBasePageExtensions({ withNodeViews: false }), Collaboration.configure({ document: new Y.Doc(), field: 'content' })],
    })
    editor.commands.setContent({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'chart', attrs: { data: chart() } }] })
    const undo = editor.state.plugins.map((p) => p.getState(editor.state) as { undoManager?: Y.UndoManager } | undefined).find((s) => s?.undoManager)?.undoManager
    undo?.clear()
    editor.commands.insertContentAt(1, 'Mine')
    undo?.stopCapturing()
    let pos = -1
    editor.state.doc.descendants((n, at) => {
      if (n.type.name === 'chart') pos = at
    })
    storeFollowed(editor, pos, chart({ title: 'Followed' }))
    expect(JSON.stringify(editor.getJSON())).toContain('Followed')
    editor.commands.undo()
    expect(editor.getText()).not.toContain('Mine')
    expect(undo?.undoStack).toHaveLength(0)
    editor.destroy()
  })
})
