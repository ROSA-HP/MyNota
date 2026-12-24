import type { PageJsonContent } from '@/lib/database.types'

/** A table as cells on a grid, so that rows, columns and merged cells can be changed safely. */
export interface GridCell {
  r: number
  c: number
  rs: number
  cs: number
  header: boolean
  attrs: Record<string, unknown>
  content: PageJsonContent[]
}
export interface Grid {
  rows: number
  cols: number
  cells: GridCell[]
}
type Axis = 'row' | 'col'

const EMPTY = (): PageJsonContent[] => [{ type: 'paragraph' }]
export const paragraphOf = (text: string): PageJsonContent[] => [
  { type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) },
]

export function readGrid(table: PageJsonContent): Grid {
  const rows = (table.content ?? []).filter((r) => r.type === 'tableRow')
  const taken: boolean[][] = rows.map(() => [])
  const cells: GridCell[] = []
  let cols = 0
  rows.forEach((row, r) => {
    let c = 0
    for (const cell of row.content ?? []) {
      while (taken[r]?.[c]) c += 1
      const { colspan, rowspan, ...attrs } = cell.attrs ?? {}
      const cs = Math.max(1, Number(colspan) || 1)
      const rs = Math.min(Math.max(1, Number(rowspan) || 1), rows.length - r)
      for (let i = 0; i < rs; i += 1) for (let j = 0; j < cs; j += 1) (taken[r + i] ?? [])[c + j] = true
      cells.push({ r, c, rs, cs, header: cell.type === 'tableHeader', attrs, content: cell.content ?? EMPTY() })
      c += cs
      cols = Math.max(cols, c)
    }
  })
  return { rows: rows.length, cols, cells }
}

export function writeGrid(table: PageJsonContent, grid: Grid): PageJsonContent {
  const old = (table.content ?? []).filter((r) => r.type === 'tableRow')
  return {
    ...table,
    content: Array.from({ length: grid.rows }, (_, r) => ({
      type: 'tableRow',
      ...(old[r]?.attrs ? { attrs: old[r].attrs } : {}),
      content: grid.cells
        .filter((x) => x.r === r)
        .sort((a, b) => a.c - b.c)
        .map((x) => ({
          type: x.header ? 'tableHeader' : 'tableCell',
          attrs: { ...x.attrs, colspan: x.cs, rowspan: x.rs },
          content: x.content.length ? x.content : EMPTY(),
        })),
    })).filter((row) => row.content.length > 0),
  }
}

export function transpose(g: Grid): Grid {
  return { rows: g.cols, cols: g.rows, cells: g.cells.map((x) => ({ ...x, r: x.c, c: x.r, rs: x.cs, cs: x.rs })) }
}
/** Column operations are row operations on the table lying on its side. */
const along = (g: Grid, axis: Axis, fn: (g: Grid) => Grid | null): Grid | null => {
  if (axis === 'row') return fn(g)
  const done = fn(transpose(g))
  return done && transpose(done)
}

const clone = (g: Grid): Grid => ({ ...g, cells: g.cells.map((x) => ({ ...x })) })
const whole = (n: unknown, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= max

export function insertLine(g: Grid, axis: Axis, index: number, values: readonly string[]): Grid | null {
  return along(g, axis, (base) => {
    if (!whole(index, base.rows)) return null
    const next = clone(base)
    const covered = new Set<number>()
    for (const x of next.cells) {
      if (x.r >= index) x.r += 1
      else if (x.r + x.rs > index) {
        x.rs += 1
        for (let j = 0; j < x.cs; j += 1) covered.add(x.c + j)
      }
    }
    next.rows += 1
    const like = (c: number) => base.cells.find((x) => x.c <= c && c < x.c + x.cs && x.r <= Math.max(0, index - 1) && x.r + x.rs > Math.max(0, index - 1))
    for (let c = 0; c < base.cols; c += 1) {
      if (covered.has(c)) continue
      const model = like(c)
      // In a header column the new cell is a header too; a new row below the header row is not.
      const headerColumn = base.cells.filter((x) => x.c === c && x.r > 0).some((x) => x.header)
      next.cells.push({ r: index, c, rs: 1, cs: 1, header: index === 0 ? Boolean(model?.header) : headerColumn, attrs: model?.attrs.align ? { align: model.attrs.align } : {}, content: paragraphOf(values[c]?.trim() ?? '') })
    }
    return next
  })
}

export function deleteLine(g: Grid, axis: Axis, index: number): Grid | null {
  return along(g, axis, (base) => {
    if (!whole(index, base.rows - 1) || base.rows < 2) return null
    const next = clone(base)
    next.cells = next.cells.filter((x) => !(x.r === index && x.rs === 1))
    for (const x of next.cells) {
      if (x.r <= index && x.r + x.rs > index) x.rs -= 1
      else if (x.r > index) x.r -= 1
    }
    next.rows -= 1
    return next
  })
}

/** Moving through a merged cell would tear it apart, so that is refused. */
export function moveLine(g: Grid, axis: Axis, from: number, to: number): Grid | null {
  return along(g, axis, (base) => {
    if (!whole(from, base.rows - 1) || !whole(to, base.rows - 1)) return null
    const [lo, hi] = [Math.min(from, to), Math.max(from, to)]
    if (base.cells.some((x) => x.rs > 1 && x.r <= hi && x.r + x.rs > lo)) return null
    const order = Array.from({ length: base.rows }, (_, i) => i)
    const [line] = order.splice(from, 1)
    if (line === undefined) return null
    order.splice(to, 0, line)
    const at = new Map(order.map((old, now) => [old, now]))
    return { ...base, cells: base.cells.map((x) => ({ ...x, r: at.get(x.r) ?? x.r })) }
  })
}

export function plainText(nodes: readonly PageJsonContent[]): string {
  const walk = (n: PageJsonContent): string =>
    n.type === 'mathInline' || n.type === 'mathBlock' ? String(n.attrs?.latex ?? '') : (n.text ?? (n.content ?? []).map(walk).join(''))
  return nodes.map(walk).join(' ').replace(/\s+/g, ' ').trim()
}

export function mergeCells(g: Grid, row: number, col: number, rs: number, cs: number): Grid | null {
  if (!whole(row, g.rows - 1) || !whole(col, g.cols - 1) || rs < 1 || cs < 1 || rs * cs < 2 || row + rs > g.rows || col + cs > g.cols) return null
  const touches = g.cells.filter((x) => x.r < row + rs && x.r + x.rs > row && x.c < col + cs && x.c + x.cs > col)
  if (touches.some((x) => x.r < row || x.c < col || x.r + x.rs > row + rs || x.c + x.cs > col + cs)) return null
  const first = touches.find((x) => x.r === row && x.c === col)
  if (!first) return null
  // No word is lost: the merged cell holds what all its cells held.
  const content = touches.sort((a, b) => a.r - b.r || a.c - b.c).flatMap((x) => (plainText(x.content) ? x.content : []))
  return { ...g, cells: [...g.cells.filter((x) => !touches.includes(x)), { ...first, rs, cs, content: content.length ? content : EMPTY() }] }
}

export function splitCell(g: Grid, row: number, col: number): Grid | null {
  const cell = g.cells.find((x) => x.r <= row && x.r + x.rs > row && x.c <= col && x.c + x.cs > col)
  if (!cell || cell.rs * cell.cs < 2) return null
  const parts: GridCell[] = []
  for (let i = 0; i < cell.rs; i += 1)
    for (let j = 0; j < cell.cs; j += 1) parts.push({ ...cell, r: cell.r + i, c: cell.c + j, rs: 1, cs: 1, content: i || j ? EMPTY() : cell.content })
  return { ...g, cells: [...g.cells.filter((x) => x !== cell), ...parts] }
}

const LATIN: Record<string, string> = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' }

export function sortRows(g: Grid, col: number, descending: boolean): Grid | null {
  if (!whole(col, g.cols - 1) || g.cells.some((x) => x.rs > 1)) return null
  const head = Array.from({ length: g.rows }, (_, r) => r).filter((r) => g.cells.filter((x) => x.r === r).every((x) => x.header))
  const body = Array.from({ length: g.rows }, (_, r) => r).filter((r) => !head.includes(r))
  const key = (r: number) => plainText(g.cells.find((x) => x.r === r && x.c <= col && x.c + x.cs > col)?.content ?? []).replace(/[٠-٩]/g, (d) => LATIN[d] ?? d)
  const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare
  const sorted = [...body].sort((a, b) => {
    const x = key(a)
    const y = key(b)
    // Empty cells stay at the end either way.
    if (!x || !y) return x ? -1 : y ? 1 : 0
    const nx = Number(x.replace(/[,%\s]/g, ''))
    const ny = Number(y.replace(/[,%\s]/g, ''))
    const d = Number.isFinite(nx) && Number.isFinite(ny) ? nx - ny : compare(x, y)
    return descending ? -d : d
  })
  const at = new Map<number, number>()
  body.forEach((place, i) => at.set(sorted[i] ?? place, place))
  return { ...g, cells: g.cells.map((x) => ({ ...x, r: at.get(x.r) ?? x.r })) }
}

/** Cuts inline content at the first separator, keeping bold, colours and equations. */
export function cutInline(nodes: readonly PageJsonContent[], sep: string): [PageJsonContent[], PageJsonContent[]] | null {
  const para = nodes.length === 1 ? nodes[0] : null
  if (para?.type !== 'paragraph') return null
  const inline = para.content ?? []
  for (const [i, n] of inline.entries()) {
    const at = n.text?.indexOf(sep) ?? -1
    if (at < 0 || n.text === undefined) continue
    const text = (t: string): PageJsonContent[] => (t ? [{ ...n, text: t }] : [])
    const wrap = (content: PageJsonContent[]): PageJsonContent[] => [{ type: 'paragraph', ...(content.length ? { content } : {}) }]
    return [
      wrap([...inline.slice(0, i), ...text(n.text.slice(0, at).trimEnd())]),
      wrap([...text(n.text.slice(at + sep.length).trimStart()), ...inline.slice(i + 1)]),
    ]
  }
  return null
}

export function splitColumn(g: Grid, col: number, sep: string): Grid | null {
  if (!sep || !whole(col, g.cols - 1)) return null
  const own = g.cells.filter((x) => x.c === col)
  if (own.some((x) => x.cs > 1) || !own.some((x) => cutInline(x.content, sep))) return null
  const next = insertLine(g, 'col', col + 1, [])
  if (!next) return null
  for (const x of next.cells) {
    if (x.c !== col || x.cs > 1) continue
    const halves = cutInline(x.content, sep)
    const right = next.cells.find((y) => y.r === x.r && y.c === col + 1)
    if (!halves || !right) continue
    x.content = halves[0]
    right.content = halves[1]
    right.header = x.header
  }
  return next
}

export function eachCell(g: Grid, at: { row?: number | null; col?: number | null }, change: (cell: GridCell) => GridCell): Grid | null {
  const { row, col } = at
  if (row == null && col == null) return null
  if (row != null && !whole(row, g.rows - 1)) return null
  if (col != null && !whole(col, g.cols - 1)) return null
  return {
    ...g,
    cells: g.cells.map((x) => ((row == null || (x.r <= row && x.r + x.rs > row)) && (col == null || (x.c <= col && x.c + x.cs > col)) ? change(x) : x)),
  }
}
