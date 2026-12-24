import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import type { PageJsonContent } from '@/lib/database.types'
import { lineKey } from './segments'
import type { Segment } from './types'

/** What a person changed in a built page, and how to take a change back. */

export interface PlacedBlock {
  pos: number
  node: PMNode
}

export function blocksByUid(doc: PMNode): Map<string, PlacedBlock> {
  const out = new Map<string, PlacedBlock>()
  doc.descendants((node, pos) => {
    const uid: unknown = node.attrs.uid
    if (typeof uid === 'string' && uid && !out.has(uid)) out.set(uid, { pos, node })
    return !node.isTextblock
  })
  return out
}

export function jsonByUid(doc: PageJsonContent): Map<string, PageJsonContent> {
  const out = new Map<string, PageJsonContent>()
  const walk = (n: PageJsonContent) => {
    const uid = n.attrs?.uid
    if (typeof uid === 'string' && uid && !out.has(uid)) out.set(uid, n)
    n.content?.forEach(walk)
  }
  walk(doc)
  return out
}

/** Without ids and empty attributes, so that only a real change counts. */
function plain(node: PageJsonContent, own: boolean): unknown {
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([k, v]) => !['uid', 'id', 'open', 'status'].includes(k) && v !== null && v !== undefined && v !== '' && v !== false)
    .sort(([a], [b]) => a.localeCompare(b))
  return [
    node.type,
    attrs,
    node.text ?? '',
    (node.marks ?? []).map((m) => [m.type, m.attrs ?? null]),
    own ? (node.content ?? []).map((c) => plain(c, true)) : [],
  ]
}
const HOLDS_BLOCKS = new Set(['callout', 'details', 'blockquote', 'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem'])

/** Blocks from the source that somebody changed since the AI placed them. */
export function editedBlocks(doc: PageJsonContent, ai: PageJsonContent, sources: Record<string, number[]>): Set<string> {
  const now = jsonByUid(doc)
  const was = jsonByUid(ai)
  const out = new Set<string>()
  for (const uid of Object.keys(sources)) {
    const a = now.get(uid)
    const b = was.get(uid)
    // A box is not edited because a line in it is.
    const own = !HOLDS_BLOCKS.has(b?.type ?? '')
    if (a && b && JSON.stringify(plain(a, own)) !== JSON.stringify(plain(b, own))) out.add(uid)
  }
  return out
}

/** Source text that a person deleted from the page: all its blocks are gone and it stands nowhere else. */
export function removedSegments(
  doc: PageJsonContent,
  segments: readonly Segment[],
  sources: Record<string, number[]>,
  left: ReadonlySet<number>,
  title = '',
): Segment[] {
  const now = jsonByUid(doc)
  const placed = new Set<number>()
  for (const [uid, list] of Object.entries(sources)) if (now.has(uid)) for (const s of list) placed.add(s)
  const candidates = segments.filter((s) => !placed.has(s.n) && !left.has(s.n) && s.text.trim())
  if (!candidates.length) return []
  const all = lineKey(`${title} ${textOf(doc)}`)
  return candidates.filter((s) => {
    const key = lineKey(s.text)
    return key && !all.includes(key)
  })
}

export function textOf(node: PageJsonContent): string {
  if (typeof node.text === 'string') return node.text
  const a = node.attrs
  const own = typeof a?.src === 'string' ? a.src : node.type === 'image' && typeof a?.caption === 'string' ? a.caption : ''
  return `${own}${(node.content ?? []).map(textOf).join('')}${node.type === 'text' || node.type === 'mathInline' ? '' : ' '}`
}

/** Puts a segment's text back after the block that holds the line before it. Returns the new block's id. */
export function restoreSegment(editor: Editor, seg: Segment, sources: Record<string, number[]>): string | null {
  const blocks = blocksByUid(editor.state.doc)
  let best: { n: number; pos: number } | null = null
  for (const [uid, list] of Object.entries(sources)) {
    const at = blocks.get(uid)
    if (!at) continue
    for (const n of list) if (n < seg.n && (!best || n > best.n)) best = { n, pos: at.pos }
  }
  let pos = 0
  if (best) {
    // After the whole top-level block: a paragraph is always allowed there.
    const $pos = editor.state.doc.resolve(best.pos)
    pos = $pos.depth ? $pos.after(1) : best.pos + (editor.state.doc.nodeAt(best.pos)?.nodeSize ?? 0)
  }
  const uid = crypto.randomUUID()
  const ok = editor.commands.insertContentAt(pos, { type: 'paragraph', attrs: { uid }, content: [{ type: 'text', text: seg.text }] })
  return ok ? uid : null
}

/** The block as the AI placed it. */
export function resetBlock(editor: Editor, uid: string, ai: PageJsonContent): boolean {
  const was = jsonByUid(ai).get(uid)
  const at = blocksByUid(editor.state.doc).get(uid)
  if (!was || !at) return false
  let node: PMNode
  try {
    node = editor.schema.nodeFromJSON(was)
  } catch {
    return false
  }
  const $pos = editor.state.doc.resolve(at.pos)
  if (!$pos.parent.canReplaceWith($pos.index(), $pos.index() + 1, node.type)) return false
  editor.view.dispatch(editor.state.tr.replaceWith(at.pos, at.pos + at.node.nodeSize, node))
  return true
}

export interface SectionRange {
  from: number
  to: number
  title: string
  uids: string[]
}
/** From a heading to the next one as high: what "Rebuild this section" works on. */
export function sectionAt(doc: PMNode, uid: string): SectionRange | null {
  const at = blocksByUid(doc).get(uid)
  if (!at) return null
  const tops: Array<{ node: PMNode; pos: number }> = []
  doc.forEach((node, pos) => tops.push({ node, pos }))
  const i = tops.findIndex((t) => at.pos >= t.pos && at.pos < t.pos + t.node.nodeSize)
  let start = i
  while (start > 0 && tops[start]?.node.type.name !== 'heading') start -= 1
  const head = tops[start]
  if (!head) return null
  const level = head.node.type.name === 'heading' ? Number(head.node.attrs.level) : 0
  let end = start + 1
  while (end < tops.length) {
    const n = tops[end]?.node
    if (n?.type.name === 'heading' && (level === 0 || Number(n.attrs.level) <= level)) break
    end += 1
  }
  const last = tops[end - 1]
  if (!last) return null
  const to = last.pos + last.node.nodeSize
  const uids: string[] = []
  doc.nodesBetween(head.pos, to, (n) => {
    if (typeof n.attrs.uid === 'string') uids.push(n.attrs.uid)
    return !n.isTextblock
  })
  return { from: head.pos, to, title: level ? head.node.textContent : '', uids }
}

export const BLOCK_KINDS = ['paragraph', 'h1', 'h2', 'h3', 'bullet', 'number', 'todo', 'callout', 'quote', 'toggle'] as const
export type BlockKind = (typeof BLOCK_KINDS)[number]

export function blockKind(editor: Editor): BlockKind | null {
  for (const level of [1, 2, 3] as const) if (editor.isActive('heading', { level })) return `h${level}`
  if (editor.isActive('taskList')) return 'todo'
  if (editor.isActive('bulletList')) return 'bullet'
  if (editor.isActive('orderedList')) return 'number'
  if (editor.isActive('callout')) return 'callout'
  if (editor.isActive('blockquote')) return 'quote'
  if (editor.isActive('details')) return 'toggle'
  return editor.isActive('paragraph') ? 'paragraph' : null
}

/** Turns the block with the cursor into another kind; its words stay. */
export function setBlockKind(editor: Editor, kind: BlockKind): boolean {
  if (blockKind(editor) === kind) return true
  const chain = editor.chain().focus().clearNodes()
  switch (kind) {
    case 'paragraph':
      return chain.setParagraph().run()
    case 'h1':
    case 'h2':
    case 'h3':
      return chain.setHeading({ level: Number(kind[1]) as 1 | 2 | 3 }).run()
    case 'bullet':
      return chain.toggleBulletList().run()
    case 'number':
      return chain.toggleOrderedList().run()
    case 'todo':
      return chain.toggleTaskList().run()
    case 'callout':
      return chain.wrapIn('callout').run()
    case 'quote':
      return chain.setBlockquote().run()
    case 'toggle': {
      chain.run()
      const { $from } = editor.state.selection
      const from = $from.before()
      const content = $from.parent.toJSON() as PageJsonContent
      return editor.commands.insertContentAt(
        { from, to: $from.after() },
        {
          type: 'details',
          attrs: { open: true },
          content: [
            { type: 'detailsSummary', content: content.content ?? [] },
            { type: 'detailsContent', content: [{ type: 'paragraph' }] },
          ],
        },
      )
    }
  }
}

/** The innermost block at the cursor that came from the source. */
export function currentUid(editor: Editor, sources: Record<string, number[]>): string | null {
  const { $from } = editor.state.selection
  const own: unknown = $from.nodeAfter?.isAtom && !$from.nodeAfter.isText ? $from.nodeAfter.attrs.uid : null
  if (typeof own === 'string' && own) return own
  let first: string | null = null
  for (let d = $from.depth; d > 0; d -= 1) {
    const uid: unknown = $from.node(d).attrs.uid
    if (typeof uid !== 'string' || !uid) continue
    if (sources[uid]) return uid
    first ??= uid
  }
  return first
}
