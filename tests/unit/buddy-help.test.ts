import { describe, expect, it } from 'vitest'
import { deckToQuiz, deckToStudy } from '@/features/buddy/help/decks'
import {
  advanceFocus,
  BREAK_MS,
  clock,
  doneOf,
  FOCUS_MS,
  leftOf,
  pauseFocus,
  resumeFocus,
  startFocus,
} from '@/features/buddy/help/focus'
import { mayNudge, NUDGE_EVERY } from '@/features/buddy/help/nag'
import { compareSubjects, neglected, type NeglectInput } from '@/features/buddy/help/neglect'
import { excerpt, findNames, findSaid } from '@/features/buddy/help/search'
import { keptPhase, nextPhase, phaseFor, xpOf } from '@/features/buddy/help/xp'
import type { SearchResultRow } from '@/lib/database.types'

describe('experience', () => {
  it('counts one per review and five per mastered card', () => {
    expect(xpOf(12, 3)).toBe(27)
    expect(xpOf(0, 0)).toBe(0)
  })
  it.each([
    [0, 1],
    [49, 1],
    [50, 2],
    [249, 2],
    [250, 3],
    [799, 3],
    [800, 4],
    [1999, 4],
    [2000, 5],
    [99999, 5],
  ])('%i points are age %i', (xp, phase) => expect(phaseFor(xp)).toBe(phase))
  it('never goes back to an earlier age', () => {
    expect(keptPhase(40, 2)).toBe(2)
    expect(keptPhase(260, 2)).toBe(3)
    expect(keptPhase(0, undefined)).toBe(1)
  })
  it('tells what is missing', () => {
    expect(nextPhase(150, 2)).toEqual({ missing: 100, share: 0.5 })
    expect(nextPhase(40, 2)?.share).toBe(0)
    expect(nextPhase(5000, 5)).toBeNull()
  })
})

describe('the focus timer', () => {
  const t0 = 1_000_000
  it('runs 25 minutes, then 5 minutes of break, then stops', () => {
    const f = startFocus(t0)
    expect(clock(leftOf(f, t0))).toBe('25:00')
    expect(advanceFocus(f, t0 + FOCUS_MS - 1).event).toBeUndefined()
    const pause = advanceFocus(f, t0 + FOCUS_MS)
    expect(pause.event).toBe('focusDone')
    expect(pause.focus).toMatchObject({ part: 'break', rounds: 1 })
    const end = advanceFocus(pause.focus ?? f, t0 + FOCUS_MS + BREAK_MS)
    expect(end).toEqual({ focus: null, event: 'breakDone' })
  })
  it('keeps what is left while paused, for as long as it takes', () => {
    const p = pauseFocus(startFocus(t0), t0 + 60_000)
    expect(leftOf(p, t0 + 9_999_999)).toBe(FOCUS_MS - 60_000)
    expect(advanceFocus(p, t0 + 9_999_999).focus).toBe(p)
    const r = resumeFocus(p, t0 + 9_999_999)
    expect(leftOf(r, t0 + 9_999_999)).toBe(FOCUS_MS - 60_000)
    expect(doneOf(r, t0 + 9_999_999)).toBeCloseTo(1 / 25)
  })
  it('does not announce a break that ended while the app was closed', () => {
    expect(advanceFocus(startFocus(t0), t0 + 5 * 3_600_000)).toEqual({ focus: null })
    expect(advanceFocus(startFocus(t0), t0 + FOCUS_MS + BREAK_MS + 1000).event).toBe('breakDone')
  })
  it('shows full seconds, the last one until it is over', () => {
    expect([1, 1000, 59_001, 0].map(clock)).toEqual(['00:01', '00:01', '01:00', '00:00'])
  })
})

describe('never nags', () => {
  const calm = {
    now: NUDGE_EVERY * 3,
    lastNudge: NUDGE_EVERY * 2,
    focusing: false,
    studying: false,
    bubbleOpen: false,
    sinceTyping: 60,
  }
  it('speaks up at most every ten minutes', () => {
    expect(mayNudge(calm)).toBe(true)
    expect(mayNudge({ ...calm, now: calm.now - 1 })).toBe(false)
  })
  it('is silent during a focus timer, a session, an open bubble and typing', () => {
    expect(mayNudge({ ...calm, focusing: true })).toBe(false)
    expect(mayNudge({ ...calm, studying: true })).toBe(false)
    expect(mayNudge({ ...calm, bubbleOpen: true })).toBe(false)
    expect(mayNudge({ ...calm, sinceTyping: 3 })).toBe(false)
  })
})

const now = new Date('2026-12-24T12:00:00Z').getTime()
const ago = (days: number) => new Date(now - days * 86_400_000 - 60_000).toISOString()
const map = (id: string, subject: string | null, days: number, owner = 'me') => ({
  id,
  title: `Map ${id}`,
  subject_id: subject,
  owner_id: owner,
  updated_at: ago(days),
})
const input = (over: Partial<NeglectInput>): NeglectInput => ({
  maps: [map('a1', 'ar', 9), map('a2', 'ar', 20), map('p1', 'ph', 30)],
  subjects: [
    { id: 'ar', name: 'Arabic', color: 'mint' },
    { id: 'ph', name: 'Physics', color: 'sky' },
  ],
  decks: {},
  studied: {},
  written: {},
  userId: 'me',
  now,
  ...over,
})

describe('what to study', () => {
  it('compares the subjects and picks the one left alone the longest', () => {
    const groups = compareSubjects(input({}))
    expect(groups.map((g) => [g.name, g.days])).toEqual([
      ['Physics', 30],
      ['Arabic', 9],
    ])
    expect(neglected(groups, now)?.name).toBe('Physics')
  })
  it('counts studying cards and writing pages as well as changing the map', () => {
    const studied = compareSubjects(input({ studied: { p1: ago(1) } }))
    expect(neglected(studied, now)?.name).toBe('Arabic')
    const written = compareSubjects(input({ studied: { p1: ago(1) }, written: { a2: ago(0) } }))
    expect(neglected(written, now)).toBeNull()
  })
  it('does not count what others change in a shared map', () => {
    const maps = [map('a1', 'ar', 0, 'someone'), map('p1', 'ph', 5)]
    const groups = compareSubjects(input({ maps, studied: { a1: ago(12) } }))
    expect(groups[0]).toMatchObject({ name: 'Arabic', days: 12 })
  })
  it('goes on in the map with the most to review, else the oldest', () => {
    const decks = { a1: { due: 7, new_cards: 0 }, a2: { due: 1, new_cards: 9 } }
    const arabic = compareSubjects(input({ decks })).find((g) => g.name === 'Arabic')
    expect(arabic).toMatchObject({ map: { id: 'a1' }, due: 8, fresh: 9 })
    expect(compareSubjects(input({})).find((g) => g.name === 'Arabic')?.map.id).toBe('a2')
  })
  it('treats a map without a subject as a subject of its own', () => {
    const groups = compareSubjects(input({ maps: [map('x', null, 4), map('p1', 'ph', 2)] }))
    expect(groups.map((g) => g.key)).toEqual(['map:x', 'subject:ph'])
  })
  it('respects “not now”, and says nothing about two days', () => {
    const groups = compareSubjects(input({}))
    expect(neglected(groups, now, { 'subject:ph': now + 1 })?.name).toBe('Arabic')
    expect(neglected(groups, now, { 'subject:ph': now })?.name).toBe('Physics')
    expect(neglected(compareSubjects(input({ maps: [map('a1', 'ar', 2)] })), now)).toBeNull()
  })
})

describe('which deck', () => {
  const deck = (due: number, new_cards: number, learning = 0) => ({
    map_id: '',
    total: 20,
    due,
    new_cards,
    learning,
    mastered: 0,
  })
  const study = {
    maps: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] as never,
    decks: { a: deck(2, 5), b: deck(9, 0), c: deck(0, 0, 4) },
    limits: { daily_new_limit: 10, daily_review_limit: 100 },
    today: { newDone: 0, reviewsDone: 0 },
  }
  it('takes the open map if it has something, else the one with the most due', () => {
    expect(deckToStudy(study, null)).toBe('b')
    expect(deckToStudy(study, 'a')).toBe('a')
    expect(deckToStudy(study, 'c')).toBe('b')
  })
  it('knows the daily limits', () => {
    const tired = { ...study, today: { newDone: 0, reviewsDone: 100 } }
    expect(deckToStudy(tired, null)).toBe('a')
    expect(deckToStudy({ ...tired, today: { newDone: 10, reviewsDone: 100 } }, null)).toBeNull()
  })
  it('finds weak cards for a quiz where nothing is due', () => {
    expect(deckToQuiz(study, 'c')).toBe('c')
    expect(deckToQuiz({ ...study, decks: { a: deck(0, 5) } }, 'a')).toBeNull()
  })
})

describe('search like in a messenger', () => {
  const row = (r: Partial<SearchResultRow>): SearchResultRow => ({
    kind: 'node',
    map_id: 'm1',
    map_title: 'Cells',
    map_type: 'notes',
    node_id: null,
    card_id: null,
    page_id: null,
    title: '',
    snippet: '',
    rank: 1,
    ...r,
  })
  const data = {
    subjects: [
      { id: 's1', name: 'Biology' },
      { id: 's2', name: 'الفيزياء' },
    ],
    maps: [
      { id: 'm1', title: 'Cells', subject_id: 's1' },
      { id: 'm2', title: 'Photosynthesis in cells', subject_id: 's1' },
    ],
  }
  const rows = [
    row({ kind: 'map', title: 'Cells' }),
    row({ kind: 'page', page_id: 'p1', title: 'Plant cells', snippet: 'About plants' }),
    row({ kind: 'page', page_id: 'p2', title: 'Energy', snippet: 'Start' }),
    row({ kind: 'node', node_id: 'n1', title: 'Wall', snippet: 'Around plant cells' }),
    row({ kind: 'card', card_id: 'c1', title: 'What do cells need?', snippet: 'Energy' }),
  ]
  it('lists names first, the ones that begin with the word at the top', () => {
    expect(findNames('cell', data, rows).map((n) => [n.kind, n.title])).toEqual([
      ['map', 'Cells'],
      ['map', 'Photosynthesis in cells'],
      ['page', 'Plant cells'],
    ])
    expect(findNames('bio', data, []).map((n) => n.href)).toEqual(['/library?subject=s1'])
    expect(findNames('  ', data, rows)).toEqual([])
  })
  it('finds Arabic names whatever way they are spelled', () => {
    expect(findNames('فِيزيا', data, [])).toHaveLength(1)
  })
  it('then lists what was written inside, with the words around it', () => {
    const said = findSaid('cells', rows, {
      p1: 'About plants',
      p2: `${'Long before that. '.repeat(20)}All cells burn sugar. ${'And after. '.repeat(20)}`,
    })
    expect(said.map((s) => s.key)).toEqual(['page:p2', 'node:n1', 'card:c1'])
    expect(said[0]?.text).toMatch(/^… .*All cells burn sugar/)
    expect(said[1]?.text).toBe('Wall: Around plant cells')
  })
  it('shows a page twice if its name and its text have the word', () => {
    const page = [row({ kind: 'page', page_id: 'p1', title: 'Plant cells' })]
    expect(findNames('cells', data, page).at(-1)?.key).toBe('page:p1')
    expect(findSaid('cells', page, { p1: 'Cells have walls' })).toHaveLength(1)
  })
  it('cuts long texts around the word', () => {
    const text = `${'a '.repeat(200)}needle ${'b '.repeat(200)}`
    const cut = excerpt(text, 'needle', 60)
    expect(cut).toContain('needle')
    expect(cut.length).toBeLessThan(70)
    expect(excerpt('short text', 'text')).toBe('short text')
  })
})
