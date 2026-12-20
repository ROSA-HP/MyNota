import { describe, expect, it, beforeEach } from 'vitest'
import { PageAiResponseSchema } from '@/ai/schemas/pageAi'
import { aiBlocksToPageNodes } from '@/features/pages/ai/aiBlocksToDoc'
import {
  buildDailyPageContent,
  dailyPageId,
  formatLocalDateIso,
  shiftLocalDateIso,
} from '@/features/pages/daily/dailyPage'
import {
  buildWelcomePagePayload,
  isWithinFirstWeek,
  markWelcomeSeeded,
  shouldSeedWelcomePage,
} from '@/features/pages/onboarding/welcomePage'

const MAP_A = '11111111-1111-4111-8111-111111111111'
const MAP_B = '22222222-2222-4222-8222-222222222222'

describe('Daily pages & Welcome starter page', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('produces deterministic UUID v5 ids per (mapId, dateIso)', () => {
    const id1 = dailyPageId(MAP_A, '2026-12-20')
    const id2 = dailyPageId(MAP_A, '2026-12-20')
    const idDiffDate = dailyPageId(MAP_A, '2026-12-21')
    const idDiffMap = dailyPageId(MAP_B, '2026-12-20')

    expect(id1).toBe(id2)
    expect(id1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(id1).not.toBe(idDiffDate)
    expect(id1).not.toBe(idDiffMap)
  })

  it('shifts ISO dates cleanly across month and year boundaries', () => {
    expect(formatLocalDateIso(new Date('2026-03-01T12:00:00'))).toBe('2026-03-01')
    expect(shiftLocalDateIso('2026-01-01', -1)).toBe('2025-12-31')
    expect(shiftLocalDateIso('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('builds a daily page doc with headings and a seeded checklist', () => {
    const doc = buildDailyPageContent({
      noteHeading: 'Notes',
      tasksHeading: 'Tasks',
      checklistSeed: 'Review flashcards',
    })
    expect(doc.type).toBe('doc')
    expect(doc.content?.map((n) => n.type)).toEqual(['heading', 'paragraph', 'heading', 'taskList'])
    expect(JSON.stringify(doc)).toContain('Review flashcards')
  })

  it('gates Welcome page seeding strictly to first-week users with empty pages once per map', () => {
    const now = Date.parse('2026-12-20T12:00:00.000Z')
    const day3 = '2026-12-17T12:00:00.000Z'
    const day10 = '2026-12-10T11:59:59.000Z'

    expect(isWithinFirstWeek(day3, now)).toBe(true)
    expect(isWithinFirstWeek(day10, now)).toBe(false)

    expect(
      shouldSeedWelcomePage({
        mapId: MAP_A,
        canEdit: true,
        pagesEnabled: true,
        profileCreatedAt: day3,
        pages: {},
        nowMs: now,
      }),
    ).toBe(true)

    expect(
      shouldSeedWelcomePage({
        mapId: MAP_A,
        canEdit: false,
        pagesEnabled: true,
        profileCreatedAt: day3,
        pages: {},
        nowMs: now,
      }),
    ).toBe(false)

    expect(
      shouldSeedWelcomePage({
        mapId: MAP_A,
        canEdit: true,
        pagesEnabled: false,
        profileCreatedAt: day3,
        pages: {},
        nowMs: now,
      }),
    ).toBe(false)

    markWelcomeSeeded(MAP_A)
    expect(
      shouldSeedWelcomePage({
        mapId: MAP_A,
        canEdit: true,
        pagesEnabled: true,
        profileCreatedAt: day3,
        pages: {},
        nowMs: now,
      }),
    ).toBe(false)
  })

  it('builds localized Welcome starter payloads across en, ar, and de', () => {
    for (const lang of ['en', 'ar', 'de'] as const) {
      const payload = buildWelcomePagePayload(lang)
      expect(payload.title.length).toBeGreaterThan(3)
      expect(payload.settings.lang).toBe(lang)
      expect(payload.contentJson.content?.some((n) => n.type === 'callout')).toBe(true)
      expect(payload.contentJson.content?.some((n) => n.type === 'mathBlock')).toBe(true)
    }
  })
})

describe('Page AI schema validation & safe Tiptap conversion', () => {
  const nullTemplate = {
    text: null,
    level: null,
    items: null,
    variant: null,
    title: null,
    headers: null,
    rows: null,
    cues: null,
    notes: null,
    summary: null,
    latex: null,
    steps: null,
  }

  it('accepts valid structured AI blocks and rejects incomplete blocks', () => {
    const ok = PageAiResponseSchema.safeParse({
      blocks: [
        { ...nullTemplate, type: 'heading', level: 2, text: 'Summary' },
        { ...nullTemplate, type: 'paragraph', text: 'Energy follows $E = mc^2$.' },
        { ...nullTemplate, type: 'mathBlock', latex: '$$a^2 + b^2 = c^2$$' },
      ],
    })
    expect(ok.success).toBe(true)

    const badParagraph = PageAiResponseSchema.safeParse({
      blocks: [{ ...nullTemplate, type: 'paragraph', text: null }],
    })
    expect(badParagraph.success).toBe(false)

    const badFlow = PageAiResponseSchema.safeParse({
      blocks: [{ ...nullTemplate, type: 'flowChain', steps: ['Only one'] }],
    })
    expect(badFlow.success).toBe(false)
  })

  it('strips raw HTML, converts inline $...$ to mathInline, and rectangularizes tables', () => {
    const nodes = aiBlocksToPageNodes([
      {
        ...nullTemplate,
        type: 'paragraph',
        text: '<script>alert(1)</script>Formula $E = mc^2$ works.',
      },
      {
        ...nullTemplate,
        type: 'table',
        headers: ['Concept', 'Formula'],
        rows: [['Force'], ['Energy', '<b>mc^2</b>', 'ignored-extra-col']],
      },
      {
        ...nullTemplate,
        type: 'mathBlock',
        latex: '$$\\frac{1}{2}mv^2$$',
      },
      {
        ...nullTemplate,
        type: 'cornell',
        title: 'Optics',
        cues: ['What is refraction?'],
        notes: ['Bending of light'],
        summary: 'Snell law describes refraction.',
      },
    ])

    const serialized = JSON.stringify(nodes)
    expect(serialized).not.toContain('<script>')
    expect(serialized).not.toContain('<b>')
    expect(nodes[0]?.content?.some((n) => n.type === 'mathInline' && n.attrs?.latex === 'E = mc^2')).toBe(true)

    // Table rows strictly match header width (2 cells)
    const tbl = nodes[1]
    expect(tbl?.type).toBe('table')
    for (const row of tbl?.content ?? []) {
      expect(row.content).toHaveLength(2)
    }

    expect(nodes[2]?.attrs?.latex).toBe('\\frac{1}{2}mv^2')
    expect(nodes[3]?.type).toBe('cornell')
  })
})
