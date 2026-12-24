import { mapLatinDigits } from './words'
import type { Box, Emphasis, Segment } from './types'

/**
 * Turns pasted material into numbered segments without any AI. Nothing is dropped: every line
 * becomes a segment, with its indentation, bullet sign and blank lines noted as hints.
 */

/** Signs that only draw a bullet. Numbers and letters ("1)", "أ-") are text and stay in the line. */
const BULLET = /^([•‣◦▪▫●○■□◆◇➢➤➔✓✔*·–—-])\s+(?=\S)/u
const TODO = /^(?:[-*]\s+)?\[( |x|X)\]\s+/

export function newSegment(n: number, text: string, more: Partial<Segment> = {}): Segment {
  return { n, text, page: 1, kind: 'text', indent: 0, size: 'm', emphasis: [], ...more }
}

/** "1.", "2)", "Q3.", "س٢)", "(4)" at the start of a line. */
export const NUMBERED = /^(?:\(?\s*(?:Q|Ex|س|سؤال|Frage|Aufgabe)?\s*\.?\s*[\d٠-٩]{1,3}\s*[.):-]|\(?[\d٠-٩]{1,3}\))\s*(?=\S)/iu

export function splitMarker(line: string): { marker?: string; text: string } {
  const m = BULLET.exec(line)
  // "- 5 °C" and "-3" are values, "- word" is a bullet.
  if (!m || (m[1] === '-' && /^-\s*[\d٠-٩]/u.test(line))) return { text: line }
  return { marker: m[1], text: line.slice(m[0].length) }
}

/** Indentation widths to depths: 0, 4, 8, 12 → 0, 1, 2, 3, whatever the step is. */
function depths(widths: number[]): number[] {
  const stack: number[] = []
  return widths.map((w) => {
    while (stack.length && (stack.at(-1) ?? 0) > w) stack.pop()
    if (stack.at(-1) !== w) stack.push(w)
    return stack.length - 1
  })
}

const width = (space: string) => [...space].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0)

/** Markdown-like headings people paste from other apps: "## Cells". */
const HASHES = /^(#{1,4})\s+(?=\S)/

export function segmentsFromText(raw: string): Segment[] {
  const lines = raw.replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ').split('\n')
  const rows: Array<{ text: string; w: number; marker?: string; hashes?: number }> = []
  for (const line of lines) {
    const body = line.trim()
    if (!body) continue
    const hash = HASHES.exec(body)
    const clean = hash ? body.slice(hash[0].length) : body.replace(TODO, (m) => (m.startsWith('-') || m.startsWith('*') ? m : `- ${m}`))
    const { marker, text } = hash ? { marker: undefined, text: clean } : splitMarker(clean)
    rows.push({ text, w: width(/^\s*/.exec(line)?.[0] ?? ''), marker, hashes: hash?.[1]?.length })
  }
  const depth = depths(rows.map((r) => r.w))
  return rows.map((r, i) =>
    newSegment(i + 1, r.text, {
      indent: depth[i] ?? 0,
      ...(r.marker ? { marker: r.marker, kind: 'bullet' as const } : {}),
      ...(r.hashes
        ? { kind: 'heading' as const, size: r.hashes === 1 ? ('xl' as const) : ('l' as const) }
        : {}),
      ...(!r.marker && !r.hashes && NUMBERED.test(r.text) ? { kind: 'number' as const } : {}),
    }),
  )
}

const BLOCK = new Set([
  'address', 'article', 'aside', 'blockquote', 'dd', 'div', 'dl', 'dt', 'fieldset', 'figcaption',
  'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main',
  'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul',
])
const SKIP = new Set(['script', 'style', 'template', 'noscript', 'head', 'title', 'meta', 'link', 'svg', 'button', 'input', 'select', 'textarea', 'iframe', 'object'])

export function toHex(raw: string): string | undefined {
  const c = raw.trim().toLowerCase()
  const long = /^#([0-9a-f]{6})/.exec(c)
  if (long) return `#${long[1] ?? ''}`
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c)
  if (short) return `#${short.slice(1).map((x) => x + x).join('')}`
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[,/]\s*([\d.]+)(%?))?/.exec(c)
  if (!rgb || (rgb[4] !== undefined && Number(rgb[4]) === 0)) return NAMED[c]
  return `#${rgb.slice(1, 4).map((x) => Math.min(255, Number(x)).toString(16).padStart(2, '0')).join('')}`
}
const NAMED: Record<string, string> = {
  red: '#ff0000', blue: '#0000ff', green: '#008000', yellow: '#ffff00', orange: '#ffa500',
  purple: '#800080', pink: '#ffc0cb', lime: '#00ff00', cyan: '#00ffff', teal: '#008080',
  gray: '#808080', grey: '#808080',
}

function rgbOf(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
/** Black, white and the greys of normal text and page backgrounds are not emphasis. */
export function isPlainColor(hex: string): boolean {
  const [r, g, b] = rgbOf(hex)
  return Math.max(r, g, b) - Math.min(r, g, b) < 24
}

interface Run {
  text: string
  styles: Emphasis[]
}

function stylesOf(el: Element): Emphasis[] {
  const tag = el.tagName.toLowerCase()
  const style = (el as HTMLElement).style as CSSStyleDeclaration | undefined
  const out: Emphasis[] = []
  const add = (s: Emphasis['style'], color?: string) => out.push({ q: '', style: s, ...(color ? { color } : {}) })
  const weight = style?.fontWeight ?? ''
  const bold = weight ? weight === 'bold' || Number(weight) >= 600 : tag === 'b' || tag === 'strong'
  if (bold) add('bold')
  if (style?.fontStyle ? style.fontStyle === 'italic' : tag === 'i' || tag === 'em') add('italic')
  if (tag === 'u' || /underline/.test(`${style?.textDecoration ?? ''} ${style?.textDecorationLine ?? ''}`)) add('underline')
  const back = toHex(style?.backgroundColor ?? '')
  if (tag === 'mark') add('highlight', back)
  else if (back && !isPlainColor(back) && !['td', 'th', 'tr', 'table'].includes(tag)) add('highlight', back)
  const color = toHex(style?.color ?? '') ?? toHex(el.getAttribute('color') ?? '')
  if (color && !isPlainColor(color) && tag !== 'a') add('color', color)
  return out
}

/** Text of an element in one line, with its emphasis; stops at nested blocks when asked to. */
function inlineRuns(root: Node, styles: Emphasis[] = []): Run[] {
  const out: Run[] = []
  root.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      out.push({ text: child.textContent ?? '', styles })
    } else if (child.nodeType === 1) {
      const el = child as Element
      const tag = el.tagName.toLowerCase()
      if (SKIP.has(tag)) return
      if (tag === 'br') out.push({ text: '\n', styles: [] })
      else {
        if (BLOCK.has(tag)) out.push({ text: ' ', styles: [] })
        out.push(...inlineRuns(el, [...styles, ...stylesOf(el)]))
        if (BLOCK.has(tag)) out.push({ text: ' ', styles: [] })
      }
    }
  })
  return out
}

/** Runs to lines (a <br> starts a new one) with emphasis as exact substrings. */
function linesOfRuns(runs: Run[]): Array<{ text: string; emphasis: Emphasis[] }> {
  const lines: Run[][] = [[]]
  for (const run of runs) {
    run.text.split('\n').forEach((piece, i) => {
      // Line breaks inside HTML text are plain spaces; only <br> gives a run of exactly "\n".
      if (i > 0 && run.text === '\n') lines.push([])
      else if (i > 0) lines.at(-1)?.push({ text: ' ', styles: run.styles })
      if (piece) lines.at(-1)?.push({ text: piece, styles: run.styles })
    })
  }
  return lines.map((line) => {
    let text = ''
    const spans: Array<{ key: string; e: Emphasis; from: number; to: number }> = []
    for (const run of line) {
      let piece = run.text.replace(/[\s\u00A0]+/g, ' ')
      if (!text || text.endsWith(' ')) piece = piece.trimStart()
      const from = text.length
      text += piece
      for (const e of run.styles) {
        const key = `${e.style}|${e.color ?? ''}`
        const open = spans.find((s) => s.key === key && s.to === from)
        if (open) open.to = text.length
        else spans.push({ key, e, from, to: text.length })
      }
    }
    const emphasis: Emphasis[] = []
    for (const s of spans) {
      const q = text.slice(s.from, s.to).trim()
      if (q && !emphasis.some((x) => x.q === q && x.style === s.e.style)) emphasis.push({ ...s.e, q })
    }
    return { text: text.trim(), emphasis }
  })
}

const readSpan = (el: Element, name: string) =>
  Math.min(50, Math.max(1, Number.parseInt(el.getAttribute(name) ?? '1', 10) || 1))

/** Pasted HTML (Word, Google Docs, web pages): headings, lists, emphasis, colours and tables. */
export function segmentsFromHtml(html: string): Segment[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const out: Segment[] = []
  let tables = 0
  const push = (line: { text: string; emphasis: Emphasis[] }, more: Partial<Segment>) => {
    if (line.text || more.kind === 'table_cell')
      out.push(newSegment(out.length + 1, line.text, { emphasis: line.emphasis, ...more }))
  }

  const table = (el: HTMLTableElement) => {
    tables += 1
    const id = `t${tables}`
    const taken = new Set<string>()
    const rows = [...el.rows]
    const caption = el.caption
    if (caption) for (const line of linesOfRuns(inlineRuns(caption))) push(line, { kind: 'caption' })
    rows.forEach((tr, row) => {
      let col = 0
      for (const cell of [...tr.cells]) {
        while (taken.has(`${row}:${col}`)) col += 1
        const rowSpan = Math.min(readSpan(cell, 'rowspan'), rows.length - row)
        const colSpan = readSpan(cell, 'colspan')
        for (let r = 0; r < rowSpan; r += 1)
          for (let c = 0; c < colSpan; c += 1) taken.add(`${row + r}:${col + c}`)
        const lines = linesOfRuns(inlineRuns(cell)).filter((l) => l.text)
        const line = {
          text: lines.map((l) => l.text).join(' '),
          emphasis: lines.flatMap((l) => l.emphasis),
        }
        const fill = toHex(cell.style.backgroundColor) ?? toHex(cell.getAttribute('bgcolor') ?? '') ?? toHex(tr.style.backgroundColor)
        const align = cell.style.textAlign || (cell.getAttribute('align') ?? '')
        const header = cell.tagName === 'TH' || tr.parentElement?.tagName === 'THEAD'
        push(line, {
          kind: 'table_cell',
          table: id,
          row,
          col,
          ...(rowSpan > 1 ? { rowSpan } : {}),
          ...(colSpan > 1 ? { colSpan } : {}),
          ...(header ? { header: true } : {}),
          ...(fill && !isPlainColor(fill) ? { fill } : {}),
          ...(align === 'center' ? { align: 'center' as const } : align === 'right' || align === 'end' ? { align: 'end' as const } : {}),
        })
        col += colSpan
      }
    })
  }

  const walk = (node: Element, list: number) => {
    let run: Run[] = []
    const flush = (more: Partial<Segment>) => {
      for (const line of linesOfRuns(run)) {
        const { marker, text } = splitMarker(line.text)
        push({ ...line, text }, { ...more, ...(marker ? { marker, kind: 'bullet' as const } : {}) })
      }
      run = []
    }
    const tag = node.tagName.toLowerCase()
    const level = /^h([1-6])$/.exec(tag)?.[1]
    const own: Partial<Segment> = level
      ? { kind: Number(level) === 1 ? 'title' : 'heading', size: level === '1' ? 'xl' : 'l' }
      : tag === 'li'
        ? {
            kind: node.parentElement?.tagName === 'OL' ? 'number' : 'bullet',
            indent: Math.max(0, list - 1),
            ...(node.parentElement?.tagName === 'OL' ? {} : { marker: '•' }),
          }
        : tag === 'figcaption'
          ? { kind: 'caption' }
          : { indent: list }
    const inherited = stylesOf(node)
    // The browser draws the numbers of a list: as text they cannot get lost.
    if (own.kind === 'number' && node.parentElement) {
      const list = node.parentElement as HTMLOListElement
      const items = [...list.children].filter((c) => c.tagName === 'LI')
      run.push({ text: `${items.indexOf(node) + (list.start || 1)}. `, styles: [] })
    }
    node.childNodes.forEach((child) => {
      if (child.nodeType === 3) {
        run.push({ text: (child.textContent ?? '').replace(/\n/g, ' '), styles: inherited })
        return
      }
      if (child.nodeType !== 1) return
      const el = child as Element
      const name = el.tagName.toLowerCase()
      if (SKIP.has(name)) return
      if (name === 'br') run.push({ text: '\n', styles: [] })
      else if (name === 'table') {
        flush(own)
        table(el as HTMLTableElement)
      } else if (BLOCK.has(name) || el.querySelector('table,p,div,li,h1,h2,h3,h4,h5,h6')) {
        // Word wraps a list item's text in <p>: it is still the item.
        if (tag === 'li' && name === 'p' && run.length <= (own.kind === 'number' ? 1 : 0)) run.push(...inlineRuns(el, inherited))
        else {
          flush(own)
          walk(el, list + (name === 'ul' || name === 'ol' ? 1 : 0))
        }
      } else run.push(...inlineRuns(el, [...inherited, ...stylesOf(el)]))
    })
    flush(own)
  }
  walk(doc.body, 0)
  return out
}

/** Only worth reading as HTML when it holds more than the plain text does. */
export function hasStructure(html: string): boolean {
  return /<(table|h[1-6]|ul|ol|li|b|strong|em|i|u|mark)\b|font-weight:\s*(bold|[6-9]00)|background(-color)?:/i.test(html)
}

/** What the student sees as "one page number" or repeated line, digits ignored. */
export const lineKey = (text: string) =>
  mapLatinDigits(text).toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim()

export const insideBox = (inner: Box, outer: Box): boolean => {
  const x = (inner.x0 + inner.x1) / 2
  const y = (inner.y0 + inner.y1) / 2
  return x >= outer.x0 && x <= outer.x1 && y >= outer.y0 && y <= outer.y1
}

/** Adds one source after another: numbers and pages go on counting. */
export function appendSegments(all: Segment[], more: Segment[], pageOffset = 0, prefix = ''): Segment[] {
  const base = all.length
  return [
    ...all,
    ...more.map((s, i) => ({
      ...s,
      n: base + i + 1,
      page: s.page + pageOffset,
      ...(s.table ? { table: `${prefix}${s.table}` } : {}),
      ...(s.figure ? { figure: `${prefix}${s.figure}` } : {}),
    })),
  ]
}
