import { PALETTE, dirFor, makeNode, newId } from '@/ai/pipeline/convert'
import type {
  DetailBlock,
  NodeRow,
  NodeType,
  PageJsonContent,
  PageNodeLinkRow,
} from '@/lib/database.types'
import { normalizeForSearch } from '@/lib/searchText'
import { splitCardMarker } from '../cards/pageCardDrafts'
import { extractTableMatrix } from '../editor/TableNodes'

export const MAX_BRIDGE_BLOCKS = 150

export interface QuickBridgeBlock {
  key: string
  pageUid: string
  sectionKey: string
  title: string
  summary: string
  type: NodeType | null
  details: DetailBlock[]
  existingNodeId: string | null
  include: boolean
}

export interface QuickBridgeSection {
  key: string
  pageUid: string
  title: string
  existingSectionId: string | null
  include: boolean
}

export interface QuickBridgePlan {
  sections: QuickBridgeSection[]
  blocks: QuickBridgeBlock[]
  truncated: boolean
  droppedCount: number
}

const TERM_DEF_RE = /^([^\n:–—-]{2,80}?)\s*(?::|—|–|-)\s+(.+)$/
const URL_PREFIX_RE = /^(?:https?|mailto|ftp):/i
const CLOZE_RE = /\{\{[^{}]+\}\}/

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

/** Extracts readable plain text + inline math formulas from any Tiptap JSON node. */
function collectInline(node: PageJsonContent | undefined): {
  text: string
  formulas: string[]
} {
  const parts: string[] = []
  const formulas: string[] = []
  const walk = (n: PageJsonContent | undefined) => {
    if (!n) return
    if (n.type === 'mathInline' || n.type === 'mathBlock') {
      const latex = String(n.attrs?.latex ?? '').trim()
      if (latex) {
        formulas.push(latex)
        parts.push(latex)
      }
      return
    }
    if (n.type === 'ref') {
      const label = String(n.attrs?.label ?? '').trim()
      if (label) parts.push(label)
      return
    }
    if (n.type === 'tag') {
      const name = String(n.attrs?.name ?? '').trim()
      if (name) parts.push(`#${name}`)
      return
    }
    if (n.type === 'date') {
      const iso = String(n.attrs?.iso ?? '').trim()
      if (iso) parts.push(iso)
      return
    }
    if (n.type === 'hardBreak') {
      parts.push(' ')
      return
    }
    if (typeof n.text === 'string') {
      parts.push(n.text)
    }
    if (Array.isArray(n.content)) {
      n.content.forEach((child, idx) => {
        if (idx > 0 && (child.type === 'paragraph' || child.type === 'heading')) {
          parts.push(' ')
        }
        walk(child)
      })
    }
  }
  walk(node)
  return { text: parts.join('').replace(/\s+/g, ' ').trim(), formulas }
}

function dedupeFormulas(formulas: string[], into: DetailBlock[]): void {
  const seen = new Set(
    into.filter((d): d is Extract<DetailBlock, { kind: 'formula' }> => d.kind === 'formula').map((d) => d.latex),
  )
  for (const latex of formulas) {
    const clean = latex.trim()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    into.push({ kind: 'formula', latex: clean })
  }
}

function detailFromText(raw: string): DetailBlock {
  const card = splitCardMarker(raw)
  if (card && card.front && card.back) {
    return { kind: 'question', front: clip(card.front, 300), back: clip(card.back, 400) }
  }
  if (CLOZE_RE.test(raw)) {
    return { kind: 'cloze', text: clip(raw, 400) }
  }
  return { kind: 'bullet', text: clip(raw, 500) }
}

/** Parses one listItem or taskItem into block fields + nested child details. */
function listItemToBlockData(item: PageJsonContent): {
  title: string
  summary: string
  type: NodeType | null
  details: DetailBlock[]
} | null {
  const children = Array.isArray(item.content) ? item.content : []
  if (!children.length) return null

  const first = children[0]
  const head = collectInline(first)
  const details: DetailBlock[] = []
  dedupeFormulas(head.formulas, details)

  let title: string
  let summary = ''
  let type: NodeType | null = null

  const card = splitCardMarker(head.text)
  if (card && card.front && card.back) {
    title = clip(card.front, 160)
    summary = clip(card.back, 240)
    type = 'concept'
    details.push({ kind: 'question', front: clip(card.front, 300), back: clip(card.back, 400) })
  } else {
    const termMatch = !URL_PREFIX_RE.test(head.text) ? head.text.match(TERM_DEF_RE) : null
    if (termMatch?.[1] && termMatch[2]) {
      title = clip(termMatch[1], 160)
      summary = clip(termMatch[2], 240)
      type = 'definition'
      if (termMatch[2].length > 140) details.push({ kind: 'text', text: clip(termMatch[2], 500) })
    } else {
      title = clip(head.text, 160)
      if (head.text.length > 160) {
        details.push({ kind: 'text', text: clip(head.text, 500) })
      }
      if (CLOZE_RE.test(head.text)) {
        details.push({ kind: 'cloze', text: clip(head.text, 400) })
      }
    }
  }

  const walkNested = (node: PageJsonContent) => {
    if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
      for (const li of Array.isArray(node.content) ? node.content : []) {
        const subChildren = Array.isArray(li.content) ? li.content : []
        const subFirst = subChildren[0]
        const subInfo = collectInline(subFirst)
        if (subInfo.text) details.push(detailFromText(subInfo.text))
        dedupeFormulas(subInfo.formulas, details)
        subChildren.slice(1).forEach(walkNested)
      }
      return
    }
    if (node.type === 'mathBlock') {
      const latex = String(node.attrs?.latex ?? '').trim()
      if (latex) dedupeFormulas([latex], details)
      return
    }
    const info = collectInline(node)
    if (info.text) details.push(detailFromText(info.text))
    dedupeFormulas(info.formulas, details)
  }

  children.slice(1).forEach(walkNested)
  if (!title && !details.length) return null
  return { title: title || '•', summary, type, details }
}

function isVocabTable(table: PageJsonContent, matrix: string[][]): boolean {
  if (String(table.attrs?.cards ?? '') === 'vocab') return true
  if (matrix.length < 2) return false
  const header = matrix[0] ?? []
  if (header.length < 2 || header.length > 4) return false
  const joined = header.map((c) => normalizeForSearch(c)).join(' ')
  return (
    /(term|word|vocab|begriff|wort|مصطلح|كلمة)/.test(joined) &&
    /(meaning|definition|translation|bedeutung|übersetzung|معنى|ترجمة)/.test(joined)
  )
}

/** Flatten top-level layout wrappers (`columns`, `cornell`, `details`) into sequential blocks. */
function flattenTopLevel(content: PageJsonContent | null | undefined): PageJsonContent[] {
  const out: PageJsonContent[] = []
  const visit = (nodes: PageJsonContent[] | undefined) => {
    for (const n of nodes ?? []) {
      if (n.type === 'columns') {
        for (const col of n.content ?? []) visit(col.content)
      } else if (n.type === 'cornell') {
        for (const part of n.content ?? []) {
          if (part.type !== 'cornellHeader') visit(part.content)
        }
      } else if (n.type === 'details') {
        visit(n.content)
      } else {
        out.push(n)
      }
    }
  }
  visit(content?.content)
  return out
}

/**
 * Pure rule-based (no AI) converter from a Page document into a previewable map-merge plan.
 */
export function extractQuickMapPlan(input: {
  content: PageJsonContent | null
  pageTitle: string
  targetRootId: string
  fallbackSectionTitle: string
  existingNodes: Record<string, NodeRow>
  existingLinks: PageNodeLinkRow[]
}): QuickBridgePlan {
  const nodesByUid = new Map<string, string>()
  for (const link of input.existingLinks) {
    if (link.page_uid && input.existingNodes[link.node_id]) {
      nodesByUid.set(link.page_uid, link.node_id)
    }
  }

  // Index existing direct sections under targetRootId by normalized title for reuse.
  const existingSectionsByNormTitle = new Map<string, NodeRow>()
  for (const n of Object.values(input.existingNodes)) {
    if (n.parent_id === input.targetRootId && n.level === 'section') {
      const key = normalizeForSearch(n.title)
      if (key && !existingSectionsByNormTitle.has(key)) {
        existingSectionsByNormTitle.set(key, n)
      }
    }
  }

  const sections: QuickBridgeSection[] = []
  const blocks: QuickBridgeBlock[] = []
  let activeSection: QuickBridgeSection | null = null
  let totalBlocksSeen = 0
  let uidCounter = 0

  const ensureSection = (title: string, uid: string): QuickBridgeSection => {
    const linkedId = uid ? nodesByUid.get(uid) : undefined
    const linkedNode = linkedId ? input.existingNodes[linkedId] : undefined
    const matchedByTitle = existingSectionsByNormTitle.get(normalizeForSearch(title))
    const existing =
      linkedNode && linkedNode.parent_id === input.targetRootId && linkedNode.level === 'section'
        ? linkedNode
        : matchedByTitle

    const existingInPlan = existing
      ? sections.find((s) => s.existingSectionId === existing.id)
      : undefined
    if (existingInPlan) return existingInPlan

    const sec: QuickBridgeSection = {
      key: `sec-${sections.length + 1}`,
      pageUid: uid,
      title: clip(title, 180) || input.fallbackSectionTitle,
      existingSectionId: existing?.id ?? null,
      include: true,
    }
    sections.push(sec)
    return sec
  }

  const pushBlock = (
    pageUid: string,
    data: { title: string; summary: string; type: NodeType | null; details: DetailBlock[] },
  ) => {
    totalBlocksSeen += 1
    if (blocks.length >= MAX_BRIDGE_BLOCKS) return
    if (!activeSection) {
      activeSection = ensureSection(
        input.pageTitle.trim() || input.fallbackSectionTitle,
        'page-root-section',
      )
    }
    const existingId = pageUid ? (nodesByUid.get(pageUid) ?? null) : null
    const existingNode = existingId ? input.existingNodes[existingId] : undefined
    blocks.push({
      key: `blk-${blocks.length + 1}`,
      pageUid,
      sectionKey: activeSection.key,
      title: data.title,
      summary: data.summary,
      type: data.type,
      details: data.details,
      existingNodeId: existingNode && existingNode.level === 'block' ? existingNode.id : null,
      include: true,
    })
  }

  const nextUid = (node: PageJsonContent | undefined, fallbackPrefix: string): string => {
    const raw = typeof node?.attrs?.uid === 'string' ? node.attrs.uid.trim() : ''
    if (raw) return raw
    uidCounter += 1
    return `${fallbackPrefix}-${uidCounter}`
  }

  const topNodes = flattenTopLevel(input.content)

  for (const node of topNodes) {
    if (node.type === 'heading') {
      const level = Number(node.attrs?.level ?? 1)
      const { text, formulas } = collectInline(node)
      if (!text) continue
      const uid = nextUid(node, 'h')
      if (level <= 2) {
        activeSection = ensureSection(text, uid)
      } else {
        const details: DetailBlock[] = []
        dedupeFormulas(formulas, details)
        pushBlock(uid, { title: clip(text, 160), summary: '', type: 'concept', details })
      }
      continue
    }

    if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
      const items = Array.isArray(node.content) ? node.content : []
      items.forEach((item, idx) => {
        const parsed = listItemToBlockData(item)
        if (!parsed) return
        const uid = nextUid(item, `li-${idx}`)
        pushBlock(uid, parsed)
      })
      continue
    }

    if (node.type === 'callout') {
      const variant = String(node.attrs?.variant ?? 'note')
      const customTitle = String(node.attrs?.title ?? '').trim()
      const children = Array.isArray(node.content) ? node.content : []
      const details: DetailBlock[] = []
      const textChunks: string[] = []
      for (const child of children) {
        if (child.type === 'mathBlock') {
          const latex = String(child.attrs?.latex ?? '').trim()
          if (latex) dedupeFormulas([latex], details)
          continue
        }
        const info = collectInline(child)
        dedupeFormulas(info.formulas, details)
        if (info.text) textChunks.push(info.text)
      }
      const firstLine = textChunks[0] ?? ''
      const title = clip(customTitle || firstLine || variant, 160)
      const rest = customTitle ? textChunks : textChunks.slice(1)
      for (const line of rest) {
        if (variant === 'example') details.push({ kind: 'example', text: clip(line, 400) })
        else details.push(detailFromText(line))
      }
      const type: NodeType =
        variant === 'example'
          ? 'example'
          : variant === 'definition'
            ? 'definition'
            : variant === 'warning'
              ? 'warning'
              : variant === 'formula' || variant === 'key'
                ? 'formula'
                : 'concept'
      const summary = clip(rest[0] ?? (customTitle ? firstLine : ''), 240)
      if (title || details.length) {
        pushBlock(nextUid(node, 'co'), { title, summary, type, details })
      }
      continue
    }

    if (node.type === 'mathBlock') {
      const latex = String(node.attrs?.latex ?? '').trim()
      if (!latex) continue
      pushBlock(nextUid(node, 'math'), {
        title: clip(latex, 120),
        summary: '',
        type: 'formula',
        details: [{ kind: 'formula', latex }],
      })
      continue
    }

    if (node.type === 'table') {
      const matrix = extractTableMatrix(node)
      if (!matrix.length) continue
      const tableUid = nextUid(node, 'tbl')
      if (isVocabTable(node, matrix)) {
        const headers = (matrix[0] ?? []).map((h) => normalizeForSearch(h))
        const artIdx = headers.findIndex((h) => /(article|art|gender|genus|أداة)/.test(h))
        const plurIdx = headers.findIndex((h) => /(plural|جمع)/.test(h))
        const termIdx = headers.findIndex((h) => /(term|word|vocab|begriff|مصطلح|كلمة)/.test(h))
        const meanIdx = headers.findIndex((h) => /(meaning|def|trans|bedeut|معنى|ترجمة)/.test(h))

        const tCol = termIdx >= 0 ? termIdx : 0
        const mCol = meanIdx >= 0 ? meanIdx : tCol === 0 ? 1 : 0

        matrix.slice(1).forEach((row, rIdx) => {
          const term = (row[tCol] ?? '').trim()
          const meaning = (row[mCol] ?? '').trim()
          if (!term && !meaning) return
          const article = artIdx >= 0 ? (row[artIdx] ?? '').trim() : ''
          const plural = plurIdx >= 0 ? (row[plurIdx] ?? '').trim() : ''
          pushBlock(`${tableUid}:r${rIdx + 1}`, {
            title: clip(term || meaning, 160),
            summary: clip(meaning, 240),
            type: 'definition',
            details: [
              {
                kind: 'vocab',
                term: clip(term, 140),
                meaning: clip(meaning, 240),
                ...(article ? { article: clip(article, 30) } : {}),
                ...(plural ? { plural: clip(plural, 100) } : {}),
              },
            ],
          })
        })
      } else {
        const header = matrix[0] ?? []
        const bodyRows = matrix.length > 1 ? matrix.slice(1) : matrix
        bodyRows.forEach((row, rIdx) => {
          const nonEmpty = row.map((c) => c.trim())
          if (nonEmpty.every((c) => !c)) return
          const title = clip(nonEmpty.find(Boolean) ?? '', 160)
          const details = nonEmpty
            .map((cell, cIdx) => {
              if (!cell || cIdx === 0) return null
              const h = header[cIdx]?.trim()
              const line = h && matrix.length > 1 ? `${h}: ${cell}` : cell
              return { kind: 'bullet' as const, text: clip(line, 400) }
            })
            .filter((x): x is Extract<DetailBlock, { kind: 'bullet' }> => x !== null)
          pushBlock(`${tableUid}:r${rIdx + 1}`, {
            title,
            summary: details[0]?.text ? clip(details[0].text, 240) : '',
            type: 'comparison',
            details,
          })
        })
      }
      continue
    }

    if (node.type === 'flowChain') {
      const steps = (node.content ?? [])
        .map((s) => collectInline(s).text)
        .filter(Boolean)
      if (!steps.length) continue
      pushBlock(nextUid(node, 'flow'), {
        title: clip(steps.join(' → '), 160),
        summary: clip(steps.slice(0, 4).join(' → '), 240),
        type: 'process_step',
        details: steps.map((st, idx) => ({ kind: 'bullet' as const, text: `${idx + 1}. ${st}` })),
      })
      continue
    }

    if (node.type === 'paragraph' || node.type === 'blockquote') {
      const info = collectInline(node)
      if (!info.text && !info.formulas.length) continue
      const uid = nextUid(node, 'p')
      const details: DetailBlock[] = []
      dedupeFormulas(info.formulas, details)

      const card = splitCardMarker(info.text)
      if (card && card.front && card.back) {
        details.push({ kind: 'question', front: clip(card.front, 300), back: clip(card.back, 400) })
        pushBlock(uid, {
          title: clip(card.front, 160),
          summary: clip(card.back, 240),
          type: 'concept',
          details,
        })
        continue
      }

      const termMatch = !URL_PREFIX_RE.test(info.text) ? info.text.match(TERM_DEF_RE) : null
      if (termMatch?.[1] && termMatch[2]) {
        if (termMatch[2].length > 140) details.push({ kind: 'text', text: clip(termMatch[2], 500) })
        pushBlock(uid, {
          title: clip(termMatch[1], 160),
          summary: clip(termMatch[2], 240),
          type: 'definition',
          details,
        })
        continue
      }

      if (CLOZE_RE.test(info.text)) {
        details.push({ kind: 'cloze', text: clip(info.text, 400) })
      } else if (info.text.length > 160) {
        details.push({ kind: 'text', text: clip(info.text, 500) })
      }

      pushBlock(uid, {
        title: clip(info.text || info.formulas[0] || '', 160),
        summary: info.text.length > 160 ? clip(info.text, 240) : '',
        type: node.type === 'blockquote' ? 'example' : 'concept',
        details,
      })
    }
  }

  return {
    sections,
    blocks,
    truncated: totalBlocksSeen > MAX_BRIDGE_BLOCKS,
    droppedCount: Math.max(0, totalBlocksSeen - MAX_BRIDGE_BLOCKS),
  }
}

/**
 * Turns a reviewed QuickBridgePlan into idempotent NodeRow creations, in-place patches, and links.
 * Existing user-created blocks not mapped in `page_node_links` are left untouched.
 */
export function buildQuickApplyMutation(input: {
  plan: QuickBridgePlan
  mapId: string
  pageId: string
  targetRootId: string
  existingNodes: Record<string, NodeRow>
  lang: string | null
}): {
  add: NodeRow[]
  patches: Array<{ id: string; patch: Partial<NodeRow> }>
  links: Array<Omit<PageNodeLinkRow, 'created_at'>>
} {
  const add: NodeRow[] = []
  const patches: Array<{ id: string; patch: Partial<NodeRow> }> = []
  const links: Array<Omit<PageNodeLinkRow, 'created_at'>> = []

  const existingUnderRoot = Object.values(input.existingNodes).filter(
    (n) => n.parent_id === input.targetRootId,
  )
  let nextSectionOrder = existingUnderRoot.reduce((m, n) => Math.max(m, n.sort_order + 1), 0)
  let sectionColorIdx = existingUnderRoot.filter((n) => n.level === 'section').length

  const childCountByParent = new Map<string, number>()
  for (const n of Object.values(input.existingNodes)) {
    if (!n.parent_id) continue
    childCountByParent.set(
      n.parent_id,
      Math.max(childCountByParent.get(n.parent_id) ?? 0, n.sort_order + 1),
    )
  }

  const resolvedSectionIdByKey = new Map<string, string>()

  for (const sec of input.plan.sections) {
    const hasIncludedBlock = input.plan.blocks.some((b) => b.include && b.sectionKey === sec.key)
    if (!sec.include && !hasIncludedBlock) continue

    if (sec.existingSectionId && input.existingNodes[sec.existingSectionId]) {
      resolvedSectionIdByKey.set(sec.key, sec.existingSectionId)
      if (sec.pageUid) {
        links.push({
          map_id: input.mapId,
          page_id: input.pageId,
          page_uid: sec.pageUid,
          node_id: sec.existingSectionId,
        })
      }
      continue
    }

    const secId = newId()
    const node = makeNode({
      id: secId,
      map_id: input.mapId,
      parent_id: input.targetRootId,
      sort_order: nextSectionOrder++,
      level: 'section',
      title: sec.title,
      color: PALETTE[sectionColorIdx++ % PALETTE.length] ?? 'yellow',
      importance: 'core',
      lang: input.lang,
      dir: dirFor(input.lang),
      origin: 'user',
    })
    add.push(node)
    resolvedSectionIdByKey.set(sec.key, secId)
    if (sec.pageUid) {
      links.push({
        map_id: input.mapId,
        page_id: input.pageId,
        page_uid: sec.pageUid,
        node_id: secId,
      })
    }
  }

  for (const blk of input.plan.blocks) {
    if (!blk.include) continue
    const parentId = resolvedSectionIdByKey.get(blk.sectionKey)
    if (!parentId) continue

    if (blk.existingNodeId && input.existingNodes[blk.existingNodeId]) {
      patches.push({
        id: blk.existingNodeId,
        patch: {
          title: blk.title,
          summary: blk.summary,
          type: blk.type,
          details: blk.details,
          lang: input.lang,
          dir: dirFor(input.lang),
        },
      })
      if (blk.pageUid) {
        links.push({
          map_id: input.mapId,
          page_id: input.pageId,
          page_uid: blk.pageUid,
          node_id: blk.existingNodeId,
        })
      }
      continue
    }

    const nodeId = newId()
    const sortOrder = childCountByParent.get(parentId) ?? 0
    childCountByParent.set(parentId, sortOrder + 1)
    add.push(
      makeNode({
        id: nodeId,
        map_id: input.mapId,
        parent_id: parentId,
        sort_order: sortOrder,
        level: 'block',
        title: blk.title,
        summary: blk.summary,
        type: blk.type,
        details: blk.details,
        lang: input.lang,
        dir: dirFor(input.lang),
        origin: 'user',
      }),
    )
    if (blk.pageUid) {
      links.push({
        map_id: input.mapId,
        page_id: input.pageId,
        page_uid: blk.pageUid,
        node_id: nodeId,
      })
    }
  }

  return { add, patches, links }
}
