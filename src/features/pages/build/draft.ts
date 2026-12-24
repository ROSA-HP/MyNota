import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import type { PageJsonContent, PageSettings } from '@/lib/database.types'
import { localDb } from '@/lib/localdb'
import { getPageSchema } from '../editor/extensions'
import { PAGE_CONTENT_FRAGMENT, PAGE_SEED, pageDocToJson } from '../live/pageDoc'
import { prepareExtras } from '../media/imgxDoc'
import { keepImageLocally, localMedia, putLocalMedia } from '../media/mediaClient'
import { assemblePage, type AssembleStrings, type FigureCrop } from './assemble'
import type { BuildResult } from './pipeline'
import { blobToCanvas } from './readSource'
import type { Box, BuildSettings, BuildWarning, OmittedSegment, Source } from './types'
import type { CheckedFigure } from './verify'

export type BuildTarget = { kind: 'new'; parentId: string | null } | { kind: 'append'; pageId: string }

export interface DraftFigure {
  id: string
  /** The picture block on the page. */
  uid: string
  page: number
  kind: string
  box: Box
  /** Words printed in the picture, with where they stand on the source page. */
  printed: Array<{ text: string; box: Box }>
  /** Parts that only the text names; the model guessed where they are. */
  proposed: Array<{ text: string; x: number; y: number }>
  isChart: boolean
}

/** Everything a build needs to go on tomorrow. It never leaves this device. */
export interface BuildDraft {
  id: string
  userId: string
  mapId: string
  pageId: string
  title: string
  target: BuildTarget
  look: Partial<PageSettings>
  language: 'en' | 'ar' | 'de' | null
  settings: BuildSettings
  source: Source
  figures: DraftFigure[]
  /** Block → segments it was copied from. */
  sources: Record<string, number[]>
  warnings: BuildWarning[]
  omitted: OmittedSegment[]
  inFigures: number[]
  aiDoc: PageJsonContent
  /** The page as it is edited now. */
  state: Uint8Array
  media: Array<{ id: string; blob: Blob }>
}

/** A figure with a little air around it, so that a line at the edge is not cut off. */
export function cropArea(box: Box): Box {
  const pad = 0.006
  return { x0: Math.max(0, box.x0 - pad), y0: Math.max(0, box.y0 - pad), x1: Math.min(1, box.x1 + pad), y1: Math.min(1, box.y1 + pad) }
}

export async function cropFigure(image: Blob, box: Box): Promise<FigureCrop | null> {
  const page = await blobToCanvas(image)
  const area = cropArea(box)
  const x = Math.floor(area.x0 * page.width)
  const y = Math.floor(area.y0 * page.height)
  const w = Math.ceil(area.x1 * page.width) - x
  const h = Math.ceil(area.y1 * page.height) - y
  if (w < 12 || h < 12) return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')?.drawImage(page, x, y, w, h, 0, 0, w, h)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  if (!blob) return null
  const kept = await keepImageLocally(blob)
  return { mediaId: kept.id, nw: kept.width, nh: kept.height }
}

export async function cropFigures(source: Source, figures: readonly CheckedFigure[]): Promise<Map<string, FigureCrop>> {
  const crops = new Map<string, FigureCrop>()
  for (const f of figures) {
    const image = source.pages.find((p) => p.page === f.page)?.image
    const crop = image ? await cropFigure(image, f.box).catch(() => null) : null
    if (crop) crops.set(f.id, crop)
  }
  return crops
}

export function draftFigures(placed: ReturnType<typeof assemblePage>['figures'], source: Source): DraftFigure[] {
  const byN = new Map(source.segments.map((s) => [s.n, s.text]))
  const say = (p: { s: number; from: number; to: number }) => (byN.get(p.s) ?? '').slice(p.from, p.to).trim()
  return placed.map(({ uid, figure: f }) => ({
    id: f.id,
    uid,
    page: f.page,
    kind: f.kind,
    box: f.box,
    printed: f.printedLabels.flatMap((l) => (l.piece && say(l.piece) ? [{ text: say(l.piece), box: l.box }] : [])),
    proposed: f.labels.map((l) => ({ text: say(l.piece), x: l.x, y: l.y })).filter((l) => l.text),
    isChart: Boolean(f.chart) || /graph|chart|plot/i.test(f.kind),
  }))
}

export async function makeDraft(
  result: BuildResult,
  opts: {
    userId: string
    mapId: string
    title: string
    target: BuildTarget
    look: Partial<PageSettings>
    language: BuildDraft['language']
    settings: BuildSettings
    strings: AssembleStrings
    firstQuestion?: number
  },
): Promise<{ draft: BuildDraft; doc: Y.Doc }> {
  const crops = opts.settings.figures ? await cropFigures(result.source, result.plan.figures) : new Map<string, FigureCrop>()
  const page = assemblePage({
    plan: result.plan,
    segments: result.source.segments,
    settings: opts.settings,
    strings: opts.strings,
    crops,
    firstQuestion: opts.firstQuestion,
  })
  // The source's title is part of its text. Where it is not the page's own title, it is a heading.
  const own = opts.title.trim()
  if (result.plan.title && (opts.target.kind === 'append' || (own && own !== page.title))) {
    const uid = crypto.randomUUID()
    page.doc.content = [{ type: 'heading', attrs: { uid, level: 1 }, content: [{ type: 'text', text: page.title }] }, ...(page.doc.content ?? [])]
    page.sources[uid] = [result.plan.title.s]
  }
  const doc = new Y.Doc()
  doc.transact(() => {
    prosemirrorJSONToYXmlFragment(getPageSchema(), page.doc, doc.getXmlFragment(PAGE_CONTENT_FRAGMENT))
  }, PAGE_SEED)
  for (const { uid } of page.figures) prepareExtras(doc, uid, PAGE_SEED)
  const draft: BuildDraft = {
    id: crypto.randomUUID(),
    pageId: crypto.randomUUID(),
    userId: opts.userId,
    mapId: opts.mapId,
    title: own || page.title,
    target: opts.target,
    look: opts.look,
    language: opts.language,
    settings: opts.settings,
    source: result.source,
    figures: draftFigures(page.figures, result.source),
    sources: page.sources,
    warnings: page.warnings,
    omitted: result.plan.omitted,
    inFigures: result.plan.inFigures,
    // As the editor stores it, so that an untouched block compares equal.
    aiDoc: pageDocToJson(doc),
    state: Y.encodeStateAsUpdate(doc),
    media: [],
  }
  return { draft, doc }
}

/** Pictures on the page, by the id of their file. */
export function mediaIdsIn(json: PageJsonContent): string[] {
  const out = new Set<string>()
  const walk = (n: PageJsonContent) => {
    if (n.type === 'image' && typeof n.attrs?.mediaId === 'string') out.add(n.attrs.mediaId)
    n.content?.forEach(walk)
  }
  walk(json)
  return [...out]
}

/** Drafts that were finished or discarded: a last save on its way must not bring them back. */
const gone = new Set<string>()

/** Saves the draft with its pictures; the picture cache alone may be emptied at any time. */
export async function saveDraft(draft: BuildDraft, doc: Y.Doc): Promise<BuildDraft> {
  const media: BuildDraft['media'] = []
  for (const id of mediaIdsIn(pageDocToJson(doc))) {
    const known = draft.media.find((m) => m.id === id)
    const blob = known?.blob ?? (await localMedia(id))
    if (blob) media.push({ id, blob })
  }
  const next = { ...draft, state: Y.encodeStateAsUpdate(doc), media }
  if (gone.has(draft.id)) return next
  await localDb.pageBuilds.put({
    id: draft.id,
    userId: draft.userId,
    mapId: draft.mapId,
    title: draft.title,
    updatedAt: Date.now(),
    draft: next,
  })
  return next
}

export async function openDraft(id: string): Promise<{ draft: BuildDraft; doc: Y.Doc } | null> {
  const row = await localDb.pageBuilds.get(id)
  if (!row) return null
  const draft = row.draft as BuildDraft
  const doc = new Y.Doc()
  Y.applyUpdate(doc, draft.state, PAGE_SEED)
  for (const m of draft.media) await putLocalMedia(m.id, m.blob)
  return { draft, doc }
}

export interface DraftSummary {
  id: string
  title: string
  updatedAt: number
}
export async function listDrafts(userId: string, mapId: string): Promise<DraftSummary[]> {
  try {
    const rows = await localDb.pageBuilds.where('mapId').equals(mapId).toArray()
    return rows
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }))
  } catch {
    return []
  }
}

export async function deleteDraft(id: string): Promise<void> {
  gone.add(id)
  await localDb.pageBuilds.delete(id)
}
