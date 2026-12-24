import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { createBasePageExtensions, getPageSchema } from '@/features/pages/editor/extensions'
import { HIGHLIGHT_COLORS, HIGHLIGHT_STYLES } from '@/features/pages/editor/tokens'
import {
  ensureDefaultSlashItems,
  slashRegistry,
} from '@/features/pages/editor/slashRegistry'
import {
  NOTEBOOK_LOOKS,
  findMapDefaultHolderId,
  matchesLook,
  resolveMapDefaultLook,
} from '@/features/pages/notebook/looks'
import {
  DEFAULT_NOTEBOOK_SETTINGS,
  PAGE_PALETTES,
  clampZoom,
  normalizeNotebookSettings,
  pageSettingsSchema,
  sanitizeLookPatch,
} from '@/features/pages/notebook/settings'
import { extractBodyText } from '@/features/pages/snapshot'
import { STICKER_CATALOG, STICKER_BY_ID, getStickerDef } from '@/features/pages/stickers/catalog'
import type { PageJsonContent, PageRow } from '@/lib/database.types'

const notebookCss = readFileSync(
  resolve(process.cwd(), 'src/features/pages/notebook/notebook.css'),
  'utf8',
)

function parseVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {}
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(block)) !== null) {
    if (m[1] && m[2]) vars[m[1]] = m[2].trim()
  }
  return vars
}

function extractPaletteBlock(palette: string, mode: 'light' | 'dark'): Record<string, string> {
  const pattern =
    mode === 'light'
      ? new RegExp(
          `\\[data-nb-palette='${palette}'\\]\\[data-theme='light'\\]\\s*\\{([\\s\\S]*?)\\n\\}`,
        )
      : new RegExp(
          `\\[data-nb-palette='${palette}'\\]\\[data-theme='dark'\\]\\s*\\{([\\s\\S]*?)\\n\\}`,
        )
  const match = notebookCss.match(pattern)
  expect(match, `Missing ${mode} block for palette ${palette}`).toBeTruthy()
  return parseVars(match?.[1] ?? '')
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').slice(0, 6)
  expect(clean).toMatch(/^[0-9a-f]{6}$/i)
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = hexToRgb(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const l1 = luminance(a)
  const l2 = luminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function makeFakeRow(overrides: Partial<PageRow> & { id: string }): PageRow {
  return {
    map_id: 'map-1',
    parent_id: null,
    kind: 'page',
    title: 'Untitled',
    sort_order: 0,
    icon: null,
    settings: {},
    body_text: '',
    outline: [],
    content_json: null,
    word_count: 0,
    created_by: null,
    updated_by: null,
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('notebook settings & looks presets', () => {
  it('validates clean settings and recovers field-by-field from partial corruption', () => {
    const parsed = pageSettingsSchema.parse({
      paper: 'grid',
      palette: 'cherry',
      fontPair: 'script',
      rings: 'spiral',
      width: 'wide',
      titleStyle: 'ribbon',
      bulletStyle: 'star',
      border: 'corners',
      sketchy: true,
      lang: 'ar',
      moveDoneToBottom: true,
    })
    expect(parsed.palette).toBe('cherry')
    expect(parsed.sketchy).toBe(true)
    expect(parsed.lang).toBe('ar')

    // Partial corruption keeps valid siblings while resetting bad keys to defaults.
    const normalized = normalizeNotebookSettings({
      paper: 'hexagon-invalid',
      palette: 'lavender',
      fontPair: 'comic-sans',
      rings: 'binder',
      width: 'wide',
      titleStyle: 'neon-invalid',
      bulletStyle: 'check',
      border: 'double',
      sketchy: 'yes',
      lang: 'fr',
    })
    expect(normalized).toEqual({
      paper: DEFAULT_NOTEBOOK_SETTINGS.paper,
      palette: 'lavender',
      fontPair: DEFAULT_NOTEBOOK_SETTINGS.fontPair,
      rings: 'binder',
      width: 'wide',
      density: DEFAULT_NOTEBOOK_SETTINGS.density,
      titleStyle: DEFAULT_NOTEBOOK_SETTINGS.titleStyle,
      bulletStyle: 'check',
      border: 'double',
      sketchy: false,
      smartSymbols: DEFAULT_NOTEBOOK_SETTINGS.smartSymbols,
      arrowFlip: DEFAULT_NOTEBOOK_SETTINGS.arrowFlip,
      textSize: DEFAULT_NOTEBOOK_SETTINGS.textSize,
    })

    expect(sanitizeLookPatch({ palette: 'golden', bogus: 123, paper: 'bad' })).toEqual({
      palette: 'golden',
    })
    expect(clampZoom(30)).toBe(50)
    expect(clampZoom(65)).toBe(70)
    expect(clampZoom(114)).toBe(110)
    expect(clampZoom(240)).toBe(200)
  })

  it('validates all 7 NOTEBOOK_LOOKS and resolves mapDefaultLook deterministically', () => {
    expect(NOTEBOOK_LOOKS).toHaveLength(7)
    for (const look of NOTEBOOK_LOOKS) {
      expect(() => pageSettingsSchema.parse(look.settings)).not.toThrow()
      expect(matchesLook(look.settings, look)).toBe(true)
    }

    const folder = makeFakeRow({
      id: 'folder-0',
      kind: 'folder',
      created_at: '2026-10-01T00:00:00.000Z',
    })
    const leafB = makeFakeRow({
      id: 'page-b',
      created_at: '2026-10-02T00:00:00.000Z',
      settings: { mapDefaultLook: { palette: 'cherry', rings: 'spiral' } },
    })
    const leafA = makeFakeRow({
      id: 'page-a',
      created_at: '2026-10-01T12:00:00.000Z',
    })

    const map = { [folder.id]: folder, [leafB.id]: leafB, [leafA.id]: leafA }
    // Deterministic holder picks earliest leaf page before folders.
    expect(findMapDefaultHolderId(map)).toBe('page-a')
    expect(resolveMapDefaultLook(map)).toEqual({ palette: 'cherry', rings: 'spiral' })
  })
})

describe('14 notebook palettes WCAG contrast', () => {
  it('enforces readable ink, title, highlighter, and accent contrasts across all 7 × 2 modes', () => {
    expect(PAGE_PALETTES).toHaveLength(7)
    for (const palette of PAGE_PALETTES) {
      for (const mode of ['light', 'dark'] as const) {
        const vars = extractPaletteBlock(palette, mode)
        const paper = vars['--nb-paper']!
        const ink = vars['--nb-ink']!
        const inkMuted = vars['--nb-ink-muted']!
        const title = vars['--nb-title']!
        const hl = vars['--nb-hl']!
        const accent = vars['--nb-a']!
        const onAccent = vars['--nb-on-a']!

        expect(contrast(ink, paper), `${palette}/${mode} ink on paper`).toBeGreaterThanOrEqual(7.0)
        expect(
          contrast(inkMuted, paper),
          `${palette}/${mode} muted ink on paper`,
        ).toBeGreaterThanOrEqual(4.5)
        expect(
          contrast(title, paper),
          `${palette}/${mode} title on paper`,
        ).toBeGreaterThanOrEqual(4.5)
        expect(contrast(ink, hl), `${palette}/${mode} ink on highlight`).toBeGreaterThanOrEqual(7.0)
        expect(
          contrast(onAccent, accent),
          `${palette}/${mode} on-accent on accent`,
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('notebook CSS structure (print, RTL, reduced motion)', () => {
  it('includes print exact colors, RTL ring/margin/flag/arrow rules, and reduced-motion guards', () => {
    expect(notebookCss).toContain('@media print')
    expect(notebookCss).toContain('print-color-adjust: exact')
    expect(notebookCss).toContain('break-inside: avoid')
    expect(notebookCss).toContain("[dir='rtl'] .mynota-nb-rings")
    expect(notebookCss).toContain('prefers-reduced-motion: reduce')
    expect(notebookCss).toContain("inset-inline-start")
    expect(HIGHLIGHT_COLORS.map((c) => c.token)).toContain('yellow')
    expect(HIGHLIGHT_STYLES).toEqual(['marker', 'underline', 'wavy', 'box'])
  })
})

describe('notebook ProseMirror schema, commands, and snapshot indexing', () => {
  it('registers callout, sticker, heading deco, horizontalRule style, and highlight style', () => {
    const schema = getPageSchema()
    expect(schema.nodes.callout).toBeDefined()
    expect(schema.nodes.sticker).toBeDefined()
    expect(schema.nodes.heading?.spec.attrs?.deco).toBeDefined()
    expect(schema.nodes.horizontalRule?.spec.attrs?.style).toBeDefined()
    expect(schema.marks.highlight?.spec.attrs?.style).toBeDefined()

    const editor = new Editor({
      extensions: createBasePageExtensions({ withNodeViews: false }),
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Study text' }] }],
      },
    })

    editor.commands.setTextSelection({ from: 1, to: 6 })
    editor.commands.setHighlight({ color: 'palette', style: 'wavy' })
    expect(editor.getJSON().content?.[0]?.content?.[0]?.marks).toContainEqual({
      type: 'highlight',
      attrs: { color: 'palette', style: 'wavy' },
    })

    editor.commands.insertCallout({ variant: 'formula', title: 'Euler Formula', color: 'sky' })
    editor.commands.insertSticker('atom')
    editor.commands.insertStyledDivider('stars')

    const json = editor.getJSON() as PageJsonContent
    const types = json.content?.map((n) => n.type) ?? []
    expect(types).toContain('callout')
    expect(types).toContain('horizontalRule')
    const inlineTypes = json.content?.flatMap((n) => n.content?.map((c) => c.type) ?? []) ?? []
    expect(inlineTypes).toContain('sticker')

    // extractBodyText includes callout title + nested text for search indexing.
    const body = extractBodyText({
      type: 'doc',
      content: [
        {
          type: 'callout',
          attrs: { variant: 'warning', title: 'Exam Trap', color: 'coral' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Check signs twice' }] }],
        },
      ],
    })
    expect(body).toContain('Exam Trap')
    expect(body).toContain('Check signs twice')

    editor.destroy()
  })
})

describe('sticker catalog & multilingual slash commands', () => {
  it('provides 44 unique stickers with EN/AR/DE metadata and valid SVG paths', () => {
    expect(STICKER_CATALOG.length).toBeGreaterThanOrEqual(40)
    expect(STICKER_CATALOG.length).toBe(44)
    const ids = new Set(STICKER_CATALOG.map((s) => s.id))
    expect(ids.size).toBe(STICKER_CATALOG.length)

    for (const s of STICKER_CATALOG) {
      expect(s.d.length).toBeGreaterThan(0)
      expect(s.names.en.trim().length).toBeGreaterThan(0)
      expect(s.names.ar.trim().length).toBeGreaterThan(0)
      expect(s.names.de.trim().length).toBeGreaterThan(0)
      expect(STICKER_BY_ID[s.id]).toBe(s)
    }
    expect(getStickerDef('nonexistent-id').id).toBe(STICKER_CATALOG[0]?.id)
  })

  it('finds notebook callouts, sticky notes, stickers, and dividers across EN/AR/DE queries', () => {
    ensureDefaultSlashItems()
    expect(slashRegistry.filter('sticker', null).some((i) => i.id === 'sticker')).toBe(true)
    expect(slashRegistry.filter('ملصق', null).some((i) => i.id === 'sticker')).toBe(true)
    expect(slashRegistry.filter('aufkleber', null).some((i) => i.id === 'sticker')).toBe(true)

    expect(slashRegistry.filter('sticky', null).some((i) => i.id === 'stickyNote')).toBe(true)
    expect(slashRegistry.filter('معادلة', null).some((i) => i.id === 'calloutFormula')).toBe(true)
    expect(slashRegistry.filter('warnung', null).some((i) => i.id === 'calloutWarning')).toBe(true)
    expect(slashRegistry.filter('stars', null).some((i) => i.id === 'dividerStars')).toBe(true)
  })
})
