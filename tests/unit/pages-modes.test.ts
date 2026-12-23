import { describe, expect, it } from 'vitest'
import {
  A4_HEIGHT_PX,
  normalizeNotebookSettings,
  writingMode,
} from '@/features/pages/notebook/settings'
import {
  binderHoleOffsets,
  computeSheetGuides,
  sheetHeightAt,
} from '@/features/pages/notebook/sheetGeometry'

describe('writing modes', () => {
  it('keeps pages without a mode, and old sketch values, on Sheets', () => {
    expect(writingMode(undefined)).toBe('sheets')
    expect(writingMode({})).toBe('sheets')
    expect(writingMode({ canvas: 'paged' })).toBe('sheets')
    expect(writingMode({ canvas: 'nonsense' })).toBe('sheets')
    expect(writingMode({ canvas: 'continuous' })).toBe('continuous')
    expect(writingMode({ canvas: 'board' })).toBe('board')
  })

  it('keeps every known canvas value and drops unknown ones', () => {
    for (const canvas of ['paged', 'infinite', 'sheets', 'continuous', 'board'])
      expect(normalizeNotebookSettings({ canvas }).canvas).toBe(canvas)
    expect(normalizeNotebookSettings({ canvas: 'x' }).canvas).toBeUndefined()
  })
})

describe('A4 guides', () => {
  it('places a guide every A4 height at any zoom', () => {
    for (const zoom of [50, 100, 130, 200]) {
      const step = (A4_HEIGHT_PX * zoom) / 100
      expect(sheetHeightAt(zoom)).toBeCloseTo(step)
      const guides = computeSheetGuides(step * 3.5, zoom)
      expect(guides.map((g) => g.page)).toEqual([2, 3, 4])
      guides.forEach((g, i) => expect(g.top).toBeCloseTo(step * (i + 1)))
    }
  })

  it('shows none on a page that fits one sheet, and none on the bottom edge', () => {
    expect(computeSheetGuides(900, 100)).toEqual([])
    expect(computeSheetGuides(A4_HEIGHT_PX * 2, 100).map((g) => g.page)).toEqual([2])
    expect(computeSheetGuides(Number.NaN, 100)).toEqual([])
  })

  it('keeps binder holes inside the sheet and symmetric', () => {
    const holes = binderHoleOffsets()
    const first = holes[0] ?? 0
    const last = holes.at(-1) ?? 0
    expect(first).toBeGreaterThan(20)
    expect(first).toBeCloseTo(A4_HEIGHT_PX - last)
  })
})
