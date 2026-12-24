import { toPng } from 'html-to-image'
import type * as Y from 'yjs'
import { download, fileName } from '@/features/export/download'
import type { PageBoardJson, PageJsonContent, PageRow } from '@/lib/database.types'
import i18n from '@/lib/i18n'
import { getAnnMap } from '../annotations/annDoc'
import { extrasFromJson } from '../media/imgxDoc'
import { altFromLabels } from '../media/mediaTypes'
import { appendCardsAsSections } from '../board/boardConvert'
import { boardJsonItems, buildBoardJson } from '../board/boardSnapshot'
import { readDrawingStrokes, readSketchStrokes } from '../ink/inkDoc'
import { drawingToSvg, pageStrokesToSvg, resolveCssColorForExport } from '../ink/strokeRender'
import { toMarkdown } from '../markdown'
import { createZipBlob, type ZipEntryInput } from './zip'

export type PageExportScope = 'current' | 'folder' | 'all'
export type PageExportFormat = 'md' | 'md-zip' | 'png' | 'svg' | 'json'

function sanitizeSegment(raw: string, fallback = 'untitled'): string {
  const clean = [...(raw || '')]
    .map((ch) => ((ch.codePointAt(0) ?? 0) < 32 || '\\/:*?"<>|'.includes(ch) ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64)
  return clean || fallback
}

/** Collects ordered leaf pages (`page` / `sketch`) in the requested scope. */
export function collectPagesForScope(
  pagesMap: Record<string, PageRow>,
  activePage: PageRow | null,
  scope: PageExportScope,
): PageRow[] {
  const all = Object.values(pagesMap)
  if (scope === 'current') {
    return activePage ? [activePage] : []
  }

  const childrenByParent = new Map<string | null, PageRow[]>()
  for (const row of all) {
    const key = row.parent_id && pagesMap[row.parent_id] ? row.parent_id : null
    const list = childrenByParent.get(key) ?? []
    list.push(row)
    childrenByParent.set(key, list)
  }
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
  }

  const out: PageRow[] = []
  const walk = (parentId: string | null, seen = new Set<string>()) => {
    for (const item of childrenByParent.get(parentId) ?? []) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      if (item.kind === 'folder') {
        walk(item.id, seen)
      } else {
        out.push(item)
      }
    }
  }

  if (scope === 'folder') {
    const rootFolderId = activePage?.parent_id ?? null
    if (!rootFolderId) {
      walk(null)
    } else {
      walk(rootFolderId)
    }
    return out
  }

  walk(null)
  return out
}

/**
 * What to export for a page: its text, and for a board every card below it in reading order with a
 * heading each. Another page than the open one is read from its saved row.
 */
export function pageExportDoc(
  page: PageRow,
  active?: { content?: PageJsonContent | null; yDoc?: Y.Doc | null },
): { doc: PageJsonContent | null; board: PageBoardJson | null } {
  const main = active?.content ?? page.content_json
  const board = active?.yDoc ? buildBoardJson(active.yDoc) : (page.board_json ?? null)
  const items = boardJsonItems(board)
  const doc = items.length ? appendCardsAsSections(main, items, { untitled: i18n.t('pages.board.emptyCard') }) : main
  return { doc: withLabelTexts(doc, board?.imgx), board }
}

/** What is written on a picture as text, for exports that cannot carry the picture itself. */
export function withLabelTexts(doc: PageJsonContent | null, imgx: unknown): PageJsonContent | null {
  if (!doc || !imgx) return doc
  const visit = (node: PageJsonContent): PageJsonContent => {
    if (node.type === 'image' && typeof node.attrs?.uid === 'string') {
      const labelText = altFromLabels(extrasFromJson(imgx, node.attrs.uid).labels, i18n.t('pages.img.altLabels'))
      return labelText ? { ...node, attrs: { ...node.attrs, labelText } } : node
    }
    return node.content ? { ...node, content: node.content.map(visit) } : node
  }
  return visit(doc)
}

/** Computes a folder-prefixed relative `.md` path inside a ZIP archive (unique across siblings). */
export function buildPageArchivePath(
  page: PageRow,
  pagesMap: Record<string, PageRow>,
  usedPaths: Set<string>,
  ext = 'md',
): string {
  const segments: string[] = []
  let cur = page.parent_id ? pagesMap[page.parent_id] : undefined
  const seen = new Set<string>()
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    segments.unshift(sanitizeSegment(cur.title, 'Folder'))
    cur = cur.parent_id ? pagesMap[cur.parent_id] : undefined
  }
  const baseName = sanitizeSegment(page.title, 'Untitled')
  let candidate = [...segments, `${baseName}.${ext}`].join('/')
  let suffix = 2
  while (usedPaths.has(candidate.toLowerCase())) {
    candidate = [...segments, `${baseName} (${suffix}).${ext}`].join('/')
    suffix += 1
  }
  usedPaths.add(candidate.toLowerCase())
  return candidate
}

/** Walks `contentJson` in document order to find all `drawing` blocks and builds SVG strings. */
export function extractDrawingBlocks(
  contentJson: PageJsonContent | null | undefined,
  yDoc?: Y.Doc | null,
): Array<{ id: string; alt: string; height: number; svg: string }> {
  if (!contentJson) return []
  const items: Array<{ id: string; alt: string; height: number; svg: string }> = []
  const visit = (node: PageJsonContent) => {
    if (node.type === 'drawing') {
      const id = typeof node.attrs?.id === 'string' && node.attrs.id ? node.attrs.id : `d-${items.length + 1}`
      const alt = typeof node.attrs?.alt === 'string' ? node.attrs.alt : ''
      const height = Math.max(120, Number(node.attrs?.height) || 260)
      const strokes = yDoc ? readDrawingStrokes(yDoc, id) : []
      const svg = drawingToSvg({
        strokes,
        alt: alt || 'Drawing',
      })
      items.push({ id, alt, height, svg })
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) visit(child)
    }
  }
  visit(contentJson)
  return items
}

/** Rewrites placeholder `![alt](drawing)` links from `toMarkdown` into relative asset paths in document order. */
export function rewriteDrawingMarkdownLinks(
  markdown: string,
  assetPaths: readonly string[],
): string {
  if (!assetPaths.length) return markdown
  let idx = 0
  return markdown.replace(/!\[([^\]]*)\]\(drawing\)/g, (_full, alt: string) => {
    const asset = assetPaths[idx]
    idx += 1
    if (!asset) return `![${alt}](drawing)`
    return `![${alt}](${asset})`
  })
}

export function buildPageMarkdownWithTitle(
  page: PageRow,
  contentJson: PageJsonContent | null | undefined,
  opts?: { hasAnnotations?: boolean; drawingAssetPaths?: readonly string[]; isBoard?: boolean },
): string {
  const title = page.title.trim() || 'Untitled'
  const rawBody = toMarkdown(contentJson, { hasAnnotations: opts?.hasAnnotations })
  const linked = opts?.drawingAssetPaths?.length
    ? rewriteDrawingMarkdownLinks(rawBody, opts.drawingAssetPaths)
    : rawBody
  const body = opts?.isBoard ? `${linked}\n\n*${i18n.t('pages.board.markdownNote')}*`.trim() : linked
  return body ? `# ${title}\n\n${body}` : `# ${title}`
}

export function exportSinglePageMarkdown(
  page: PageRow,
  contentJson: PageJsonContent | null | undefined,
  yDoc?: Y.Doc | null,
): void {
  const hasAnnotations = Boolean(yDoc && getAnnMap(yDoc).size > 0)
  const { doc, board } = pageExportDoc(page, { content: contentJson, yDoc })
  const md = buildPageMarkdownWithTitle(page, doc, { hasAnnotations, isBoard: Boolean(board) })
  download(fileName(page.title || 'Page', 'md'), new Blob([md], { type: 'text/markdown;charset=utf-8' }))
}

export function exportPagesZipMarkdown(args: {
  pages: readonly PageRow[]
  pagesMap: Record<string, PageRow>
  archiveTitle: string
  activePageId?: string | null
  activeContent?: PageJsonContent | null
  activeYDoc?: Y.Doc | null
}): void {
  const entries: ZipEntryInput[] = []
  const usedPaths = new Set<string>()
  const usedAssets = new Set<string>()

  for (const page of args.pages) {
    const isActive = page.id === args.activePageId
    const yDoc = isActive ? args.activeYDoc : null
    const { doc: contentJson, board } = pageExportDoc(
      page,
      isActive ? { content: args.activeContent, yDoc } : undefined,
    )

    if (page.kind === 'sketch' && !board) {
      const mdPath = buildPageArchivePath(page, args.pagesMap, usedPaths, 'md')
      const svgPath = `drawings/sketch-${page.id.slice(0, 8)}.svg`
      if (yDoc) {
        const strokes = readSketchStrokes(yDoc)
        const svg = pageStrokesToSvg({ strokes, title: page.title || 'Sketch' })
        entries.push({ path: svgPath, data: svg })
      }
      const title = page.title.trim() || 'Sketch'
      const md = `# ${title}\n\n${yDoc ? `![${title}](../${svgPath})` : '_Sketch page_'}`
      entries.push({ path: mdPath, data: md })
      continue
    }

    const mdPath = buildPageArchivePath(page, args.pagesMap, usedPaths, 'md')
    const depth = mdPath.split('/').length - 1
    const relPrefix = depth > 0 ? '../'.repeat(depth) : ''
    const drawings = extractDrawingBlocks(contentJson, yDoc)
    const assetLinks: string[] = []
    for (const d of drawings) {
      const fileSlug = `${sanitizeSegment(d.id, 'drawing').slice(0, 16)}.svg`
      let assetPath = `drawings/${fileSlug}`
      if (usedAssets.has(assetPath)) {
        assetPath = `drawings/${page.id.slice(0, 6)}-${fileSlug}`
      }
      usedAssets.add(assetPath)
      entries.push({ path: assetPath, data: d.svg })
      assetLinks.push(`${relPrefix}${assetPath}`)
    }

    const hasAnnotations = Boolean(yDoc && getAnnMap(yDoc).size > 0)
    const md = buildPageMarkdownWithTitle(page, contentJson, {
      hasAnnotations,
      drawingAssetPaths: assetLinks,
      isBoard: Boolean(board),
    })
    entries.push({ path: mdPath, data: md })
  }

  const blob = createZipBlob(entries)
  download(fileName(`${args.archiveTitle || 'Pages'} Markdown`, 'zip'), blob)
}

export async function exportPageAsPng(element: HTMLElement, title: string): Promise<void> {
  const bg = resolveCssColorForExport('--nb-paper', element) || '#ffffff'
  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: bg,
    filter: (node) => {
      if (!(node instanceof HTMLElement)) return true
      return !node.classList.contains('mynota-print-hide')
    },
  })
  download(fileName(title || 'Page', 'png'), dataUrl)
}

export function exportPageSvgBundle(
  page: PageRow,
  contentJson: PageJsonContent | null | undefined,
  yDoc?: Y.Doc | null,
): boolean {
  if (page.kind === 'sketch' && yDoc && !buildBoardJson(yDoc)) {
    const strokes = readSketchStrokes(yDoc)
    const svg = pageStrokesToSvg({ strokes, title: page.title || 'Sketch' })
    download(fileName(page.title || 'Sketch', 'svg'), new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    return true
  }
  const drawings = extractDrawingBlocks(pageExportDoc(page, { content: contentJson, yDoc }).doc, yDoc)
  if (!drawings.length) return false
  if (drawings.length === 1 && drawings[0]) {
    download(
      fileName(`${page.title || 'Page'}-drawing`, 'svg'),
      new Blob([drawings[0].svg], { type: 'image/svg+xml;charset=utf-8' }),
    )
    return true
  }
  const zip = createZipBlob(
    drawings.map((d, idx) => ({
      path: `${idx + 1}-${sanitizeSegment(d.alt || d.id, 'drawing')}.svg`,
      data: d.svg,
    })),
  )
  download(fileName(`${page.title || 'Page'}-drawings`, 'zip'), zip)
  return true
}

export function exportPagesJsonBackup(args: {
  pages: readonly PageRow[]
  mapTitle: string
  activePageId?: string | null
  activeContent?: PageJsonContent | null
  activeYDoc?: Y.Doc | null
}): void {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    mapTitle: args.mapTitle,
    pages: args.pages.map((p) => ({
      id: p.id,
      parent_id: p.parent_id,
      kind: p.kind,
      title: p.title,
      icon: p.icon,
      settings: p.settings,
      content_json:
        p.id === args.activePageId && args.activeContent ? args.activeContent : p.content_json,
      board_json:
        p.id === args.activePageId && args.activeYDoc ? buildBoardJson(args.activeYDoc) : (p.board_json ?? null),
    })),
  }
  download(
    fileName(`${args.mapTitle || 'Pages'}-backup`, 'json'),
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }),
  )
}
