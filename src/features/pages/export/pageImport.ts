import { z } from 'zod'
import { fitBoardJson } from '../board/boardSnapshot'
import type { PageBoardJson, PageJsonContent, PageSettings } from '@/lib/database.types'
import { convertInlineMathInText, convertPlainMarkdownPaste, sanitizePastedHtml } from '../editor/paste'
import { validateSafeUrl } from '../editor/url'
import { MAX_PAGE_TITLE } from '../types'

export interface ImportedPageDraft {
  title: string
  kind: 'page' | 'sketch'
  icon: string | null
  settings: Partial<PageSettings>
  contentJson: PageJsonContent
  boardJson?: PageBoardJson | null
  skippedImagesCount: number
}

function stripExtension(name: string): string {
  return name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim()
}

function buildTextDoc(text: string): PageJsonContent {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: PageJsonContent[] = lines
    .map((line) => {
      const trimmed = line.trimEnd()
      if (!trimmed) return { type: 'paragraph', content: [] }
      const math = convertInlineMathInText(trimmed)
      return { type: 'paragraph', content: math ?? [{ type: 'text', text: trimmed }] }
    })
  return {
    type: 'doc',
    content: blocks.length ? blocks : [{ type: 'paragraph', content: [] }],
  }
}

/** Imports a Markdown (`.md`) file into a sanitized ProseMirror doc, counting skipped images cleanly. */
export function importMarkdownToPageDraft(rawMarkdown: string, fileName: string): ImportedPageDraft {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n')
  const imgMatches = normalized.match(/!\[[^\]]*\]\([^)]+\)/g)
  const skippedImagesCount = imgMatches ? imgMatches.length : 0

  // Strip Markdown image syntax cleanly so raw `![](...)` garbage does not clutter imported prose.
  const withoutImages = normalized.replace(/!\[([^\]]*)\]\([^)]+\)/g, (_m, alt: string) =>
    alt.trim() ? `[${alt.trim()}]` : '',
  )

  const lines = withoutImages.split('\n')
  let title = stripExtension(fileName)
  let bodyText = withoutImages

  const firstHeadingIdx = lines.findIndex((l) => l.trim().length > 0)
  if (firstHeadingIdx >= 0) {
    const firstLine = lines[firstHeadingIdx] ?? ''
    const h1 = firstLine.match(/^#\s+(.+)$/)
    if (h1 && h1[1]) {
      title = h1[1].trim()
      bodyText = [...lines.slice(0, firstHeadingIdx), ...lines.slice(firstHeadingIdx + 1)].join('\n')
    }
  }

  const parsedMd = convertPlainMarkdownPaste(bodyText)
  const contentJson = parsedMd ?? buildTextDoc(bodyText)
  return {
    title: title.slice(0, MAX_PAGE_TITLE),
    kind: 'page',
    icon: null,
    settings: {},
    contentJson,
    skippedImagesCount,
  }
}

function collectInlineDomNodes(node: Node, marks: NonNullable<PageJsonContent['marks']> = []): PageJsonContent[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const txt = node.textContent ?? ''
    if (!txt) return []
    const next: PageJsonContent = { type: 'text', text: txt }
    if (marks.length) next.marks = marks
    return [next]
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return []
  const el = node as HTMLElement
  const tag = el.tagName.toUpperCase()
  if (tag === 'BR') return [{ type: 'hardBreak' }]

  const nextMarks = [...marks]
  if (tag === 'STRONG' || tag === 'B') nextMarks.push({ type: 'bold' })
  else if (tag === 'EM' || tag === 'I') nextMarks.push({ type: 'italic' })
  else if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') nextMarks.push({ type: 'strike' })
  else if (tag === 'U') nextMarks.push({ type: 'underline' })
  else if (tag === 'CODE') nextMarks.push({ type: 'code' })
  else if (tag === 'SUB') nextMarks.push({ type: 'subscript' })
  else if (tag === 'SUP') nextMarks.push({ type: 'superscript' })
  else if (tag === 'A') {
    const href = validateSafeUrl(el.getAttribute('href') ?? '')
    if (href) {
      nextMarks.push({ type: 'link', attrs: { href, target: '_blank', rel: 'noopener noreferrer' } })
    }
  }

  const out: PageJsonContent[] = []
  for (const child of el.childNodes) {
    out.push(...collectInlineDomNodes(child, nextMarks))
  }
  return out
}

function domBlockToPageNodes(el: HTMLElement): PageJsonContent[] {
  const tag = el.tagName.toUpperCase()
  if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
    return [
      {
        type: 'heading',
        attrs: { level: Number(tag.slice(1)) },
        content: collectInlineDomNodes(el),
      },
    ]
  }
  if (tag === 'HR') return [{ type: 'horizontalRule' }]
  if (tag === 'PRE') {
    return [
      {
        type: 'codeBlock',
        attrs: { language: null },
        content: el.textContent ? [{ type: 'text', text: el.textContent }] : [],
      },
    ]
  }
  if (tag === 'BLOCKQUOTE') {
    const inner: PageJsonContent[] = []
    for (const child of el.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE) inner.push(...domBlockToPageNodes(child as HTMLElement))
      else if (child.textContent?.trim()) {
        inner.push({ type: 'paragraph', content: [{ type: 'text', text: child.textContent }] })
      }
    }
    return [{ type: 'blockquote', content: inner.length ? inner : [{ type: 'paragraph', content: [] }] }]
  }
  if (tag === 'UL' || tag === 'OL') {
    const items: PageJsonContent[] = []
    for (const li of el.children) {
      if (li.tagName.toUpperCase() !== 'LI') continue
      items.push({
        type: 'listItem',
        content: [{ type: 'paragraph', content: collectInlineDomNodes(li) }],
      })
    }
    return items.length ? [{ type: tag === 'OL' ? 'orderedList' : 'bulletList', content: items }] : []
  }
  if (tag === 'TABLE') {
    const rows: PageJsonContent[] = []
    el.querySelectorAll('tr').forEach((tr) => {
      const cells: PageJsonContent[] = []
      tr.querySelectorAll('th, td').forEach((cell) => {
        const isHeader = cell.tagName.toUpperCase() === 'TH'
        cells.push({
          type: isHeader ? 'tableHeader' : 'tableCell',
          content: [{ type: 'paragraph', content: collectInlineDomNodes(cell) }],
        })
      })
      if (cells.length) rows.push({ type: 'tableRow', content: cells })
    })
    return rows.length ? [{ type: 'table', content: rows }] : []
  }

  const inline = collectInlineDomNodes(el)
  if (!inline.length) return []
  return [{ type: 'paragraph', content: inline }]
}

/** Imports a sanitized HTML file into a Page draft, counting stripped `<img>` elements. */
export function importHtmlToPageDraft(rawHtml: string, fileName: string): ImportedPageDraft {
  const rawDoc = new DOMParser().parseFromString(rawHtml, 'text/html')
  const skippedImagesCount = rawDoc.querySelectorAll('img').length
  const htmlTitle =
    rawDoc.querySelector('title')?.textContent?.trim() ||
    rawDoc.querySelector('h1')?.textContent?.trim() ||
    stripExtension(fileName)

  const sanitized = sanitizePastedHtml(rawHtml)
  const cleanDoc = new DOMParser().parseFromString(sanitized, 'text/html')
  const blocks: PageJsonContent[] = []
  for (const child of cleanDoc.body.childNodes) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      blocks.push(...domBlockToPageNodes(child as HTMLElement))
    } else if (child.textContent?.trim()) {
      blocks.push({ type: 'paragraph', content: [{ type: 'text', text: child.textContent.trim() }] })
    }
  }

  return {
    title: htmlTitle.slice(0, MAX_PAGE_TITLE),
    kind: 'page',
    icon: null,
    settings: {},
    contentJson: {
      type: 'doc',
      content: blocks.length ? blocks : [{ type: 'paragraph', content: [] }],
    },
    skippedImagesCount,
  }
}

const BackupPageSchema = z.object({
  title: z.string().max(MAX_PAGE_TITLE).default(''),
  kind: z.enum(['page', 'folder', 'sketch']).default('page'),
  icon: z.string().max(32).nullable().optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  content_json: z
    .object({
      type: z.string().optional(),
      content: z.array(z.unknown()).optional(),
    })
    .passthrough()
    .nullable()
    .optional(),
  board_json: z
    .object({ v: z.literal(1), items: z.array(z.unknown()).max(300) })
    .passthrough()
    .nullable()
    .optional()
    .catch(null),
})

const BackupPayloadSchema = z.union([
  z.object({ pages: z.array(BackupPageSchema) }),
  z.array(BackupPageSchema),
])

export function importJsonPagesBackup(rawJson: string): ImportedPageDraft[] {
  const parsedJson: unknown = JSON.parse(rawJson)
  const checked = BackupPayloadSchema.safeParse(parsedJson)
  if (!checked.success) return []
  const list = Array.isArray(checked.data) ? checked.data : checked.data.pages
  return list
    .filter((p) => p.kind !== 'folder')
    .map((p) => ({
      title: p.title.slice(0, MAX_PAGE_TITLE),
      kind: p.kind === 'sketch' ? 'sketch' : 'page',
      icon: p.icon ?? null,
      settings: (p.settings ?? {}) as Partial<PageSettings>,
      contentJson: (p.content_json as PageJsonContent | undefined) ?? {
        type: 'doc',
        content: [{ type: 'paragraph', content: [] }],
      },
      boardJson: fitBoardJson((p.board_json as PageBoardJson | null | undefined) ?? null),
      skippedImagesCount: 0,
    }))
}
