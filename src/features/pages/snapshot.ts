import type { PageJsonContent, PageOutlineItem } from '@/lib/database.types'
import { MAX_PAGE_BODY_CHARS, MAX_PAGE_CONTENT_BYTES, MAX_PAGE_TITLE, type PageSnapshotPayload } from './types'

const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'listItem',
  'taskItem',
])

function inlineText(node: PageJsonContent | undefined): string {
  if (!node) return ''
  if (node.type === 'hardBreak') return '\n'
  if (typeof node.text === 'string') return node.text
  if (!Array.isArray(node.content)) return ''
  return node.content.map(inlineText).join('')
}

function collectBlockText(node: PageJsonContent, out: string[]): void {
  if (node.type === 'heading' || node.type === 'paragraph') {
    const text = inlineText(node).trimEnd()
    if (text.length > 0) out.push(text)
    return
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) collectBlockText(child, out)
  } else if (typeof node.text === 'string' && node.text.trim()) {
    out.push(node.text)
  }
}

/** Extracts plain body text for search indexing and Postgres snapshots (capped at 300k chars). */
export function extractBodyText(doc: PageJsonContent | null | undefined): string {
  if (!doc || !Array.isArray(doc.content)) return ''
  const parts: string[] = []
  collectBlockText(doc, parts)
  const joined = parts.join('\n').trim()
  return joined.length > MAX_PAGE_BODY_CHARS ? joined.slice(0, MAX_PAGE_BODY_CHARS) : joined
}

/** Extracts heading outline entries `{ uid, level, text }` for quick navigation & DB snapshot. */
export function extractOutline(doc: PageJsonContent | null | undefined): PageOutlineItem[] {
  if (!doc) return []
  const items: PageOutlineItem[] = []
  const visit = (node: PageJsonContent) => {
    if (node.type === 'heading') {
      const rawLevel = Number(node.attrs?.level ?? 1)
      const level = (rawLevel === 2 || rawLevel === 3 ? rawLevel : 1) as 1 | 2 | 3
      const text = inlineText(node).replace(/\s+/g, ' ').trim()
      const uid = typeof node.attrs?.uid === 'string' ? node.attrs.uid : ''
      if (text) items.push({ uid, level, text: text.slice(0, 200) })
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) visit(child)
    }
  }
  visit(doc)
  return items
}

/** Counts words across Latin, German, and Arabic text. */
export function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

/** True when a stored ProseMirror JSON document has actual text or more than one empty block. */
export function hasMeaningfulContent(doc: PageJsonContent | null | undefined): boolean {
  if (!doc || !Array.isArray(doc.content) || doc.content.length === 0) return false
  if (extractBodyText(doc).length > 0) return true
  if (doc.content.length > 1) return true
  const first = doc.content[0]
  return Boolean(first && first.type && !BLOCK_TYPES.has(first.type))
}

/** Fits `content_json` under Postgres's 3 MB check constraint. */
function fitContentJson(doc: PageJsonContent | null | undefined): PageJsonContent | null {
  if (!doc || doc.type !== 'doc') return null
  const json = JSON.stringify(doc)
  if (new TextEncoder().encode(json).byteLength <= MAX_PAGE_CONTENT_BYTES) return doc
  return null
}

/** Builds a snapshot payload ready to upsert/update on `public.pages`. */
export function buildPageSnapshot(input: {
  id: string
  title: string
  contentJson: PageJsonContent | null | undefined
}): PageSnapshotPayload {
  const title = input.title.trim().slice(0, MAX_PAGE_TITLE)
  const body_text = extractBodyText(input.contentJson)
  const outline = extractOutline(input.contentJson)
  const word_count = countWords(body_text)
  const content_json = fitContentJson(input.contentJson)
  return {
    id: input.id,
    title,
    outline,
    body_text,
    content_json,
    word_count,
  }
}

/** Deterministic string fingerprint so unchanged snapshots skip Postgres writes. */
export function snapshotFingerprint(s: Omit<PageSnapshotPayload, 'id'>): string {
  return JSON.stringify([s.title, s.outline, s.body_text, s.content_json, s.word_count])
}
