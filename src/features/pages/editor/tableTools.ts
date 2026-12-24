import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { selectedRect } from '@tiptap/pm/tables'
import type { PageJsonContent } from '@/lib/database.types'
import { cutInline, moveLine, plainText, readGrid, sortRows, splitColumn, transpose, writeGrid, type Grid } from '../ai/tableGrid'
import { findEnclosingTable } from './TableNodes'

export type TableAction = 'sortAsc' | 'sortDesc' | 'swap' | 'splitColumn' | 'moveColBack' | 'moveColOn'

/** Signs that part a line in two, the clearest first. */
const SEPARATORS = ['\t', '|', ' = ', ': ', ' – ', ' — ', ' - ', ';', ','] as const
const REPEATS = new Set<string>(['\t', '|', ';', ','])

/** The sign that parts most of these texts, or null when they do not look like columns. */
export function findSeparator(texts: readonly string[]): string | null {
  const filled = texts.filter((x) => x.trim())
  for (const sep of SEPARATORS) {
    // `::` makes a flashcard; its second colon is not a separator.
    const hits = filled.filter((x) => x.trim().indexOf(sep) > 0 && !(sep === ': ' && x.includes('::')))
    if (hits.length && hits.length * 2 > filled.length) return sep
  }
  return null
}

function change(grid: Grid, action: TableAction, col: number): Grid | null {
  if (action === 'sortAsc' || action === 'sortDesc') return sortRows(grid, col, action === 'sortDesc')
  if (action === 'swap') return transpose(grid)
  if (action === 'moveColBack') return moveLine(grid, 'col', col, col - 1)
  if (action === 'moveColOn') return moveLine(grid, 'col', col, col + 1)
  const sep = findSeparator(grid.cells.filter((x) => x.c === col && !x.header).map((x) => plainText(x.content)))
  return sep ? splitColumn(grid, col, sep) : null
}

/** Changes the table around the cursor in one undo step. False: this table cannot be changed that way. */
export function runTableAction(editor: Editor, action: TableAction): boolean {
  const found = findEnclosingTable(editor)
  if (!found) return false
  const col = selectedRect(editor.state).left
  const table = found.node.toJSON() as PageJsonContent
  const next = change(readGrid(table), action, col)
  if (!next) return false
  const node = editor.schema.nodeFromJSON(writeGrid(table, next))
  const tr = editor.state.tr.replaceWith(found.pos, found.pos + found.node.nodeSize, node)
  tr.setSelection(TextSelection.near(tr.doc.resolve(found.pos + 1)))
  editor.view.dispatch(tr)
  editor.view.focus()
  return true
}

/** Lines as rows. Null when nothing parts them into columns; no word is ever dropped. */
export function rowsFromLines(lines: readonly PageJsonContent[][]): PageJsonContent[][][] | null {
  const sep = findSeparator(lines.map(plainText))
  if (!sep) return null
  const rows = lines.map((line) => {
    const cells: PageJsonContent[][] = []
    let rest = [...line]
    for (;;) {
      const halves = cells.length && !REPEATS.has(sep) ? null : cutInline(rest, sep)
      if (!halves) break
      cells.push(halves[0])
      rest = halves[1]
    }
    return [...cells, rest]
  })
  const cols = Math.max(...rows.map((r) => r.length))
  return rows.map((r) => [...r, ...Array.from({ length: cols - r.length }, (): PageJsonContent[] => [{ type: 'paragraph' }])])
}

/** Turns the selected lines or bullets into a table. False when they do not look like one. */
export function linesToTable(editor: Editor): boolean {
  const { $from, $to } = editor.state.selection
  const range = $from.blockRange($to, (node) => !/List$|Item$/.test(node.type.name) && !node.isTextblock)
  if (!range) return false
  const lines: PageJsonContent[][] = []
  let plain = true
  for (let i = range.startIndex; i < range.endIndex; i += 1) {
    const block = range.parent.child(i)
    const visit = (node: typeof block) => {
      if (node.type.name === 'paragraph') {
        if (node.textContent.trim() || node.childCount) lines.push([{ type: 'paragraph', content: (node.toJSON() as PageJsonContent).content ?? [] }])
      } else if (/List$|Item$/.test(node.type.name)) node.forEach(visit)
      else plain = false
    }
    visit(block)
  }
  if (!plain || lines.length < 2) return false
  const rows = rowsFromLines(lines)
  const tableType = editor.schema.nodes.table
  if (!rows || !tableType || !range.parent.type.contentMatch.matchType(tableType)) return false
  const table = editor.schema.nodeFromJSON({
    type: 'table',
    attrs: { uid: crypto.randomUUID() },
    content: rows.map((cells) => ({ type: 'tableRow', content: cells.map((content) => ({ type: 'tableCell', content })) })),
  })
  const tr = editor.state.tr.replaceWith(range.start, range.end, table)
  tr.setSelection(TextSelection.near(tr.doc.resolve(range.start + 1)))
  editor.view.dispatch(tr)
  return true
}
