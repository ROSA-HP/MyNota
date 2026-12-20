import type {
  DetailBlock,
  NodeRow,
  PageJsonContent,
  PageRow,
} from '@/lib/database.types'
import { resolveFormulaLegend } from '@/lib/formulaLegend'
import { resolveMapDefaultLook } from '../notebook/looks'
import { fetchMapNodeLinks, upsertPageNodeLinks } from './bridgeRepo'
import { usePagesStore } from '../pagesStore'

const CLOZE_RE = /\{\{[^{}]+\}\}/

function pNode(text: string): PageJsonContent {
  return {
    type: 'paragraph',
    content: text ? [{ type: 'text', text }] : [],
  }
}

function refNode(nodeId: string, label: string): PageJsonContent {
  return {
    type: 'ref',
    attrs: { kind: 'node', id: nodeId, uid: '', label },
  }
}

function headingWithNodeRef(
  level: 1 | 2 | 3 | 4,
  uid: string,
  node: NodeRow,
): PageJsonContent {
  return {
    type: 'heading',
    attrs: { level, uid },
    content: [
      { type: 'text', text: node.title.trim() || '…' },
      { type: 'text', text: ' ' },
      refNode(node.id, node.title.trim() || '…'),
    ],
  }
}

/** Maps all 7 `DetailBlock` kinds into Tiptap JSON nodes cleanly. */
export function detailBlocksToPageNodes(details: DetailBlock[]): PageJsonContent[] {
  const out: PageJsonContent[] = []
  let bulletBuffer: string[] = []
  let vocabBuffer: Array<Extract<DetailBlock, { kind: 'vocab' }>> = []

  const flushBullets = () => {
    if (!bulletBuffer.length) return
    out.push({
      type: 'bulletList',
      content: bulletBuffer.map((text) => ({
        type: 'listItem',
        content: [pNode(text)],
      })),
    })
    bulletBuffer = []
  }

  const flushVocab = () => {
    if (!vocabBuffer.length) return
    const hasArticle = vocabBuffer.some((v) => Boolean(v.article))
    const hasPlural = vocabBuffer.some((v) => Boolean(v.plural))
    const headerCells = ['Term']
    if (hasArticle) headerCells.push('Article')
    if (hasPlural) headerCells.push('Plural')
    headerCells.push('Meaning')

    const makeRow = (cells: string[], isHeader: boolean): PageJsonContent => ({
      type: 'tableRow',
      content: cells.map((cell) => ({
        type: isHeader ? 'tableHeader' : 'tableCell',
        content: [pNode(cell)],
      })),
    })

    const rows: PageJsonContent[] = [makeRow(headerCells, true)]
    for (const v of vocabBuffer) {
      const cells = [v.term]
      if (hasArticle) cells.push(v.article ?? '')
      if (hasPlural) cells.push(v.plural ?? '')
      cells.push(v.meaning)
      rows.push(makeRow(cells, false))
    }

    out.push({
      type: 'table',
      attrs: { cards: 'vocab', style: 'bands', stickyHeader: true },
      content: rows,
    })
    vocabBuffer = []
  }

  for (const d of details) {
    if (d.kind === 'bullet') {
      flushVocab()
      if (d.text.trim()) bulletBuffer.push(d.text.trim())
      continue
    }
    if (d.kind === 'vocab') {
      flushBullets()
      vocabBuffer.push(d)
      continue
    }
    flushBullets()
    flushVocab()

    switch (d.kind) {
      case 'text':
        if (d.text.trim()) out.push(pNode(d.text.trim()))
        break
      case 'example': {
        const children: PageJsonContent[] = [
          {
            type: 'paragraph',
            content: [{ type: 'text', marks: [{ type: 'italic' }], text: d.text }],
          },
        ]
        if (d.translation?.trim()) {
          children.push(pNode(d.translation.trim()))
        }
        out.push({ type: 'blockquote', content: children })
        break
      }
      case 'formula': {
        out.push({
          type: 'mathBlock',
          attrs: { latex: d.latex, box: 'none', label: false },
        })
        const { entries, fallbackText } = resolveFormulaLegend(d)
        if (entries.length > 0) {
          out.push({
            type: 'bulletList',
            content: entries.map((e) => ({
              type: 'listItem',
              content: [pNode(`${e.symbol}: ${e.meaning}`)],
            })),
          })
        } else if (fallbackText?.trim()) {
          out.push(pNode(fallbackText.trim()))
        }
        break
      }
      case 'question':
        out.push(pNode(`${d.front} >> ${d.back}`))
        break
      case 'cloze': {
        const raw = d.text.trim()
        if (!raw) break
        out.push(pNode(CLOZE_RE.test(raw) ? raw : `{{${raw}}}`))
        break
      }
    }
  }

  flushBullets()
  flushVocab()
  return out
}

export interface MapSubtreeConversion {
  title: string
  contentJson: PageJsonContent
  links: Array<{ pageUid: string; nodeId: string }>
}

/**
 * Converts a map node (section, chapter, or block) and its descendant tree into a static Page JSON doc.
 */
export function convertMapSubtreeToPageDoc(input: {
  rootNode: NodeRow
  allNodes: Record<string, NodeRow>
  staticCopyNotice: string
}): MapSubtreeConversion {
  const kids = new Map<string, NodeRow[]>()
  for (const n of Object.values(input.allNodes)) {
    if (!n.parent_id) continue
    const list = kids.get(n.parent_id) ?? []
    list.push(n)
    kids.set(n.parent_id, list)
  }
  for (const list of kids.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
  }

  const content: PageJsonContent[] = []
  const links: Array<{ pageUid: string; nodeId: string }> = [
    { pageUid: 'root', nodeId: input.rootNode.id },
  ]

  // Brief non-sync note so the student knows edits stay independent on the sheet.
  content.push({
    type: 'callout',
    attrs: { variant: 'note', color: 'palette', shape: 'dashed', title: '' },
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: `${input.staticCopyNotice} ` },
          refNode(input.rootNode.id, input.rootNode.title.trim() || 'Map'),
        ],
      },
    ],
  })

  if (input.rootNode.summary.trim()) {
    content.push(pNode(input.rootNode.summary.trim()))
  }
  if (input.rootNode.details.length) {
    content.push(...detailBlocksToPageNodes(input.rootNode.details))
  }

  const visited = new Set<string>([input.rootNode.id])
  const walk = (node: NodeRow, depth: number) => {
    if (visited.has(node.id)) return
    visited.add(node.id)
    const level = Math.min(4, Math.max(2, depth + 1)) as 2 | 3 | 4
    const uid = crypto.randomUUID()
    content.push(headingWithNodeRef(level, uid, node))
    links.push({ pageUid: uid, nodeId: node.id })

    if (node.summary.trim()) {
      content.push(pNode(node.summary.trim()))
    }
    if (node.details.length) {
      content.push(...detailBlocksToPageNodes(node.details))
    }
    for (const child of kids.get(node.id) ?? []) {
      walk(child, depth + 1)
    }
  }

  for (const child of kids.get(input.rootNode.id) ?? []) {
    walk(child, 1)
  }

  return {
    title: input.rootNode.title.trim(),
    contentJson: { type: 'doc', content },
    links,
  }
}

/** Ensures the translated `"From map"` folder exists (if missing, creates it) and opens/creates a linked page. */
export async function openOrCreatePageFromNode(input: {
  mapId: string
  userId: string
  node: NodeRow
  allNodes: Record<string, NodeRow>
  lang: 'en' | 'ar' | 'de'
  fromMapFolderTitle: string
  staticCopyNotice: string
}): Promise<{ page: PageRow; reused: boolean }> {
  const store = usePagesStore.getState()
  if (store.mapId !== input.mapId || store.status !== 'ready') {
    await store.load(input.mapId, input.userId, true)
  }

  const currentPages = usePagesStore.getState().pages
  const existingLinks = await fetchMapNodeLinks(input.mapId)
  const rootLink =
    existingLinks.find((l) => l.node_id === input.node.id && l.page_uid === 'root' && currentPages[l.page_id]) ??
    existingLinks.find((l) => l.node_id === input.node.id && currentPages[l.page_id])

  const existingPage = rootLink ? currentPages[rootLink.page_id] : undefined
  if (existingPage) {
    return { page: existingPage, reused: true }
  }

  let folder = Object.values(usePagesStore.getState().pages).find(
    (p) =>
      p.kind === 'folder' &&
      p.parent_id === null &&
      p.title.trim().toLowerCase() === input.fromMapFolderTitle.trim().toLowerCase(),
  )
  if (!folder) {
    const createdFolder = await usePagesStore.getState().createEntry({
      kind: 'folder',
      parentId: null,
      title: input.fromMapFolderTitle,
    })
    if (!createdFolder) throw new Error('Could not create From map folder')
    folder = createdFolder
  }

  const converted = convertMapSubtreeToPageDoc({
    rootNode: input.node,
    allNodes: input.allNodes,
    staticCopyNotice: input.staticCopyNotice,
  })

  const defaultLook = resolveMapDefaultLook(usePagesStore.getState().pages)
  const created = await usePagesStore.getState().createEntry({
    kind: 'page',
    parentId: folder.id,
    title: converted.title,
    contentJson: converted.contentJson,
    settings: { ...(defaultLook ?? {}), lang: input.lang },
  })
  if (!created) throw new Error('Could not create page from node')

  await upsertPageNodeLinks(
    converted.links.map((l) => ({
      map_id: input.mapId,
      page_id: created.id,
      page_uid: l.pageUid,
      node_id: l.nodeId,
    })),
  )

  return { page: created, reused: false }
}
