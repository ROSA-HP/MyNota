import { describe, expect, it } from 'vitest'
import { normalizeColumnRatios } from '@/features/pages/editor/ColumnsNodes'
import { getPageSchema } from '@/features/pages/editor/extensions'
import {
  parseDelimitedTablePaste,
  sanitizePastedHtml,
} from '@/features/pages/editor/paste'
import { tableToCsv, tableToMarkdown, tableToTsv } from '@/features/pages/editor/TableNodes'
import { parseTableDimensionQuery } from '@/features/pages/editor/TablePresets'
import { extractBodyText, extractOutline } from '@/features/pages/snapshot'

describe('table paste parsers & sanitization', () => {
  it('parses Markdown pipe, TSV, and CSV tables', () => {
    const md = parseDelimitedTablePaste('| Term | Meaning |\n| --- | --- |\n| ATP | Energy |')
    expect(md).toMatchObject({ kind: 'markdown', hasHeader: true })
    expect(md?.rows).toEqual([
      ['Term', 'Meaning'],
      ['ATP', 'Energy'],
    ])

    const tsv = parseDelimitedTablePaste('A\tB\n1\t2')
    expect(tsv?.kind).toBe('tsv')
    expect(tsv?.rows).toEqual([
      ['A', 'B'],
      ['1', '2'],
    ])

    const csv = parseDelimitedTablePaste('"Name, Full",Score\n"Ada, Lovelace",100')
    expect(csv?.kind).toBe('csv')
    expect(csv?.rows[1]).toEqual(['Ada, Lovelace', '100'])
  })

  it('parses /table RxC shorthand dimensions', () => {
    expect(parseTableDimensionQuery('3x4')).toEqual({ rows: 3, cols: 4 })
    expect(parseTableDimensionQuery('5×2')).toEqual({ rows: 5, cols: 2 })
    expect(parseTableDimensionQuery('0x3')).toBeNull()
    expect(parseTableDimensionQuery('abc')).toBeNull()
  })

  it('preserves HTML table structure with colspan/rowspan while stripping styles', () => {
    const cleaned = sanitizePastedHtml(
      '<table style="color:red"><tr><th colspan="2" class="x">Head</th></tr><tr><td style="font:12px"><b>Val</b></td><td>Ok</td></tr></table>',
    )
    expect(cleaned).toContain('<table')
    expect(cleaned).toContain('<th colspan="2">Head</th>')
    expect(cleaned).toContain('<td><strong>Val</strong></td>')
    expect(cleaned).not.toContain('style=')
    expect(cleaned).not.toContain('class=')
  })
})

describe('table export helpers', () => {
  const table = {
    type: 'table',
    content: [
      {
        type: 'tableRow',
        content: [
          { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Key' }] }] },
          { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Value' }] }] },
        ],
      },
      {
        type: 'tableRow',
        content: [
          { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A, B' }] }] },
          { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '42' }] }] },
        ],
      },
    ],
  }

  it('exports CSV, TSV, and Markdown', () => {
    expect(tableToCsv(table)).toBe('Key,Value\n"A, B",42')
    expect(tableToTsv(table)).toBe('Key\tValue\nA, B\t42')
    expect(tableToMarkdown(table)).toBe('| Key | Value |\n| --- | --- |\n| A, B | 42 |')
  })
})

describe('schema constraints & outline / snapshot extraction', () => {
  it('rejects nested table, callout, columns, and cornell inside table cells', () => {
    const schema = getPageSchema()
    const cellSpec = schema.nodes.tableCell?.contentMatch
    expect(cellSpec).toBeDefined()
    const paragraph = schema.nodes.paragraph
    const mathBlock = schema.nodes.mathBlock
    const tableNode = schema.nodes.table
    const callout = schema.nodes.callout
    const columns = schema.nodes.columns
    const cornell = schema.nodes.cornell
    if (!paragraph || !mathBlock || !tableNode || !callout || !columns || !cornell) {
      throw new Error('Expected notebook schema nodes to be registered')
    }
    expect(cellSpec?.matchType(paragraph)).not.toBeNull()
    expect(cellSpec?.matchType(mathBlock)).not.toBeNull()
    expect(cellSpec?.matchType(tableNode)).toBeNull()
    expect(cellSpec?.matchType(callout)).toBeNull()
    expect(cellSpec?.matchType(columns)).toBeNull()
    expect(cellSpec?.matchType(cornell)).toBeNull()
  })

  it('normalizes column ratios to sum to 100', () => {
    expect(normalizeColumnRatios([30, 70], 2)).toEqual([30, 70])
    expect(normalizeColumnRatios(null, 3)).toEqual([33, 34, 33])
    const clamped = normalizeColumnRatios([1, 99], 2)
    expect((clamped[0] ?? 0) + (clamped[1] ?? 0)).toBe(100)
    expect(clamped[0] ?? 0).toBeGreaterThanOrEqual(15)
  })

  it('skips headings inside table cells for outline while indexing table and Cornell body text', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, uid: 'h-main' },
          content: [{ type: 'text', text: 'Main Title' }],
        },
        {
          type: 'table',
          attrs: { caption: 'Summary grid' },
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [
                    {
                      type: 'heading',
                      attrs: { level: 2, uid: 'h-cell' },
                      content: [{ type: 'text', text: 'Hidden Cell Heading' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: 'cornell',
          content: [
            { type: 'cornellHeader', attrs: { subject: 'Biology', topic: 'Mitosis', date: '', className: '' } },
            { type: 'cornellCues', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Q: Stages?' }] }] },
            { type: 'cornellNotes', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'PMAT sequence' }] }] },
            { type: 'cornellSummary', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Two identical cells' }] }] },
          ],
        },
      ],
    }

    const outline = extractOutline(doc)
    expect(outline.map((o) => o.text)).toEqual(['Main Title'])

    const body = extractBodyText(doc)
    expect(body).toContain('Summary grid')
    expect(body).toContain('Hidden Cell Heading')
    expect(body).toContain('Biology Mitosis')
    expect(body).toContain('PMAT sequence')
  })
})
