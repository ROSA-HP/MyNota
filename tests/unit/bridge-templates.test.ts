import { describe, expect, it } from 'vitest'
import {
  collectSubtreeEntries,
  EMBED_SUBTREE_GRAPH_LIMIT,
  resolveEmbedDisplayMode,
} from '@/features/pages/bridge/mapEmbedHelpers'
import {
  convertMapSubtreeToPageDoc,
  detailBlocksToPageNodes,
} from '@/features/pages/bridge/mapToPage'
import {
  buildQuickApplyMutation,
  extractQuickMapPlan,
  MAX_BRIDGE_BLOCKS,
} from '@/features/pages/bridge/pageToMap'
import { BUILT_IN_TEMPLATES } from '@/features/pages/templates/builtInTemplates'
import { sanitizeTemplateDoc } from '@/features/pages/templates/templatesRepo'
import type { DetailBlock, NodeRow, PageJsonContent } from '@/lib/database.types'

const MAP_ID = '11111111-1111-4111-8111-111111111111'
const PAGE_ID = '22222222-2222-4222-8222-222222222222'

function makeNode(overrides: Partial<NodeRow> & { id: string }): NodeRow {
  return {
    map_id: MAP_ID,
    parent_id: null,
    sort_order: 0,
    level: 'block',
    title: 'Node',
    summary: '',
    type: 'concept',
    icon: null,
    color: 'yellow',
    importance: 'core',
    details: [],
    lang: 'en',
    dir: 'ltr',
    branch_view: 'tree',
    position: { x: 0, y: 0 },
    size: { w: 200, h: 100 },
    collapsed: false,
    source: { paragraphs: [] },
    ai_added: false,
    ai_added_reason: null,
    origin: 'user',
    created_by: null,
    created_at: '2026-11-01T10:00:00.000Z',
    updated_at: '2026-11-01T10:00:00.000Z',
    ...overrides,
  }
}

describe('Map <-> Page bridge helpers', () => {
  it('converts all 7 DetailBlock kinds into structured Tiptap JSON nodes', () => {
    const details: DetailBlock[] = [
      { kind: 'text', text: 'Intro overview' },
      { kind: 'bullet', text: 'Point A' },
      { kind: 'bullet', text: 'Point B' },
      { kind: 'example', text: 'Das Auto', translation: 'The car' },
      { kind: 'vocab', term: 'der Apfel', article: 'der', plural: 'die Äpfel', meaning: 'apple' },
      { kind: 'formula', latex: 'F = ma', legend: [{ symbol: 'F', meaning: 'Force' }] },
      { kind: 'question', front: 'Capital of France?', back: 'Paris' },
      { kind: 'cloze', text: 'Water freezes at 0 °C' },
    ]

    const nodes = detailBlocksToPageNodes(details)
    const types = nodes.map((n) => n.type)
    expect(types).toEqual([
      'paragraph',
      'bulletList',
      'blockquote',
      'table',
      'mathBlock',
      'bulletList',
      'paragraph',
      'paragraph',
    ])

    const vocabTable = nodes.find((n) => n.type === 'table')
    expect(vocabTable?.attrs?.cards).toBe('vocab')
    const serialized = JSON.stringify(nodes)
    expect(serialized).toContain('Capital of France? >> Paris')
    expect(serialized).toContain('{{Water freezes at 0 °C}}')
  })

  it('converts a map subtree to a Page doc with static copy callout and uid links', () => {
    const sec = makeNode({ id: 'sec-1', level: 'section', title: 'Cell Biology', summary: 'Unit 1' })
    const b1 = makeNode({
      id: 'blk-1',
      parent_id: 'sec-1',
      title: 'Mitochondria',
      summary: 'Powerhouse of the cell',
    })
    const b2 = makeNode({
      id: 'blk-2',
      parent_id: 'blk-1',
      title: 'ATP Synthase',
      summary: 'Generates ATP',
    })

    const res = convertMapSubtreeToPageDoc({
      rootNode: sec,
      allNodes: { [sec.id]: sec, [b1.id]: b1, [b2.id]: b2 },
      staticCopyNotice: 'Copied from map section',
    })

    expect(res.title).toBe('Cell Biology')
    expect(res.links.length).toBe(3)
    expect(res.links[0]).toEqual({ pageUid: 'root', nodeId: 'sec-1' })
    expect(res.contentJson.content?.[0]?.type).toBe('callout')
    const headings = (res.contentJson.content ?? []).filter((n) => n.type === 'heading')
    expect(headings.map((h) => h.attrs?.level)).toEqual([2, 3])
  })

  it('extracts a QuickBridgePlan across headings, lists, callouts, tables, math, flow, and truncates past 150 blocks', () => {
    const existingSec = makeNode({
      id: 'existing-sec',
      parent_id: 'book-root',
      level: 'section',
      title: 'Kinematics',
    })
    const existingBlk = makeNode({ id: 'existing-blk', parent_id: 'existing-sec', title: 'Velocity' })

    const bigListItems = Array.from({ length: MAX_BRIDGE_BLOCKS + 5 }, (_, i) => ({
      type: 'listItem',
      attrs: { uid: `li-${i}` },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: `Term ${i}: Definition ${i}` }] }],
    }))

    const doc: PageJsonContent = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2, uid: 'h-kin' },
          content: [{ type: 'text', text: 'Kinematics' }],
        },
        {
          type: 'paragraph',
          attrs: { uid: 'p-vel' },
          content: [{ type: 'text', text: 'Velocity: rate of change of displacement' }],
        },
        {
          type: 'mathBlock',
          attrs: { uid: 'm-1', latex: 'v = \\frac{dx}{dt}' },
        },
        {
          type: 'bulletList',
          content: bigListItems,
        },
      ],
    }

    const plan = extractQuickMapPlan({
      content: doc,
      pageTitle: 'Physics',
      targetRootId: 'book-root',
      fallbackSectionTitle: 'Notes',
      existingNodes: {
        'book-root': makeNode({ id: 'book-root', level: 'book', title: 'Physics' }),
        [existingSec.id]: existingSec,
        [existingBlk.id]: existingBlk,
      },
      existingLinks: [
        { map_id: MAP_ID, page_id: PAGE_ID, page_uid: 'h-kin', node_id: 'existing-sec', created_at: '' },
        { map_id: MAP_ID, page_id: PAGE_ID, page_uid: 'p-vel', node_id: 'existing-blk', created_at: '' },
      ],
    })

    expect(plan.sections).toHaveLength(1)
    expect(plan.sections[0]?.existingSectionId).toBe('existing-sec')
    expect(plan.blocks).toHaveLength(MAX_BRIDGE_BLOCKS)
    expect(plan.truncated).toBe(true)
    expect(plan.droppedCount).toBe(7)
    expect(plan.blocks[0]?.existingNodeId).toBe('existing-blk')
    expect(plan.blocks[0]?.type).toBe('definition')

    const mut = buildQuickApplyMutation({
      plan,
      mapId: MAP_ID,
      pageId: PAGE_ID,
      targetRootId: 'book-root',
      existingNodes: {
        'book-root': makeNode({ id: 'book-root', level: 'book', title: 'Physics' }),
        [existingSec.id]: existingSec,
        [existingBlk.id]: existingBlk,
      },
      lang: 'en',
    })
    expect(mut.patches.some((p) => p.id === 'existing-blk')).toBe(true)
    expect(mut.add.length).toBe(MAX_BRIDGE_BLOCKS - 1)
    expect(mut.links.length).toBeGreaterThanOrEqual(MAX_BRIDGE_BLOCKS)
  })

  it('collects embed subtree entries cleanly and switches at > 60 nodes threshold', () => {
    const nodes: Record<string, NodeRow> = {
      root: makeNode({ id: 'root', level: 'section', title: 'Root' }),
    }
    for (let i = 0; i < EMBED_SUBTREE_GRAPH_LIMIT; i += 1) {
      nodes[`c-${i}`] = makeNode({ id: `c-${i}`, parent_id: 'root', sort_order: i, title: `Child ${i}` })
    }
    const entries = collectSubtreeEntries(nodes, 'root')
    expect(entries).toHaveLength(EMBED_SUBTREE_GRAPH_LIMIT + 1)
    expect(resolveEmbedDisplayMode(EMBED_SUBTREE_GRAPH_LIMIT)).toBe('graph')
    expect(resolveEmbedDisplayMode(entries.length)).toBe('outline')
  })
})

describe('Built-in and custom Page templates', () => {
  it('provides 13 distinct built-in templates across en, ar, and de', () => {
    expect(BUILT_IN_TEMPLATES).toHaveLength(13)
    const ids = new Set(BUILT_IN_TEMPLATES.map((t) => t.id))
    expect(ids.size).toBe(13)

    for (const tpl of BUILT_IN_TEMPLATES) {
      for (const lang of ['en', 'ar', 'de'] as const) {
        expect(tpl.names[lang].trim().length).toBeGreaterThan(0)
        expect(tpl.descriptions[lang].trim().length).toBeGreaterThan(0)
        const built = tpl.build(lang)
        expect(built.settings.lang).toBe(lang)
        expect(built.contentJson.type).toBe('doc')
        expect(Array.isArray(built.contentJson.content)).toBe(true)
        expect(built.contentJson.content!.length).toBeGreaterThan(0)
      }
    }
  })

  it('sanitizes templates by stripping ref chips and private uid/cardId/progress attrs', () => {
    const dirty: PageJsonContent = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2, uid: 'private-h1', cardId: 'c1', progress: 0.9 },
          content: [
            { type: 'text', text: 'See ' },
            { type: 'ref', attrs: { kind: 'page', id: 'secret-page-id', uid: '', label: 'Chapter 1' } },
          ],
        },
      ],
    }

    const cleaned = sanitizeTemplateDoc(dirty)
    const h = cleaned.content?.[0]
    expect(h?.attrs?.level).toBe(2)
    expect(h?.attrs?.uid).toBeUndefined()
    expect(h?.attrs?.cardId).toBeUndefined()
    expect(h?.attrs?.progress).toBeUndefined()
    expect(h?.content).toEqual([
      { type: 'text', text: 'See ' },
      { type: 'text', text: 'Chapter 1' },
    ])
  })
})
