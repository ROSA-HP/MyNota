import { chartRows, readChart } from './chart/chartData'
import type { PageJsonContent } from '@/lib/database.types'

function inlineToMarkdown(node: PageJsonContent | undefined): string {
  if (!node) return ''
  if (node.type === 'hardBreak') return '  \n'
  if (node.type === 'mathInline') {
    const latex = String(node.attrs?.latex ?? '').trim()
    return latex ? `$${latex}$` : ''
  }
  if (node.type === 'ref') {
    const label = String(node.attrs?.label ?? '').trim()
    return label ? `[[${label}]]` : ''
  }
  if (node.type === 'tag') {
    const name = String(node.attrs?.name ?? '').trim()
    return name ? `##${name}` : ''
  }
  if (node.type === 'date') {
    const iso = String(node.attrs?.iso ?? '').trim()
    return iso
  }
  if (node.type === 'sticker') {
    const id = String(node.attrs?.id ?? '').trim()
    return id ? `[sticker:${id}]` : ''
  }

  if (typeof node.text === 'string') {
    let out = node.text
    const marks = Array.isArray(node.marks) ? node.marks : []
    for (const mark of marks) {
      if (mark.type === 'code') out = `\`${out}\``
      else if (mark.type === 'bold') out = `**${out}**`
      else if (mark.type === 'italic') out = `*${out}*`
      else if (mark.type === 'strike') out = `~~${out}~~`
      else if (mark.type === 'highlight') out = `==${out}==`
      else if (mark.type === 'subscript') out = `~${out}~`
      else if (mark.type === 'superscript') out = `^${out}^`
      else if (mark.type === 'link') {
        const href = String(mark.attrs?.href ?? '').trim()
        if (href) out = `[${out}](${href})`
      }
    }
    return out
  }

  if (!Array.isArray(node.content)) return ''
  return node.content.map(inlineToMarkdown).join('')
}

function listToMarkdown(node: PageJsonContent, ordered: boolean, indent = ''): string[] {
  const items = Array.isArray(node.content) ? node.content : []
  const lines: string[] = []
  items.forEach((item, idx) => {
    const bullet =
      item.type === 'taskItem'
        ? item.attrs?.checked
          ? '- [x] '
          : '- [ ] '
        : ordered
          ? `${idx + 1}. `
          : '- '
    const children = Array.isArray(item.content) ? item.content : []
    children.forEach((child, cIdx) => {
      if (child.type === 'paragraph') {
        const txt = inlineToMarkdown(child)
        lines.push(cIdx === 0 ? `${indent}${bullet}${txt}` : `${indent}  ${txt}`)
      } else if (child.type === 'bulletList') {
        lines.push(...listToMarkdown(child, false, `${indent}  `))
      } else if (child.type === 'orderedList') {
        lines.push(...listToMarkdown(child, true, `${indent}  `))
      } else if (child.type === 'taskList') {
        lines.push(...listToMarkdown(child, false, `${indent}  `))
      } else {
        const nested = blockToMarkdown(child)
        if (nested) lines.push(`${indent}  ${nested}`)
      }
    })
  })
  return lines
}

function tableCellText(cell: PageJsonContent): string {
  const children = Array.isArray(cell.content) ? cell.content : []
  return children
    .map((c) => {
      if (c.type === 'paragraph' || c.type === 'heading') return inlineToMarkdown(c)
      if (c.type === 'mathBlock') {
        const latex = String(c.attrs?.latex ?? '').trim()
        return latex ? `$${latex}$` : ''
      }
      return blockToMarkdown(c)
    })
    .filter(Boolean)
    .join(' ')
    .replace(/\|/g, '\\|')
    .replace(/\n+/g, ' ')
    .trim()
}

export function tableNodeToMarkdown(table: PageJsonContent): string {
  const rows = Array.isArray(table.content)
    ? table.content.filter((r) => r.type === 'tableRow')
    : []
  if (rows.length === 0) return ''
  const lines: string[] = []
  const grid = rows.map((r) =>
    (Array.isArray(r.content) ? r.content : []).map((c) => tableCellText(c)),
  )
  const colCount = Math.max(1, ...grid.map((r) => r.length))
  const padRow = (cells: string[]) => {
    const padded = [...cells]
    while (padded.length < colCount) padded.push('')
    return `| ${padded.join(' | ')} |`
  }

  const caption = typeof table.attrs?.caption === 'string' ? table.attrs.caption.trim() : ''
  if (caption) lines.push(`*${caption}*`, '')

  const first = grid[0] ?? []
  lines.push(padRow(first))
  lines.push(`| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`)
  for (let i = 1; i < grid.length; i += 1) {
    lines.push(padRow(grid[i] ?? []))
  }
  return lines.join('\n')
}

function blockToMarkdown(node: PageJsonContent): string {
  switch (node.type) {
    case 'paragraph':
      return inlineToMarkdown(node)

    case 'heading': {
      const level = Math.min(4, Math.max(1, Number(node.attrs?.level ?? 1)))
      return `${'#'.repeat(level)} ${inlineToMarkdown(node)}`
    }

    case 'horizontalRule':
      return '---'

    case 'codeBlock': {
      const lang = typeof node.attrs?.language === 'string' ? node.attrs.language : ''
      const body = inlineToMarkdown(node)
      return `\`\`\`${lang}\n${body}\n\`\`\``
    }

    case 'mathBlock': {
      const latex = String(node.attrs?.latex ?? '').trim()
      return latex ? `$$\n${latex}\n$$` : ''
    }

    case 'blockquote': {
      const children = Array.isArray(node.content) ? node.content : []
      return children
        .map((c) => blockToMarkdown(c))
        .filter(Boolean)
        .join('\n')
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n')
    }

    case 'bulletList':
      return listToMarkdown(node, false).join('\n')

    case 'orderedList':
      return listToMarkdown(node, true).join('\n')

    case 'taskList':
      return listToMarkdown(node, false).join('\n')

    case 'details': {
      const children = Array.isArray(node.content) ? node.content : []
      const summary = children.find((c) => c.type === 'detailsSummary')
      const body = children.find((c) => c.type === 'detailsContent')
      const lines: string[] = []
      if (summary) lines.push(`> **${inlineToMarkdown(summary)}**`)
      if (body && Array.isArray(body.content)) {
        const inner = body.content.map(blockToMarkdown).filter(Boolean).join('\n\n')
        if (inner) lines.push(inner)
      }
      return lines.join('\n\n')
    }

    case 'callout': {
      const variant = String(node.attrs?.variant ?? 'note').toUpperCase()
      const title = String(node.attrs?.title ?? '').trim()
      const header = title ? `[!${variant}] ${title}` : `[!${variant}]`
      const children = Array.isArray(node.content) ? node.content : []
      const inner = children.map(blockToMarkdown).filter(Boolean).join('\n\n')
      const bodyLines = inner
        ? inner
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n')
        : '>'
      return `> ${header}\n${bodyLines}`
    }

    case 'table':
      return tableNodeToMarkdown(node)

    case 'chart': {
      const chart = readChart(node.attrs?.data)
      const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
      const [head = [], ...rows] = chartRows(chart)
      const row = (cells: string[]) => `| ${cells.map(cell).join(' | ')} |`
      const title = [chart.title, chart.yLabel].filter(Boolean).join(' · ')
      return [...(title ? [`*${title}*`, ''] : []), row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n')
    }

    case 'columns': {
      const cols = Array.isArray(node.content) ? node.content : []
      return cols
        .map((col) =>
          (Array.isArray(col.content) ? col.content : [])
            .map(blockToMarkdown)
            .filter(Boolean)
            .join('\n\n'),
        )
        .filter(Boolean)
        .join('\n\n---\n\n')
    }

    case 'cornell': {
      const parts = Array.isArray(node.content) ? node.content : []
      const lines: string[] = []
      for (const part of parts) {
        if (part.type === 'cornellHeader') {
          const meta = [
            part.attrs?.subject ? `Subject: ${String(part.attrs.subject)}` : '',
            part.attrs?.topic ? `Topic: ${String(part.attrs.topic)}` : '',
            part.attrs?.date ? `Date: ${String(part.attrs.date)}` : '',
            part.attrs?.className ? `Class: ${String(part.attrs.className)}` : '',
          ].filter(Boolean)
          if (meta.length) lines.push(meta.join(' | '))
        } else if (part.type === 'cornellCues') {
          const cues = (Array.isArray(part.content) ? part.content : [])
            .map(blockToMarkdown)
            .filter(Boolean)
            .join('\n')
          if (cues) lines.push(`### Cues\n${cues}`)
        } else if (part.type === 'cornellNotes') {
          const notes = (Array.isArray(part.content) ? part.content : [])
            .map(blockToMarkdown)
            .filter(Boolean)
            .join('\n\n')
          if (notes) lines.push(`### Notes\n${notes}`)
        } else if (part.type === 'cornellSummary') {
          const sum = (Array.isArray(part.content) ? part.content : [])
            .map(blockToMarkdown)
            .filter(Boolean)
            .join('\n\n')
          if (sum) lines.push(`### Summary\n${sum}`)
        }
      }
      return lines.join('\n\n')
    }

    case 'flowChain': {
      const steps = (Array.isArray(node.content) ? node.content : [])
        .map((step) => inlineToMarkdown(step).trim())
        .filter(Boolean)
      return steps.join(' → ')
    }

    case 'image': {
      // Files are private: the export names the picture, it cannot link to it.
      const text = (raw: unknown) => (typeof raw === 'string' ? raw.replace(/[[\]\n]/g, ' ').trim() : '')
      const alt = text(node.attrs?.alt) || text(node.attrs?.caption)
      const caption = text(node.attrs?.caption)
      const labels = text(node.attrs?.labelText)
      return [`![${alt || 'image'}](image)`, caption && `*${caption}*`, labels].filter(Boolean).join('\n\n')
    }

    case 'drawing': {
      const alt = typeof node.attrs?.alt === 'string' ? node.attrs.alt.trim() : ''
      return alt ? `![${alt}](drawing)` : '![drawing](drawing)'
    }

    default: {
      if (Array.isArray(node.content)) {
        return node.content.map(blockToMarkdown).filter(Boolean).join('\n\n')
      }
      return ''
    }
  }
}

/** Exports a ProseMirror/Tiptap JSON document cleanly as Markdown (`$...$` / `$$...$$`, GFM tables, etc.). */
export function toMarkdown(
  doc: PageJsonContent | null | undefined,
  opts?: { hasAnnotations?: boolean },
): string {
  if (!doc || !Array.isArray(doc.content)) return ''
  const body = doc.content
    .map(blockToMarkdown)
    .map((s) => s.trimEnd())
    .filter((s) => s.length > 0)
    .join('\n\n')
  if (opts?.hasAnnotations) {
    return `${body}\n\n*Note: annotations are not included in Markdown export.*`
  }
  return body
}
