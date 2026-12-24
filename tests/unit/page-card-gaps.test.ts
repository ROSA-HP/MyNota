import { describe, expect, it } from 'vitest'
import type { CardRow, PageJsonContent } from '@/lib/database.types'
import { contextOf } from '@/features/pages/cards/cardContext'
import { clozeGaps, diffPageCards, pageCardDrafts, withOnlyGap } from '@/features/pages/cards/pageCardDrafts'

const p = (uid: string, text: string, type = 'paragraph', attrs = {}): PageJsonContent => ({ type, attrs: { uid, ...attrs }, content: [{ type: 'text', text }] })
const list = (...items: PageJsonContent[][]): PageJsonContent => ({ type: 'bulletList', content: items.map((content) => ({ type: 'listItem', content })) })
const page = (...content: PageJsonContent[]): PageJsonContent => ({ type: 'doc', content })
const row = (d: { source_key: string }, more: Partial<CardRow> = {}): CardRow =>
  ({ id: `id-${d.source_key}`, origin: 'auto', suspended: false, type: 'cloze', front: '', back: '', anchor: 'a', languages: [], ...d, ...more }) as CardRow

describe('several cards in one line', () => {
  it('makes one card per gap, each hidden alone', () => {
    const cards = pageCardDrafts(page(p('a', 'The {{heart}} pumps {{blood::a fluid}}.')), 'pg')
    expect(cards.map((c) => c.front)).toEqual(['The {{heart}} pumps blood.', 'The heart pumps {{blood::a fluid}}.'])
    expect(new Set(cards.map((c) => c.source_key)).size).toBe(2)
    expect(cards.every((c) => /^pg:a:cz:[a-z0-9-]+$/.test(c.source_key))).toBe(true)
  })

  it('makes the forward card as well when the line has a marker', () => {
    const cards = pageCardDrafts(page(p('a', 'Heart >> pumps {{blood}} through the {{body}}')), 'pg')
    expect(cards.map((c) => [c.type, c.front, c.back])).toEqual([
      ['basic', 'Heart', 'pumps blood through the body'],
      ['cloze', 'Heart → pumps {{blood}} through the body', ''],
      ['cloze', 'Heart → pumps blood through the {{body}}', ''],
    ])
    expect(cards[0]?.source_key).toBe('pg:a:bb')
  })

  it('keeps the key of a gap when the text around it changes, and tells equal gaps apart', () => {
    const key = (t: string) => clozeGaps(t).map((g) => g.id)
    expect(key('A {{b}} c')).toEqual(key('Now a longer line with {{b}}'))
    expect(new Set(key('{{x}} and {{x}}')).size).toBe(2)
    expect(withOnlyGap('{{x}} and {{x}}', key('{{x}} and {{x}}')[1] ?? null)).toBe('x and {{x}}')
  })

  it('an arrow in the text makes no card', () => {
    expect(pageCardDrafts(page(p('a', 'Light → sugar'), p('b', 'A ⇒ B')), 'pg')).toEqual([])
  })

  it('gives the old card of a line, with its progress, to the first gap', () => {
    const drafts = pageCardDrafts(page(p('a', 'The {{heart}} pumps {{blood}}.')), 'pg')
    const old = row({ source_key: 'pg:a:cz' })
    const diff = diffPageCards(drafts, [old])
    expect(diff.update).toEqual([{ id: old.id, patch: expect.objectContaining({ source_key: drafts[0]?.source_key, front: drafts[0]?.front }) }])
    expect(diff.insert.map((d) => d.source_key)).toEqual([drafts[1]?.source_key])
    expect(diff.suspend).toEqual([])
    // Once moved, nothing changes again.
    expect(diffPageCards(drafts, drafts.map((d) => row(d, d)))).toEqual({ insert: [], update: [], suspend: [] })
  })

  it('a heading that ends in a marker asks for the list under it', () => {
    const [card] = pageCardDrafts(page(p('h', 'Parts of a cell >>', 'heading', { level: 2 }), list([p('x', 'Nucleus')], [p('y', 'Membrane')])), 'pg')
    expect(card).toMatchObject({ front: 'Parts of a cell', back: 'Nucleus\nMembrane', source_key: 'pg:h:bb' })
  })
})

describe('the context of a card', () => {
  const doc = page(
    p('h1', 'Biology', 'heading', { level: 1 }),
    p('h2', 'Old part', 'heading', { level: 2 }),
    p('h3', 'The cell', 'heading', { level: 2 }),
    list([p('a', 'Energy >> comes from {{food}}'), list([p('b', 'Mitochondria {{burn}} sugar')])]),
  )
  it('is the headings and bullets above it, without giving an answer away', () => {
    expect(contextOf(doc, 'b')).toEqual(['Biology', 'The cell', 'Energy'])
    expect(contextOf(doc, 'a')).toEqual(['Biology', 'The cell'])
    expect(contextOf(doc, 'h3')).toEqual(['Biology'])
    expect(contextOf(doc, 'missing')).toBeNull()
  })
})
