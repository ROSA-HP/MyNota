import { describe, expect, it } from 'vitest'
import type { CardProgressRow, CardRow, PageJsonContent } from '@/lib/database.types'
import {
  MAX_PAGE_CARDS,
  diffPageCards,
  pageCardDrafts,
  splitCardMarker,
} from '@/features/pages/cards/pageCardDrafts'
import { cardFaces, clozeParts } from '@/features/study/cardFace'
import { buildQueue } from '@/features/study/queue'

const p = (uid: string, text: string): PageJsonContent => ({
  type: 'paragraph',
  attrs: { uid },
  content: [{ type: 'text', text }],
})

function makeCardRow(overrides: Partial<CardRow>): CardRow {
  return {
    id: overrides.id ?? 'c1',
    map_id: 'm1',
    node_id: null,
    page_id: 'pg1',
    anchor: 'a1',
    type: 'basic',
    front: 'Front',
    back: 'Back',
    languages: ['en'],
    origin: 'auto',
    source_key: 'pg:a1:bb',
    suspended: false,
    created_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('splitCardMarker', () => {
  it('ignores markers inside {{ }} cloze gaps and $...$ math', () => {
    expect(splitCardMarker('Cell moves {{water::liquid}} across')).toBeNull()
    expect(splitCardMarker('Condition $a >> b$ holds')).toBeNull()
    expect(splitCardMarker('Osmosis >>- Diffusion of water')).toEqual({
      marker: '>>',
      suspended: true,
      front: 'Osmosis',
      back: 'Diffusion of water',
    })
  })
})

describe('pageCardDrafts', () => {
  it('parses basic, reversed, back-to-front, descriptor, cloze, EN/AR/DE, and suspended cards', () => {
    const doc: PageJsonContent = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2, uid: 'h1' }, content: [{ type: 'text', text: 'Biology' }] },
        p('b1', 'Mitochondria >> powerhouse of the cell'),
        p('b2', 'ATP == energy currency'),
        p('b3', 'الأسموزية :: انتقال الماء عبر غشاء'),
        p('b4', 'Apfel <> apple'),
        p('b5', 'Wasser << H2O'),
        p('b6', 'Speed >>- distance / time'),
        p('b7', 'Photosynthesis uses {{chlorophyll::green pigment}} inside plants'),
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                p('p1', 'Mitosis'),
                {
                  type: 'bulletList',
                  content: [{ type: 'listItem', content: [p('d1', 'Function ;; cell division for growth')] }],
                },
              ],
            },
            {
              type: 'listItem',
              content: [
                p('p2', 'Three states of matter >>'),
                {
                  type: 'bulletList',
                  content: [
                    { type: 'listItem', content: [p('k1', 'Solid')] },
                    { type: 'listItem', content: [p('k2', 'Liquid')] },
                    { type: 'listItem', content: [p('k3', 'Gas')] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }

    const drafts = pageCardDrafts(doc, 'pg1')
    const byKey = new Map(drafts.map((d) => [d.source_key, d]))

    expect(byKey.get('pg:b1:bb')?.type).toBe('basic')
    expect(byKey.get('pg:b2:bb')?.type).toBe('basic')
    expect(byKey.get('pg:b3:rv')?.type).toBe('reversed')
    expect(byKey.get('pg:b3:rv')?.languages).toContain('ar')
    expect(byKey.get('pg:b4:rv')?.type).toBe('reversed')
    expect(byKey.get('pg:b5:rb')).toMatchObject({ front: 'H2O', back: 'Wasser' })
    expect(byKey.get('pg:b6:bb')?.suspended).toBe(true)
    expect(drafts.find((d) => d.source_key.startsWith('pg:b7:cz:'))?.type).toBe('cloze')
    expect(byKey.get('pg:d1:dc')?.front).toBe('Mitosis — Function')
    expect(byKey.get('pg:p2:bb')?.back).toBe('Solid\nLiquid\nGas')
  })

  it('supports inline & block equations and rowKey tables while skipping empty cells', () => {
    const doc: PageJsonContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { uid: 'm1' },
          content: [
            { type: 'text', text: 'Area of circle >> ' },
            { type: 'mathInline', attrs: { latex: '\\pi r^2' } },
          ],
        },
        {
          type: 'mathBlock',
          attrs: { uid: 'eq1', latex: 'E = m \\square' },
        },
        {
          type: 'table',
          attrs: { cards: 'rowKey' },
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', content: [p('th0', 'Element')] },
                { type: 'tableHeader', content: [p('th1', 'Symbol')] },
                { type: 'tableHeader', content: [p('th2', 'Note')] },
              ],
            },
            {
              type: 'tableRow',
              attrs: { uid: 'row1' },
              content: [
                { type: 'tableCell', content: [p('td0', 'Oxygen')] },
                { type: 'tableCell', content: [p('td1', 'O')] },
                { type: 'tableCell', content: [p('td2', '')] },
              ],
            },
          ],
        },
      ],
    }

    const drafts = pageCardDrafts(doc, 'pg1')
    expect(drafts.find((d) => d.source_key === 'pg:m1:bb')?.back).toBe('$\\pi r^2$')
    expect(drafts.find((d) => d.source_key === 'pg:eq1:eq')?.front).toBe('E = m {{?}}')
    expect(drafts.filter((d) => d.source_key.startsWith('tb:'))).toHaveLength(1)
    expect(drafts.find((d) => d.source_key === 'tb:row1:1')).toMatchObject({
      front: 'Oxygen — Symbol',
      back: 'O',
    })
  })

  it('caps generated drafts at MAX_PAGE_CARDS (300)', () => {
    const content: PageJsonContent[] = []
    for (let i = 0; i < 340; i += 1) {
      content.push(p(`u${i}`, `Q${i} >> A${i}`))
    }
    expect(pageCardDrafts({ type: 'doc', content }, 'pg1')).toHaveLength(MAX_PAGE_CARDS)
  })
})

describe('diffPageCards', () => {
  it('inserts new, updates changed, suspends removed, and never unsuspends user-suspended cards', () => {
    const existing: CardRow[] = [
      makeCardRow({ id: 'keep', source_key: 'pg:u1:bb', front: 'Old', back: 'Val', suspended: false }),
      makeCardRow({ id: 'user-susp', source_key: 'pg:u2:bb', front: 'Q2', back: 'A2', suspended: true }),
      makeCardRow({ id: 'removed', source_key: 'pg:u3:bb', front: 'Q3', back: 'A3', suspended: false }),
      makeCardRow({ id: 'marker-chg-old', source_key: 'pg:u4:bb', front: 'Q4', back: 'A4', suspended: false }),
    ]

    const drafts = pageCardDrafts(
      {
        type: 'doc',
        content: [
          p('u1', 'New >> Val'),
          p('u2', 'Q2 >> Changed but suspended'),
          p('u4', 'Q4 :: A4'),
          p('u5', 'Q5 >> A5'),
        ],
      },
      'pg1',
    )

    const diff = diffPageCards(drafts, existing)
    expect(diff.update).toEqual([
      {
        id: 'keep',
        patch: {
          type: 'basic',
          front: 'New',
          back: 'Val',
          anchor: 'u1',
          languages: ['en'],
        },
      },
    ])
    expect(diff.insert.map((d) => d.source_key).sort()).toEqual(['pg:u4:rv', 'pg:u5:bb'])
    expect(diff.suspend.sort()).toEqual(['marker-chg-old', 'removed'])
  })
})

describe('cardFace inline formulas & queue pageIds scope', () => {
  it('splits inline $...$ formulas inside sentences and cloze text', () => {
    const faces = cardFaces({
      type: 'basic',
      front: 'Kinetic energy is $E_k = \\frac{1}{2}mv^2$ in joules.',
      back: '$\\text{J}$',
    })
    expect(faces.front).toEqual([
      { kind: 'text', text: 'Kinetic energy is ' },
      { kind: 'formula', latex: 'E_k = \\frac{1}{2}mv^2' },
      { kind: 'text', text: ' in joules.' },
    ])
    expect(faces.back).toEqual([{ kind: 'formula', latex: '\\text{J}' }])

    expect(clozeParts('Use $F = ma$ measured in {{newtons}}.')).toEqual([
      { kind: 'text', text: 'Use ' },
      { kind: 'formula', latex: 'F = ma' },
      { kind: 'text', text: ' measured in ' },
      { kind: 'gap', text: 'newtons' },
      { kind: 'text', text: '.' },
    ])
  })

  it('filters buildQueue by pageIds while enforcing global daily limits', () => {
    const cards: CardRow[] = [
      makeCardRow({ id: 'p1a', page_id: 'pg1' }),
      makeCardRow({ id: 'p1b', page_id: 'pg1' }),
      makeCardRow({ id: 'p2a', page_id: 'pg2' }),
    ]
    const progress: Record<string, CardProgressRow> = {}
    const q = buildQueue({
      cards,
      progress,
      now: new Date('2026-12-20T12:00:00Z'),
      scope: null,
      pageIds: new Set(['pg1']),
      newLeft: 1,
      reviewLeft: 10,
    })
    expect(q.ids).toEqual(['p1a'])
    expect(q.newCount).toBe(1)
  })
})
