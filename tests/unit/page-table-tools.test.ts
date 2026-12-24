import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import type { PageJsonContent } from '@/lib/database.types'
import { createBasePageExtensions } from '@/features/pages/editor/extensions'
import { findSeparator, linesToTable, runTableAction, type TableAction } from '@/features/pages/editor/tableTools'

let editor: Editor | null = null
afterEach(() => editor?.destroy())

const p = (text: string): PageJsonContent => ({ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) })
const table = (rows: string[][]): PageJsonContent => ({
  type: 'table',
  content: rows.map((r, i) => ({ type: 'tableRow', content: r.map((c) => ({ type: i ? 'tableCell' : 'tableHeader', content: [p(c)] })) })),
})
function open(...content: PageJsonContent[]): Editor {
  editor = new Editor({ extensions: createBasePageExtensions({ withNodeViews: false }), content: { type: 'doc', content } })
  return editor
}
const rowsOf = (ed: Editor) => {
  const out: string[][] = []
  ed.state.doc.descendants((n) => {
    if (n.type.name !== 'tableRow') return true
    const row: string[] = []
    n.forEach((c) => row.push(c.textContent))
    out.push(row)
    return false
  })
  return out
}
function at(ed: Editor, text: string) {
  let pos = 0
  ed.state.doc.descendants((n, i) => {
    if (n.isText && n.text?.includes(text)) pos = i + 1
  })
  ed.commands.setTextSelection(pos)
}
const run = (rows: string[][], cursor: string, action: TableAction) => {
  const ed = open(table(rows))
  at(ed, cursor)
  const ok = runTableAction(ed, action)
  return ok ? rowsOf(ed) : null
}

describe('changing a table by hand', () => {
  const rows = [
    ['City', 'People'],
    ['Cairo', '10'],
    ['Bonn', '9'],
  ]
  it('sorts by the column with the cursor and leaves the header on top', () => {
    expect(run(rows, '10', 'sortAsc')).toEqual([rows[0], rows[2], rows[1]])
    expect(run(rows, 'Bonn', 'sortDesc')).toEqual([rows[0], rows[1], rows[2]])
  })
  it('moves columns, but not over the edge', () => {
    expect(run(rows, 'Cairo', 'moveColOn')?.[1]).toEqual(['10', 'Cairo'])
    expect(run(rows, 'Cairo', 'moveColBack')).toBeNull()
  })
  it('swaps rows and columns', () => {
    expect(run(rows, 'Cairo', 'swap')).toEqual([
      ['City', 'Cairo', 'Bonn'],
      ['People', '10', '9'],
    ])
  })
  it('splits a column where a sign parts it, and otherwise says no', () => {
    expect(run([['Word', 'n'], ['cat: Katze', '1'], ['dog: Hund', '2']], 'Katze', 'splitColumn')?.slice(1)).toEqual([
      ['cat', 'Katze', '1'],
      ['dog', 'Hund', '2'],
    ])
    expect(run(rows, 'Cairo', 'splitColumn')).toBeNull()
  })
  it('changes the page once, so it is one step to undo', () => {
    const ed = open(table(rows))
    at(ed, 'Cairo')
    let changes = 0
    ed.on('transaction', ({ transaction }) => {
      if (transaction.docChanged) changes += 1
    })
    runTableAction(ed, 'swap')
    expect(changes).toBe(1)
  })
})

describe('lines into a table', () => {
  it('finds the sign most lines share', () => {
    expect(findSeparator(['a: b', 'c: d', 'plain'])).toBe(': ')
    expect(findSeparator(['term :: meaning', 'other :: thing'])).toBeNull()
    expect(findSeparator(['one', 'two'])).toBeNull()
  })
  it('takes plain lines and bullets, and drops no word', () => {
    const ed = open(p('cat: Katze'), p('dog: Hund: gross'), p('alone'))
    ed.commands.selectAll()
    expect(linesToTable(ed)).toBe(true)
    expect(rowsOf(ed)).toEqual([
      ['cat', 'Katze'],
      ['dog', 'Hund: gross'],
      ['alone', ''],
    ])
    ed.destroy()
    const list = open({ type: 'bulletList', content: [['a, 1, x'], ['b, 2, y']].map(([x]) => ({ type: 'listItem', content: [p(x ?? '')] })) })
    list.commands.selectAll()
    expect(linesToTable(list)).toBe(true)
    expect(rowsOf(list)).toEqual([
      ['a', '1', 'x'],
      ['b', '2', 'y'],
    ])
  })
  it('leaves lines alone that are no table', () => {
    const ed = open(p('Just a line'), p('and another'))
    ed.commands.selectAll()
    expect(linesToTable(ed)).toBe(false)
    expect(ed.state.doc.textContent).toBe('Just a lineand another')
  })
})
