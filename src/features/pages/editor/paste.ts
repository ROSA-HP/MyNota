import { parsePictureData } from '../media/ImageNode'
import type { PageJsonContent } from '@/lib/database.types'
import { validateSafeUrl } from './url'

const ALLOWED_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'P',
  'DIV',
  'BR',
  'UL',
  'OL',
  'LI',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'DEL',
  'STRIKE',
  'CODE',
  'PRE',
  'BLOCKQUOTE',
  'HR',
  'A',
  'SUB',
  'SUP',
  'TABLE',
  'THEAD',
  'TBODY',
  'TFOOT',
  'TR',
  'TH',
  'TD',
])

const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'NOSCRIPT', 'IFRAME', 'OBJECT'])

/**
 * Strips inline styles, fonts, colors, Word/Docs/Notion wrappers, and unsafe links from pasted HTML
 * while preserving headings, lists, bold, italic, underline, strike, inline/block code, quotes,
 * dividers, and validated links. Tables flatten to readable paragraphs until Prompt 5.
 */
export function sanitizePastedHtml(html: string): string {
  if (!html.trim()) return ''
  const doc = new DOMParser().parseFromString(html, 'text/html')

  const cleanNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return escapeHtml(node.textContent ?? '')
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as HTMLElement
    const tag = el.tagName.toUpperCase()
    if (DROP_TAGS.has(tag)) return ''

    // Detect Google Docs bold/italic spans before dropping style attributes.
    if (tag === 'SPAN') {
      const style = el.getAttribute('style') ?? ''
      const inner = [...el.childNodes].map(cleanNode).join('')
      if (!inner) return ''
      const isBold = /font-weight\s*:\s*(bold|[6-9]00)/i.test(style)
      const isItalic = /font-style\s*:\s*italic/i.test(style)
      const isStrike = /text-decoration[^;]*line-through/i.test(style)
      const isUnderline = /text-decoration[^;]*underline/i.test(style)
      let res = inner
      if (isUnderline) res = `<u>${res}</u>`
      if (isStrike) res = `<s>${res}</s>`
      if (isItalic) res = `<em>${res}</em>`
      if (isBold) res = `<strong>${res}</strong>`
      return res
    }

    // Preserve pasted HTML tables (stripping foreign styles/classes, keeping colspan/rowspan).
    if (tag === 'TD' || tag === 'TH') {
      const inner = [...el.childNodes].map(cleanNode).join('').trim()
      const colspan = Number(el.getAttribute('colspan') ?? 1)
      const rowspan = Number(el.getAttribute('rowspan') ?? 1)
      const attrs: string[] = []
      if (Number.isInteger(colspan) && colspan > 1 && colspan <= 12) {
        attrs.push(`colspan="${colspan}"`)
      }
      if (Number.isInteger(rowspan) && rowspan > 1 && rowspan <= 20) {
        attrs.push(`rowspan="${rowspan}"`)
      }
      const lower = tag.toLowerCase()
      const attrStr = attrs.length ? ` ${attrs.join(' ')}` : ''
      return `<${lower}${attrStr}>${inner || ''}</${lower}>`
    }

    // A picture copied inside MyNota: only its checked settings are kept, never an address.
    if (tag === 'FIGURE' && el.hasAttribute('data-picture')) {
      const data = escapeAttr(JSON.stringify(parsePictureData(el.getAttribute('data-picture'))))
      const uid = escapeAttr((el.getAttribute('data-uid') ?? '').slice(0, 64))
      return `<figure data-picture="${data}"${uid ? ` data-uid="${uid}"` : ''}></figure>`
    }

    const inner = [...el.childNodes].map(cleanNode).join('')

    if (!ALLOWED_TAGS.has(tag)) {
      return inner
    }

    if (tag === 'BR') return '<br>'
    if (tag === 'HR') return '<hr>'
    if (tag === 'B' || tag === 'STRONG') return inner ? `<strong>${inner}</strong>` : ''
    if (tag === 'I' || tag === 'EM') return inner ? `<em>${inner}</em>` : ''
    if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') return inner ? `<s>${inner}</s>` : ''
    if (tag === 'U') return inner ? `<u>${inner}</u>` : ''
    if (tag === 'SUB') return inner ? `<sub>${inner}</sub>` : ''
    if (tag === 'SUP') return inner ? `<sup>${inner}</sup>` : ''
    if (tag === 'H5' || tag === 'H6') return `<h4>${inner}</h4>`
    if (tag === 'DIV') {
      return inner.trim() ? `<p>${inner}</p>` : ''
    }
    if (tag === 'A') {
      const href = validateSafeUrl(el.getAttribute('href') ?? '')
      if (!href) return inner
      return `<a href="${escapeAttr(href)}" rel="noopener noreferrer" target="_blank">${inner}</a>`
    }
    if (tag === 'PRE') {
      const text = escapeHtml(el.textContent ?? '')
      return `<pre><code>${text}</code></pre>`
    }

    const lower = tag.toLowerCase()
    return `<${lower}>${inner}</${lower}>`
  }

  return [...doc.body.childNodes].map(cleanNode).join('').trim()
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, '&quot;')
}

function parseInlineMarkdown(text: string): PageJsonContent[] {
  const nodes: PageJsonContent[] = []
  // Match inline code, inline math (whitespace/line-bounded), bold, italic, strike, and markdown links.
  const pattern =
    /(`[^`]+`|\$(?!\s)[^$\n]+?(?<!\s)\$|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\n]+\*|\[([^\]]+)\]\(([^)\s]+)\))/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0
    if (start > last) {
      nodes.push({ type: 'text', text: text.slice(last, start) })
    }
    const token = match[0]
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push({ type: 'text', text: token.slice(1, -1), marks: [{ type: 'code' }] })
    } else if (token.startsWith('$') && token.endsWith('$')) {
      const prevChar = start > 0 ? (text[start - 1] ?? '') : ''
      const nextChar = text[start + token.length] ?? ''
      const inner = token.slice(1, -1)
      const isCurrency =
        /^\d+(?:[.,]\d+)?\s+[A-Za-z]/.test(inner) && !/[\\^_{}=+\-*/<>|]/.test(inner)
      const boundaryOk =
        (start === 0 || /[\s([{"'«]/.test(prevChar)) &&
        (!nextChar || /[\s.,;:!?)\]}"'»]/.test(nextChar))
      if (!isCurrency && boundaryOk && inner.trim()) {
        nodes.push({ type: 'mathInline', attrs: { latex: inner.trim() } })
      } else {
        nodes.push({ type: 'text', text: token })
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push({ type: 'text', text: token.slice(2, -2), marks: [{ type: 'bold' }] })
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push({ type: 'text', text: token.slice(2, -2), marks: [{ type: 'strike' }] })
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push({ type: 'text', text: token.slice(1, -1), marks: [{ type: 'italic' }] })
    } else if (match[2] && match[3]) {
      const safe = validateSafeUrl(match[3])
      if (safe) {
        nodes.push({
          type: 'text',
          text: match[2],
          marks: [{ type: 'link', attrs: { href: safe, target: '_blank', rel: 'noopener noreferrer' } }],
        })
      } else {
        nodes.push({ type: 'text', text: match[2] })
      }
    }
    last = start + token.length
  }
  if (last < text.length) {
    nodes.push({ type: 'text', text: text.slice(last) })
  }
  return nodes
}

/**
 * Converts space/line-bounded `$...$` inline math inside pasted plain text into `mathInline` nodes,
 * leaving currency strings like `"I paid $20 and $10"` strictly as plain text.
 */
export function convertInlineMathInText(text: string): PageJsonContent[] | null {
  if (!text.includes('$')) return null
  const parsed = parseInlineMarkdown(text)
  return parsed.some((n) => n.type === 'mathInline') ? parsed : null
}

function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur.trim())
  return out
}

function splitPipeRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim())
}

function isMarkdownSeparatorRow(line: string): boolean {
  const cells = splitPipeRow(line)
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c))
}

/**
 * Parses pasted TSV, CSV, or Markdown pipe tables into a 2D cell grid (`string[][]`).
 * Returns `null` when input does not look tabular.
 */
export function parseDelimitedTablePaste(text: string): {
  kind: 'tsv' | 'csv' | 'markdown'
  rows: string[][]
  hasHeader: boolean
} | null {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return null
  const lines = normalized.split('\n').filter((l) => l.trim().length > 0)
  if (lines.length < 2) return null

  // Markdown pipe table
  if (lines[0]?.includes('|') && lines[1] && isMarkdownSeparatorRow(lines[1])) {
    const header = splitPipeRow(lines[0])
    const body = lines.slice(2).map(splitPipeRow)
    const rows = [header, ...body].filter((r) => r.length >= 2)
    if (rows.length >= 2) return { kind: 'markdown', rows, hasHeader: true }
  }

  // TSV
  if (lines.every((l) => l.includes('\t'))) {
    const rows = lines.map((l) => l.split('\t').map((c) => c.trim()))
    const firstLen = rows[0]?.length ?? 0
    if (firstLen >= 2 && rows.every((r) => r.length === firstLen)) {
      return { kind: 'tsv', rows, hasHeader: true }
    }
  }

  // CSV (only when consistent column count >= 2 across >= 2 lines)
  if (lines.every((l) => l.includes(','))) {
    const rows = lines.map(parseCsvLine)
    const firstLen = rows[0]?.length ?? 0
    if (firstLen >= 2 && firstLen <= 12 && rows.every((r) => r.length === firstLen)) {
      return { kind: 'csv', rows, hasHeader: true }
    }
  }

  return null
}

/** Builds a ProseMirror JSON `table` node from a 2D matrix, preserving inline markdown (bold/italic/math). */
export function buildTableJsonFromMatrix(
  rows: string[][],
  hasHeader = true,
): PageJsonContent {
  const colCount = Math.max(1, ...rows.map((r) => r.length))
  return {
    type: 'table',
    attrs: {
      style: 'grid',
      zebra: true,
      stickyHeader: false,
      stickyFirstCol: false,
      caption: '',
      cards: 'off',
    },
    content: rows.map((r, rIdx) => {
      const cellType = hasHeader && rIdx === 0 ? 'tableHeader' : 'tableCell'
      const cells: PageJsonContent[] = []
      for (let c = 0; c < colCount; c += 1) {
        const raw = r[c] ?? ''
        const inline = raw ? parseInlineMarkdown(raw) : []
        cells.push({
          type: cellType,
          content: [{ type: 'paragraph', content: inline }],
        })
      }
      return { type: 'tableRow', content: cells }
    }),
  }
}

/**
 * Converts plain-text Markdown pasted outside code blocks into ProseMirror JSON nodes.
 * Returns null if the text has no Markdown block/list patterns so default paste handles plain text.
 */
export function convertPlainMarkdownPaste(text: string): PageJsonContent | null {
  const normalized = text.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  const hasSyntax = lines.some((l) =>
    /^(#{1,4}\s+|[-*]\s+|[-*]\s+\[[ xX]\]\s+|\d+\.\s+|>\s+|---+$|```|\$\$)/.test(l.trim()),
  )
  const hasInlineMath = !hasSyntax && lines.some((l) => convertInlineMathInText(l) !== null)
  if (!hasSyntax && !hasInlineMath) return null

  const blocks: PageJsonContent[] = []
  let i = 0
  while (i < lines.length) {
    const raw = lines[i] ?? ''
    const line = raw.trimEnd()

    // Display math block: $$latex$$ or multi-line $$ ... $$
    const singleMath = line.trim().match(/^\$\$([^$\n]+)\$\$$/)
    if (singleMath && singleMath[1]?.trim()) {
      blocks.push({ type: 'mathBlock', attrs: { latex: singleMath[1].trim() } })
      i += 1
      continue
    }
    if (line.trim() === '$$') {
      const mathLines: string[] = []
      i += 1
      while (i < lines.length && (lines[i] ?? '').trim() !== '$$') {
        mathLines.push(lines[i] ?? '')
        i += 1
      }
      if (i < lines.length) i += 1
      const latex = mathLines.join('\n').trim()
      if (latex) blocks.push({ type: 'mathBlock', attrs: { latex } })
      continue
    }

    // Fenced code block
    const fence = line.match(/^```(\w*)\s*$/)
    if (fence) {
      const lang = fence[1] || null
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '')
        i += 1
      }
      i += 1 // skip closing fence
      blocks.push({
        type: 'codeBlock',
        attrs: { language: lang },
        content: codeLines.length ? [{ type: 'text', text: codeLines.join('\n') }] : [],
      })
      continue
    }

    // Divider
    if (/^-{3,}$/.test(line.trim())) {
      blocks.push({ type: 'horizontalRule' })
      i += 1
      continue
    }

    // Heading 1..4
    const heading = line.match(/^(#{1,4})\s+(.+)$/)
    if (heading && heading[1] && heading[2]) {
      blocks.push({
        type: 'heading',
        attrs: { level: heading[1].length },
        content: parseInlineMarkdown(heading[2]),
      })
      i += 1
      continue
    }

    // Task list
    if (/^[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const items: PageJsonContent[] = []
      while (i < lines.length) {
        const m = (lines[i] ?? '').match(/^[-*]\s+\[([ xX])\]\s+(.*)$/)
        if (!m) break
        items.push({
          type: 'taskItem',
          attrs: { checked: m[1]?.toLowerCase() === 'x' },
          content: [{ type: 'paragraph', content: parseInlineMarkdown(m[2] ?? '') }],
        })
        i += 1
      }
      blocks.push({ type: 'taskList', content: items })
      continue
    }

    // Bullet list
    if (/^[-*]\s+/.test(line)) {
      const items: PageJsonContent[] = []
      while (i < lines.length) {
        const m = (lines[i] ?? '').match(/^[-*]\s+(.*)$/)
        if (!m) break
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInlineMarkdown(m[1] ?? '') }],
        })
        i += 1
      }
      blocks.push({ type: 'bulletList', content: items })
      continue
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: PageJsonContent[] = []
      while (i < lines.length) {
        const m = (lines[i] ?? '').match(/^\d+\.\s+(.*)$/)
        if (!m) break
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: parseInlineMarkdown(m[1] ?? '') }],
        })
        i += 1
      }
      blocks.push({ type: 'orderedList', content: items })
      continue
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      const quoteLines: PageJsonContent[] = []
      while (i < lines.length && /^>\s?/.test(lines[i] ?? '')) {
        const content = (lines[i] ?? '').replace(/^>\s?/, '')
        quoteLines.push({ type: 'paragraph', content: parseInlineMarkdown(content) })
        i += 1
      }
      blocks.push({ type: 'blockquote', content: quoteLines })
      continue
    }

    // Blank line
    if (!line.trim()) {
      i += 1
      continue
    }

    blocks.push({ type: 'paragraph', content: parseInlineMarkdown(line) })
    i += 1
  }

  return blocks.length ? { type: 'doc', content: blocks } : null
}
