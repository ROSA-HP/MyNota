import { describe, expect, it } from 'vitest'
import {
  FONT_FAMILY_TOKENS,
  FONT_SIZE_STEPS,
  logicalToPhysicalAlign,
  physicalToLogicalAlign,
  snapLineSteps,
  stepFontSize,
} from '@/features/pages/editor/formattingExtensions'
import {
  HIGHLIGHT_SHORTCUT_ORDER,
  TEXT_INK_SHORTCUT_ORDER,
  contrastRatio,
  isValidHexColor,
  lightenForDarkMode,
  normalizeHexColor,
} from '@/features/pages/shortcuts/colorPrefs'
import { HIGHLIGHT_COLORS } from '@/features/pages/editor/tokens'
import { createBasePageExtensions } from '@/features/pages/editor/extensions'
import { getSchema } from '@tiptap/core'

describe('V2 formatting helpers', () => {
  it('maps physical left/right shortcuts to logical start/end for LTR and RTL', () => {
    expect(physicalToLogicalAlign('left', 'ltr')).toBe('start')
    expect(physicalToLogicalAlign('right', 'ltr')).toBe('end')
    expect(physicalToLogicalAlign('left', 'rtl')).toBe('end')
    expect(physicalToLogicalAlign('right', 'rtl')).toBe('start')
    expect(physicalToLogicalAlign('center', 'rtl')).toBe('center')
    expect(physicalToLogicalAlign('justify', 'ltr')).toBe('justify')

    expect(logicalToPhysicalAlign('start', 'ltr')).toBe('left')
    expect(logicalToPhysicalAlign('start', 'rtl')).toBe('right')
    expect(logicalToPhysicalAlign('end', 'rtl')).toBe('left')
    expect(logicalToPhysicalAlign(null, 'rtl')).toBe('right')
  })

  it('steps font sizes within bounds and snaps heights to ruled lines', () => {
    expect(stepFontSize('xs', -1)).toBe('xs')
    expect(stepFontSize('m', 1)).toBe('l')
    expect(stepFontSize('m', -1)).toBe('s')
    expect(stepFontSize('xxl', 1)).toBe('xxl')
    expect(stepFontSize(null, 1)).toBe('l')

    expect(snapLineSteps(24, 32)).toBe(1)
    expect(snapLineSteps(32, 32)).toBe(1)
    expect(snapLineSteps(48, 32)).toBe(2)
    expect(snapLineSteps(0, 32)).toBe(1)
  })

  it('validates hex colors, computes contrast ratio, and lightens dark colors for dark mode', () => {
    expect(isValidHexColor('#abc')).toBe(true)
    expect(isValidHexColor('#112233')).toBe(true)
    expect(isValidHexColor('red')).toBe(false)
    expect(isValidHexColor('#12345')).toBe(false)

    expect(normalizeHexColor('#AbC')).toBe('#aabbcc')
    expect(normalizeHexColor('#123456')).toBe('#123456')
    expect(normalizeHexColor('nope')).toBeNull()

    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 1)
    expect(contrastRatio('#dddddd', '#ffffff')).toBeLessThan(4.5)

    // Very dark color gets lightened for dark mode
    const lightened = lightenForDarkMode('#112233')
    expect(lightened).not.toBe('#112233')
    expect(contrastRatio(lightened, '#101414')).toBeGreaterThan(contrastRatio('#112233', '#101414'))

    // Already bright color is unchanged
    expect(lightenForDarkMode('#f0e060')).toBe('#f0e060')
  })

  it('keeps color shortcut orders synced with actual token catalog', () => {
    expect(TEXT_INK_SHORTCUT_ORDER).toHaveLength(8)
    expect(TEXT_INK_SHORTCUT_ORDER).toContain('ink-accent')
    expect(HIGHLIGHT_SHORTCUT_ORDER).toEqual(HIGHLIGHT_COLORS.map((c) => c.token))
  })

  it('registers align, blockAlign, fontSize, fontFamily, and custom ink in Tiptap schema', () => {
    const schema = getSchema(createBasePageExtensions({ withNodeViews: false }))
    expect(schema.nodes.paragraph?.spec.attrs?.align).toBeDefined()
    expect(schema.nodes.heading?.spec.attrs?.align).toBeDefined()
    expect(schema.nodes.mathBlock?.spec.attrs?.blockAlign).toBeDefined()
    expect(schema.nodes.table?.spec.attrs?.blockAlign).toBeDefined()
    expect(schema.marks.fontSize).toBeDefined()
    expect(schema.marks.fontFamily).toBeDefined()
    expect(schema.marks.textColor).toBeDefined()
    expect(FONT_SIZE_STEPS).toEqual(['xs', 's', 'm', 'l', 'xl', 'xxl'])
    expect(FONT_FAMILY_TOKENS).toContain('mono')
  })
})
