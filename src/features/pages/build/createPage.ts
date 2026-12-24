import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import type { PageJsonContent, PageSettings } from '@/lib/database.types'
import { addCardFromJson } from '../board/boardActions'
import { drawnHeights, addBoardItem, listBoardItems, MAX_CARD_CHARS, nextZ } from '../board/boardModel'
import { buildBoardJson } from '../board/boardSnapshot'
import { boundsOf } from '../board/boardGeometry'
import { getPageSchema } from '../editor/extensions'
import { isPageFragmentEmpty, PAGE_CONTENT_FRAGMENT, PAGE_LOCAL, pageDocToJson } from '../live/pageDoc'
import { extrasToJson, seedExtras } from '../media/imgxDoc'
import { localMedia, uploadImageFile } from '../media/mediaClient'
import { deletePageRows } from '../pagesRepo'
import { usePagesStore } from '../pagesStore'
import { mediaIdsIn, type BuildDraft } from './draft'
import { textOf } from './draftBlocks'

export class CreatePageError extends Error {
  constructor(readonly reason: 'create' | 'closed' | 'limit') {
    super(reason)
  }
}

export function swapMedia(node: PageJsonContent, ids: ReadonlyMap<string, string>): PageJsonContent {
  const own = node.type === 'image' && typeof node.attrs?.mediaId === 'string' ? ids.get(node.attrs.mediaId) : undefined
  return {
    ...node,
    ...(own ? { attrs: { ...node.attrs, mediaId: own, status: 'ready' } } : {}),
    ...(node.content ? { content: node.content.map((c) => swapMedia(c, ids)) } : {}),
  }
}

/** Blocks at the end of a page that is open, as one step of its undo history. */
export function appendToPage(target: Y.Doc, json: PageJsonContent, imgx: unknown): void {
  const tmp = new Y.Doc()
  const from = tmp.getXmlFragment(PAGE_CONTENT_FRAGMENT)
  prosemirrorJSONToYXmlFragment(getPageSchema(), json, from)
  target.transact(() => {
    const to = target.getXmlFragment(PAGE_CONTENT_FRAGMENT)
    if (isPageFragmentEmpty(target) && to.length) to.delete(0, to.length)
    to.push(from.toArray().map((n) => (n as Y.XmlElement).clone()))
    seedExtras(target, imgx)
  }, PAGE_LOCAL)
  tmp.destroy()
}

/** Text of at most one card's length each, cut between blocks. */
export function cardChunks(blocks: readonly PageJsonContent[], max = MAX_CARD_CHARS): PageJsonContent[][] {
  const out: PageJsonContent[][] = []
  let size = 0
  for (const b of blocks) {
    const n = textOf(b).length
    const last = out.at(-1)
    if (last && size + n <= max * 0.95) {
      last.push(b)
      size += n
    } else {
      out.push([b])
      size = n
    }
  }
  return out
}

/** On a board: the text as a new card (or several), the figures as pictures beside it. */
export function appendToBoard(target: Y.Doc, json: PageJsonContent, imgx: unknown): boolean {
  const blocks = json.content ?? []
  const pictures = blocks.filter((b) => b.type === 'image')
  const chunks = cardChunks(blocks.filter((b) => b.type !== 'image'))
  const drawn = drawnHeights.get(target)
  const before = boundsOf(listBoardItems(target).map((i) => ({ ...i, h: Math.max(i.h, drawn?.get(i.id) ?? 0) })))
  const top = before ? before.y + before.h + 40 : 0
  const left = before?.x ?? 0
  const width = 560
  let ok = true
  target.transact(() => {
    chunks.forEach((content, i) => {
      if (!addCardFromJson(target, { type: 'doc', content }, { at: { x: left + i * (width + 40), y: top }, w: width })) ok = false
    })
    const x = left + chunks.length * (width + 40)
    let y = top
    for (const p of pictures) {
      const a = p.attrs ?? {}
      const nw = Number(a.nw) || 800
      const nh = Number(a.nh) || 600
      const w = 360
      const h = Math.max(40, Math.round((w * nh) / nw))
      const added = addBoardItem(target, {
        id: String(a.uid ?? crypto.randomUUID()),
        type: 'image',
        x,
        y,
        w,
        h,
        z: nextZ(listBoardItems(target)),
        rot: 0,
        locked: false,
        mediaId: String(a.mediaId),
        nw,
        nh,
        ...(typeof a.caption === 'string' && a.caption ? { caption: a.caption } : {}),
        ...(typeof a.alt === 'string' && a.alt ? { alt: a.alt } : {}),
      })
      if (!added) ok = false
      y += h + 60
    }
    seedExtras(target, imgx)
  }, PAGE_LOCAL)
  return ok
}

export interface FinishInput {
  draft: BuildDraft
  doc: Y.Doc
  /** The open page's document, for "Add from source". */
  live: Y.Doc | null
  onUpload?: (done: number, total: number) => void
}

/**
 * Pictures are uploaded only here. If one fails, nothing stays behind and the draft is kept, so
 * the same button can be pressed again.
 */
export async function finishDraft({ draft, doc, live, onUpload }: FinishInput): Promise<string> {
  const store = usePagesStore.getState()
  const json = pageDocToJson(doc)
  const imgx = extrasToJson(doc)
  const known = new Map(draft.media.map((m) => [m.id, m.blob]))
  const local: Array<{ id: string; blob: Blob }> = []
  for (const id of mediaIdsIn(json)) {
    const blob = known.get(id) ?? (await localMedia(id))
    if (blob) local.push({ id, blob })
  }
  const upload = async (pageId: string) => {
    const ids = new Map<string, string>()
    onUpload?.(0, local.length)
    for (const [i, m] of local.entries()) {
      ids.set(m.id, (await uploadImageFile(draft.mapId, pageId, m.blob)).id)
      onUpload?.(i + 1, local.length)
    }
    return swapMedia(json, ids)
  }

  if (draft.target.kind === 'append') {
    const { pageId } = draft.target
    const row = store.pages[pageId]
    if (!live || !row) throw new CreatePageError('closed')
    const content = await upload(pageId)
    const board = row.settings.canvas === 'board' || row.kind === 'sketch'
    if (board) {
      if (!appendToBoard(live, content, imgx)) throw new CreatePageError('limit')
    } else appendToPage(live, content, imgx)
    store.scheduleSnapshot({ id: pageId, title: row.title, contentJson: pageDocToJson(live), boardJson: buildBoardJson(live) })
    return pageId
  }

  const id = draft.pageId
  const settings: Partial<PageSettings> = { ...draft.look, canvas: 'continuous', ...(draft.language ? { lang: draft.language } : {}) }
  const entry = { id, kind: 'page' as const, parentId: draft.target.parentId, title: draft.title, settings }
  const boardJson = (content: PageJsonContent) => ({ contentJson: content, ...(imgx ? { boardJson: { v: 1 as const, items: [], imgx } } : {}) })
  if (!local.length) {
    if (!(await store.createEntry({ ...entry, ...boardJson(json) }))) throw new CreatePageError('create')
    return id
  }
  // Storage asks which page a picture belongs to, so the page has to be there first.
  if (!(await store.createEntry(entry))) throw new CreatePageError('create')
  try {
    const content = await upload(id)
    usePagesStore.getState().scheduleSnapshot({ id, title: draft.title, ...boardJson(content) })
    await usePagesStore.getState().flushSnapshot()
    if (usePagesStore.getState().saveState === 'error') throw new CreatePageError('create')
  } catch (e) {
    await deletePageRows([id]).catch(() => undefined)
    usePagesStore.setState((s) => ({ pages: Object.fromEntries(Object.entries(s.pages).filter(([key]) => key !== id)) }))
    throw e
  }
  return id
}
