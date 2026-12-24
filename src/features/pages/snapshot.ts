import { chartText, readChart } from './chart/chartData'
import type {
  PageBoardJson,
  PageJsonContent,
  PageOutlineItem,
  PageRefKind,
  PageRow,
} from '@/lib/database.types'
import { normalizeForSearch } from '@/lib/searchText'
import { boardJsonCards, fitBoardJson } from './board/boardSnapshot'
import { readingOrder } from './board/boardGeometry'
import {
  MAX_PAGE_BODY_CHARS,
  MAX_PAGE_CONTENT_BYTES,
  MAX_PAGE_TITLE,
  type PageSnapshotPayload,
} from './types'

const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'listItem',
  'taskItem',
  'details',
  'detailsSummary',
  'detailsContent',
  'callout',
  'mathBlock',
  'table',
  'columns',
  'cornell',
  'flowChain',
  'drawing',
  'image',
  'chart',
])

export interface ExtractedRef {
  target_kind: PageRefKind
  target_id: string
  target_uid: string
}

export interface TagOccurrence {
  name: string
  blockUid: string
  snippet: string
}

export function inlineText(node: PageJsonContent | undefined): string {
  if (!node) return ''
  if (node.type === 'hardBreak') return '\n'
  if (node.type === 'mathInline' || node.type === 'mathBlock') {
    const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : ''
    return latex.replace(/\\/g, ' ').replace(/\s+/g, ' ').trim()
  }
  if (node.type === 'ref') {
    return typeof node.attrs?.label === 'string' ? node.attrs.label : ''
  }
  if (node.type === 'tag') {
    return typeof node.attrs?.name === 'string' ? `##${node.attrs.name}` : ''
  }
  if (node.type === 'date') {
    return typeof node.attrs?.iso === 'string' ? node.attrs.iso : ''
  }
  if (typeof node.text === 'string') return node.text
  if (!Array.isArray(node.content)) return ''
  return node.content.map(inlineText).join('')
}

function collectBlockText(node: PageJsonContent, out: string[]): void {
  if (node.type === 'callout' && typeof node.attrs?.title === 'string' && node.attrs.title.trim()) {
    out.push(node.attrs.title.trim())
  }
  if (node.type === 'cornellHeader') {
    const parts = [
      typeof node.attrs?.subject === 'string' ? node.attrs.subject.trim() : '',
      typeof node.attrs?.topic === 'string' ? node.attrs.topic.trim() : '',
      typeof node.attrs?.date === 'string' ? node.attrs.date.trim() : '',
      typeof node.attrs?.className === 'string' ? node.attrs.className.trim() : '',
    ].filter(Boolean)
    if (parts.length > 0) out.push(parts.join(' '))
    return
  }
  if (node.type === 'image') {
    for (const raw of [node.attrs?.caption, node.attrs?.alt])
      if (typeof raw === 'string' && raw.trim()) out.push(raw.trim())
    return
  }
  if (node.type === 'chart') {
    const words = chartText(readChart(node.attrs?.data))
    if (words) out.push(words)
    return
  }
  if (node.type === 'drawing') {
    const alt = typeof node.attrs?.alt === 'string' ? node.attrs.alt.trim() : ''
    if (alt) out.push(alt)
    return
  }
  if (node.type === 'mathBlock') {
    const txt = inlineText(node)
    if (txt) out.push(txt)
    return
  }
  if (node.type === 'table') {
    if (typeof node.attrs?.caption === 'string' && node.attrs.caption.trim()) {
      out.push(node.attrs.caption.trim())
    }
    const rows = Array.isArray(node.content) ? node.content : []
    for (const row of rows) {
      if (row.type !== 'tableRow' || !Array.isArray(row.content)) continue
      const cells = row.content
        .map((cell) => {
          const cellParts: string[] = []
          collectBlockText(cell, cellParts)
          return cellParts.join(' ').trim()
        })
        .filter(Boolean)
      if (cells.length > 0) out.push(cells.join(' '))
    }
    return
  }
  if (
    node.type === 'heading' ||
    node.type === 'paragraph' ||
    node.type === 'detailsSummary' ||
    node.type === 'codeBlock' ||
    node.type === 'flowStep'
  ) {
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

/** Extracts heading outline entries `{ uid, level, text }` for levels 1–4 (skips table cells). */
export function extractOutline(doc: PageJsonContent | null | undefined): PageOutlineItem[] {
  if (!doc) return []
  const items: PageOutlineItem[] = []
  const visit = (node: PageJsonContent) => {
    if (node.type === 'table') return
    if (node.type === 'heading') {
      const rawLevel = Number(node.attrs?.level ?? 1)
      const level = (
        rawLevel === 2 || rawLevel === 3 || rawLevel === 4 ? rawLevel : 1
      ) as 1 | 2 | 3 | 4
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

/** Deduplicated key for a `page_refs` row. */
export function pageRefKey(ref: ExtractedRef): string {
  return `${ref.target_kind}:${ref.target_id}:${ref.target_uid}`
}

/** Walks every node (including lists, toggles, blockquotes, tables, callouts) for inline `ref` atoms. */
export function extractPageRefs(doc: PageJsonContent | null | undefined): ExtractedRef[] {
  if (!doc) return []
  const seen = new Map<string, ExtractedRef>()
  const visit = (node: PageJsonContent) => {
    if (node.type === 'ref') {
      const kind = node.attrs?.kind
      const id = node.attrs?.id
      const uid = typeof node.attrs?.uid === 'string' ? node.attrs.uid : ''
      if (
        (kind === 'page' || kind === 'heading' || kind === 'node' || kind === 'equation') &&
        typeof id === 'string' &&
        id.length > 0
      ) {
        const ref: ExtractedRef = {
          target_kind: kind,
          target_id: id,
          target_uid: kind === 'heading' || kind === 'equation' ? uid : '',
        }
        seen.set(pageRefKey(ref), ref)
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) visit(child)
    }
  }
  visit(doc)
  return [...seen.values()]
}

/** Computes a minimal diff between previously saved refs and the newly extracted refs. */
export function diffPageRefs(
  prev: ExtractedRef[],
  next: ExtractedRef[],
): { toAdd: ExtractedRef[]; toRemove: ExtractedRef[] } {
  const prevMap = new Map(prev.map((r) => [pageRefKey(r), r]))
  const nextMap = new Map(next.map((r) => [pageRefKey(r), r]))
  const toAdd: ExtractedRef[] = []
  const toRemove: ExtractedRef[] = []
  for (const [k, r] of nextMap) {
    if (!prevMap.has(k)) toAdd.push(r)
  }
  for (const [k, r] of prevMap) {
    if (!nextMap.has(k)) toRemove.push(r)
  }
  return { toAdd, toRemove }
}

function nodeContainsRef(
  node: PageJsonContent,
  kind: PageRefKind,
  targetId: string,
  targetUid?: string,
): boolean {
  if (node.type === 'ref') {
    if (node.attrs?.kind !== kind || node.attrs?.id !== targetId) return false
    if ((kind === 'heading' || kind === 'equation') && targetUid) {
      return node.attrs?.uid === targetUid
    }
    return true
  }
  if (!Array.isArray(node.content)) return false
  return node.content.some((c) => nodeContainsRef(c, kind, targetId, targetUid))
}

/** Extracts readable block snippets containing a reference to the given target. */
export function extractBacklinkSnippets(
  doc: PageJsonContent | null | undefined,
  kind: PageRefKind,
  targetId: string,
  targetUid?: string,
): Array<{ blockUid: string; snippet: string }> {
  if (!doc) return []
  const out: Array<{ blockUid: string; snippet: string }> = []
  const visit = (node: PageJsonContent) => {
    if (
      (node.type === 'paragraph' ||
        node.type === 'heading' ||
        node.type === 'detailsSummary') &&
      nodeContainsRef(node, kind, targetId, targetUid)
    ) {
      const uid = typeof node.attrs?.uid === 'string' ? node.attrs.uid : ''
      const snippet = inlineText(node).replace(/\s+/g, ' ').trim().slice(0, 240)
      if (snippet) out.push({ blockUid: uid, snippet })
      return
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) visit(child)
    }
  }
  visit(doc)
  return out
}

/** Finds every block in a page document containing inline `tag` atoms (optionally filtered by name). */
export function extractPageTagOccurrences(
  doc: PageJsonContent | null | undefined,
  filterName?: string,
): TagOccurrence[] {
  if (!doc) return []
  const targetNorm = filterName ? normalizeForSearch(filterName) : null
  const out: TagOccurrence[] = []
  const collectTagsInBlock = (node: PageJsonContent, names: Set<string>) => {
    if (node.type === 'tag' && typeof node.attrs?.name === 'string' && node.attrs.name.trim()) {
      const n = node.attrs.name.trim()
      if (!targetNorm || normalizeForSearch(n) === targetNorm) {
        names.add(n)
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) collectTagsInBlock(child, names)
    }
  }
  const visit = (node: PageJsonContent) => {
    if (
      node.type === 'paragraph' ||
      node.type === 'heading' ||
      node.type === 'detailsSummary'
    ) {
      const names = new Set<string>()
      collectTagsInBlock(node, names)
      if (names.size > 0) {
        const blockUid = typeof node.attrs?.uid === 'string' ? node.attrs.uid : ''
        const snippet = inlineText(node).replace(/\s+/g, ' ').trim().slice(0, 240)
        for (const name of names) {
          out.push({ name, blockUid, snippet })
        }
      }
      return
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) visit(child)
    }
  }
  visit(doc)
  return out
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

/**
 * Everything written on a page: the main text, then the cards of its board in reading order.
 * Search, outline, references and tags read this, so card text counts like page text.
 */
export function wholePageDoc(
  main: PageJsonContent | null | undefined,
  board: unknown,
): PageJsonContent | null {
  const cards = readingOrder(boardJsonCards(board))
  if (!cards.length) return main ?? null
  return {
    type: 'doc',
    content: [...(main?.content ?? []), ...cards.flatMap((c) => c.doc.content ?? [])],
  }
}

export function pageRowDoc(row: Pick<PageRow, 'content_json' | 'board_json'>): PageJsonContent | null {
  return wholePageDoc(row.content_json, row.board_json)
}

/** Builds a snapshot payload ready to upsert/update on `public.pages`. */
export function buildPageSnapshot(input: {
  id: string
  title: string
  contentJson: PageJsonContent | null | undefined
  /** Undefined: this save says nothing about the board, the stored copy stays. */
  boardJson?: PageBoardJson | null
}): PageSnapshotPayload {
  const title = input.title.trim().slice(0, MAX_PAGE_TITLE)
  const whole = wholePageDoc(input.contentJson, input.boardJson)
  const body_text = extractBodyText(whole)
  const outline = extractOutline(whole)
  const word_count = countWords(body_text)
  const content_json = fitContentJson(input.contentJson)
  return {
    id: input.id,
    title,
    outline,
    body_text,
    content_json,
    ...(input.boardJson !== undefined ? { board_json: fitBoardJson(input.boardJson) } : {}),
    word_count,
  }
}

/** Deterministic string fingerprint so unchanged snapshots skip Postgres writes. */
export function snapshotFingerprint(s: Omit<PageSnapshotPayload, 'id'>): string {
  return JSON.stringify([
    s.title,
    s.outline,
    s.body_text,
    s.content_json,
    s.word_count,
    s.board_json ?? null,
  ])
}
