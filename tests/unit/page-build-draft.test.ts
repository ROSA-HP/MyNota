import 'fake-indexeddb/auto'
import { Editor } from '@tiptap/core'
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import '@/lib/i18n'
import type { PageJsonContent } from '@/lib/database.types'
import { localDb } from '@/lib/localdb'
import { createBasePageExtensions, getPageSchema } from '@/features/pages/editor/extensions'
import { appendToBoard, appendToPage, cardChunks, swapMedia } from '@/features/pages/build/createPage'
import { deleteDraft, listDrafts, makeDraft, openDraft, saveDraft, type BuildTarget, type DraftFigure } from '@/features/pages/build/draft'
import { blocksByUid, editedBlocks, removedSegments, resetBlock, restoreSegment, sectionAt, setBlockKind } from '@/features/pages/build/draftBlocks'
import { coversForPrinted, labelsForProposed, moveExtras } from '@/features/pages/build/figureTools'
import { segmentsFromText } from '@/features/pages/build/segments'
import { DEFAULT_BUILD_SETTINGS } from '@/features/pages/build/types'
import { verifyPlan } from '@/features/pages/build/verify'
import { drawnHeights, listBoardItems } from '@/features/pages/board/boardModel'
import { pageDocToJson } from '@/features/pages/live/pageDoc'

const upload = vi.hoisted(() => vi.fn())
vi.mock('@/features/pages/media/mediaClient', async (real) => ({ ...(await real<object>()), uploadImageFile: upload }))

const TEXT = '# Cells\nA cell is the unit of life.\n# Energy\nMitochondria release energy.\nPlants also use light.'
async function draft() {
  const segments = segmentsFromText(TEXT)
  // An empty plan: every line is put back by the check, in order, and nothing is lost.
  const plan = verifyPlan({ title: null, subtitle: null, language: 'en', blocks: [], figures: [], omitted: [], uncertain: [], takeaways: [], answers: [] } as never, segments, [])
  return makeDraft(
    { source: { segments, pages: [], figures: [] }, plan } as never,
    { userId: 'u', mapId: 'm', title: 'Biology', target: { kind: 'new', parentId: null }, look: {}, language: 'en', settings: DEFAULT_BUILD_SETTINGS, strings: { answer: 'Answer', takeaways: 'Key', untitled: 'Untitled' } },
  )
}
const editorOf = (json: PageJsonContent) => new Editor({ extensions: createBasePageExtensions({ withNodeViews: false }), content: json })
const uidOf = (json: PageJsonContent, text: string): string => {
  let found = ''
  const walk = (n: PageJsonContent) => {
    if (typeof n.attrs?.uid === 'string' && JSON.stringify(n.content ?? []).includes(text)) found = n.attrs.uid
    n.content?.forEach(walk)
  }
  walk(json)
  return found
}

beforeEach(async () => {
  upload.mockReset()
  await localDb.pageBuilds.clear()
})

describe('a draft on this device', () => {
  it('keeps edits, title and source over a reload', async () => {
    const { draft: d, doc } = await draft()
    const text = doc.getXmlFragment('content').toArray()
    expect(text.length).toBeGreaterThan(3)
    doc.transact(() => appendToPage(doc, { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'My own line' }] }] }, null))
    await saveDraft({ ...d, title: 'Renamed' }, doc)
    const back = await openDraft(d.id)
    expect(JSON.stringify(pageDocToJson(back?.doc ?? new Y.Doc()))).toContain('My own line')
    expect(back?.draft).toMatchObject({ title: 'Renamed', sources: d.sources })
    expect((await listDrafts('u', 'm')).map((x) => x.title)).toEqual(['Renamed'])
    expect(await listDrafts('someone else', 'm')).toEqual([])
  })

  it('discarding leaves nothing behind and never uploads', async () => {
    const { draft: d, doc } = await draft()
    await saveDraft(d, doc)
    await deleteDraft(d.id)
    expect(await openDraft(d.id)).toBeNull()
    // The preview saves once more while it closes.
    await saveDraft(d, doc)
    expect(await openDraft(d.id)).toBeNull()
    expect(upload).not.toHaveBeenCalled()
  })
})

describe('the title of the source', () => {
  const build = (title: string, target: BuildTarget, planTitle: { s: number } | null = { s: 1 }) => {
    const segments = segmentsFromText('# Cells\nA cell is alive.')
    const plan = verifyPlan({ title: planTitle, suggestedTitle: null, blocks: [], figures: [], omitted: [], uncertain: [], takeaways: [] }, segments, [])
    return makeDraft(
      { source: { segments, pages: [], figures: [] }, plan } as never,
      { userId: 'u', mapId: 'm', title, target, look: {}, language: null, settings: DEFAULT_BUILD_SETTINGS, strings: { answer: 'Answer', takeaways: 'Key', untitled: 'Untitled' } },
    )
  }
  it('names a new page, and is not reported as deleted', async () => {
    const { draft: d } = await build('', { kind: 'new', parentId: null })
    expect(d.title).toBe('Cells')
    expect(removedSegments(d.aiDoc, d.source.segments, d.sources, new Set(), d.title)).toEqual([])
  })
  it('stays as a heading when the page has another title or already exists', async () => {
    for (const made of [await build('Mine', { kind: 'new', parentId: null }), await build('', { kind: 'append', pageId: 'p' })]) {
      expect(made.draft.aiDoc.content?.[0]).toMatchObject({ type: 'heading', content: [{ text: 'Cells' }] })
      expect(removedSegments(made.draft.aiDoc, made.draft.source.segments, made.draft.sources, new Set())).toEqual([])
    }
  })
})

describe('editing a built page', () => {
  it('knows which blocks a person changed, and resets one', async () => {
    const { draft: d } = await draft()
    const ed = editorOf(d.aiDoc)
    const uid = uidOf(d.aiDoc, 'unit of life')
    expect(editedBlocks(ed.getJSON() as PageJsonContent, d.aiDoc, d.sources).size).toBe(0)
    const at = blocksByUid(ed.state.doc).get(uid)
    ed.commands.insertContentAt((at?.pos ?? 0) + 3, 'X')
    const changed = editedBlocks(ed.getJSON() as PageJsonContent, d.aiDoc, d.sources)
    expect(changed).toEqual(new Set([uid]))
    expect(resetBlock(ed, uid, d.aiDoc)).toBe(true)
    expect(editedBlocks(ed.getJSON() as PageJsonContent, d.aiDoc, d.sources).size).toBe(0)
    ed.destroy()
  })

  it('reports deleted source text and puts it back where it stood', async () => {
    const { draft: d } = await draft()
    const without = { ...d.aiDoc, content: (d.aiDoc.content ?? []).filter((n) => !JSON.stringify(n).includes('Mitochondria')) }
    const ed = editorOf(without)
    const gone = removedSegments(ed.getJSON() as PageJsonContent, d.source.segments, d.sources, new Set())
    expect(gone.map((s) => s.text)).toEqual(['Mitochondria release energy.'])
    const uid = gone[0] ? restoreSegment(ed, gone[0], d.sources) : null
    expect(uid).toBeTruthy()
    const lines = (ed.getJSON().content ?? []).map((n) => JSON.stringify(n))
    expect(lines.findIndex((l) => l.includes('Mitochondria'))).toBe(lines.findIndex((l) => l.includes('Energy')) + 1)
    expect(removedSegments(ed.getJSON() as PageJsonContent, d.source.segments, d.sources, new Set())).toEqual([])
    ed.destroy()
  })

  it('finds a section and turns a block into another kind without losing words', async () => {
    const { draft: d } = await draft()
    const ed = editorOf(d.aiDoc)
    const uid = uidOf(d.aiDoc, 'Mitochondria')
    const section = sectionAt(ed.state.doc, uid)
    expect(section?.uids).toContain(uid)
    expect(section?.uids).not.toContain(uidOf(d.aiDoc, 'unit of life'))
    ed.commands.setTextSelection((blocksByUid(ed.state.doc).get(uid)?.pos ?? 0) + 2)
    for (const kind of ['bullet', 'quote', 'toggle', 'callout', 'h2', 'todo', 'number', 'paragraph'] as const) {
      setBlockKind(ed, kind)
      expect(ed.state.doc.textContent).toContain('Mitochondria release energy.')
    }
    ed.destroy()
  })
})

describe('adding to a page or board that is open', () => {
  const live = (json: PageJsonContent) => {
    const doc = new Y.Doc()
    prosemirrorJSONToYXmlFragment(getPageSchema(), json, doc.getXmlFragment('content'))
    return doc
  }
  const para = (t: string): PageJsonContent => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })

  it('appends after the text that is there', () => {
    const doc = live({ type: 'doc', content: [para('Old')] })
    appendToPage(doc, { type: 'doc', content: [para('New')] }, null)
    expect(JSON.stringify(yXmlFragmentToProsemirrorJSON(doc.getXmlFragment('content')))).toMatch(/Old.*New/)
  })

  it('makes a new text card with the figures beside it', () => {
    const doc = live({ type: 'doc', content: [para('Old')] })
    const image = { type: 'image', attrs: { uid: 'i1', mediaId: 'srv', nw: 800, nh: 400, caption: 'Fig. 1' } }
    expect(appendToBoard(doc, { type: 'doc', content: [para('New'), image] }, { i1: { labels: [], covers: [{ id: 'c', shape: 'rect', x: 0, y: 0, w: 0.5, h: 0.5, fill: 'solid', opacity: 1 }] } })).toBe(true)
    const items = listBoardItems(doc)
    expect(items.map((i) => i.type).sort()).toEqual(['image', 'text', 'text'])
    const [card, picture] = [items.findLast((i) => i.type === 'text'), items.find((i) => i.type === 'image')]
    expect((picture?.x ?? 0) >= (card?.x ?? 0) + (card?.w ?? 0)).toBe(true)
    expect(picture).toMatchObject({ id: 'i1', mediaId: 'srv', caption: 'Fig. 1' })
  })

  it('goes below what is on the board as it is drawn, not as it was last stored', () => {
    const doc = new Y.Doc()
    appendToBoard(doc, { type: 'doc', content: [para('First')] }, null)
    const first = listBoardItems(doc).at(-1)
    if (!first) throw new Error('no card')
    const old = new Set(listBoardItems(doc).map((i) => i.id))
    drawnHeights.set(doc, new Map([[first.id, 900]]))
    appendToBoard(doc, { type: 'doc', content: [para('Second')] }, null)
    const second = listBoardItems(doc).find((i) => !old.has(i.id))
    expect(second?.y).toBeGreaterThanOrEqual(first.y + 900)
  })

  it('cuts long text between blocks and swaps local picture ids for the stored ones', () => {
    expect(cardChunks([para('a'.repeat(60)), para('b'.repeat(60)), para('c'.repeat(10))], 100).map((c) => c.length)).toEqual([1, 2])
    const swapped = swapMedia({ type: 'doc', content: [{ type: 'image', attrs: { mediaId: 'local' } }] }, new Map([['local', 'srv']]))
    expect(swapped.content?.[0]?.attrs?.mediaId).toBe('srv')
  })
})

describe('figures', () => {
  const figure: DraftFigure = {
    id: 'f1', uid: 'i1', page: 1, kind: 'diagram', isChart: false,
    box: { x0: 0.2, y0: 0.2, x1: 0.6, y1: 0.6 },
    printed: [{ text: 'Nucleus', box: { x0: 0.3, y0: 0.3, x1: 0.4, y1: 0.32 } }, { text: 'Outside', box: { x0: 0.8, y0: 0.8, x1: 0.9, y1: 0.82 } }],
    proposed: [{ text: 'Membrane', x: 0.4, y: 0.4 }],
  }
  it('covers printed labels inside the picture, and answers with the label', () => {
    const covers = coversForPrinted(figure)
    expect(covers).toHaveLength(1)
    expect(covers[0]?.note).toBe('Nucleus')
    expect(covers[0]?.x).toBeCloseTo(0.249, 2)
  })
  it('puts proposed labels at their place in the crop', () => {
    const [label] = labelsForProposed(figure)
    expect(label?.text).toBe('Membrane')
    expect(label?.x).toBeCloseTo(0.5)
    expect(label?.y).toBeCloseTo(0.5)
  })
  it('keeps covers and labels on the same part when the figure is cut out again', () => {
    const wider = { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.9 }
    const covers = coversForPrinted(figure)
    const there = coversForPrinted({ ...figure, printed: figure.printed.slice(0, 1), box: wider })
    const moved = moveExtras({ covers, labels: labelsForProposed(figure) }, figure.box, wider)
    // The air around the label is a fraction of the picture, so only the middle is compared.
    const mid = (c?: { x: number; w: number }) => (c ? c.x + c.w / 2 : 0)
    expect(mid(moved.covers[0])).toBeCloseTo(mid(there[0]), 3)
    expect(moved.labels[0]?.x).toBeCloseTo(0.379, 2)
    expect(moveExtras(moved, wider, { x0: 0.8, y0: 0.8, x1: 0.9, y1: 0.9 }).covers).toEqual([])
  })
})
