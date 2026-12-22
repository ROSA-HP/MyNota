import { describe, expect, it } from 'vitest'
import { computeHeaderSlots } from '@/features/pages/headerCollapse'
import {
  OUTLINE_AUTO_COLLAPSE_PX,
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  clampSidebarWidth,
  defaultOutlineCollapsed,
  defaultToolbarDock,
} from '@/features/pages/layoutPrefs'
import { nextDefaultTitle } from '@/features/pages/defaultNames'
import { TRASH_RETENTION_DAYS, daysUntilPurge, isExpiredDeleted } from '@/features/pages/trashRules'
import {
  A4_HEIGHT_PX,
  DENSITY_LINE_STEPS,
  computeFitPageZoom,
  computeFitWidthZoom,
  computeZoomCenteredScroll,
  resolveLineStep,
} from '@/features/pages/notebook/settings'

describe('V2 Pages UX pure helpers', () => {
  it('collapses PageHeader slots in priority order as width narrows', () => {
    const wide = computeHeaderSlots({
      availableWidth: 900,
      hasStudy: true,
      hasViewers: true,
      hasLink: true,
    })
    expect(wide).toEqual({
      showViewers: true,
      showStudyText: true,
      showStudyChip: true,
      showStyleText: true,
      showLinkChip: true,
    })

    const medium = computeHeaderSlots({
      availableWidth: 500,
      hasStudy: true,
      hasViewers: true,
      hasLink: true,
    })
    expect(medium.showLinkChip).toBe(false)
    expect(medium.showViewers).toBe(false)
    expect(medium.showStudyText).toBe(false)
    expect(medium.showStudyChip).toBe(true)
    expect(medium.showStyleText).toBe(true)

    const narrow = computeHeaderSlots({
      availableWidth: 300,
      hasStudy: true,
      hasViewers: true,
      hasLink: true,
    })
    expect(narrow.showStudyChip).toBe(false)
    expect(narrow.showStyleText).toBe(false)
  })

  it('clamps sidebar width and computes responsive defaults', () => {
    expect(clampSidebarWidth(120)).toBe(SIDEBAR_WIDTH_MIN)
    expect(clampSidebarWidth(900)).toBe(SIDEBAR_WIDTH_MAX)
    expect(clampSidebarWidth(320.4)).toBe(320)
    expect(clampSidebarWidth(Number.NaN)).toBe(SIDEBAR_WIDTH_DEFAULT)

    expect(defaultOutlineCollapsed(OUTLINE_AUTO_COLLAPSE_PX - 1)).toBe(true)
    expect(defaultOutlineCollapsed(OUTLINE_AUTO_COLLAPSE_PX)).toBe(false)

    expect(defaultToolbarDock(true)).toBe('bottom')
    expect(defaultToolbarDock(false)).toBe('top')
  })

  it('generates unique sequential default titles case-insensitively', () => {
    expect(nextDefaultTitle([], 'Untitled')).toBe('Untitled')
    expect(nextDefaultTitle(['Untitled'], 'Untitled')).toBe('Untitled 2')
    expect(nextDefaultTitle(['untitled', 'Untitled 2', 'Untitled 4'], 'Untitled')).toBe(
      'Untitled 3',
    )
    expect(nextDefaultTitle(['Sketch', 'Sketch 2'], 'Sketch')).toBe('Sketch 3')
  })

  it('enforces 30-day trash retention rules', () => {
    const now = Date.parse('2026-12-23T12:00:00.000Z')
    const dayMs = 86_400_000
    expect(isExpiredDeleted(null, now)).toBe(false)
    expect(isExpiredDeleted(new Date(now - (TRASH_RETENTION_DAYS - 1) * dayMs).toISOString(), now)).toBe(
      false,
    )
    expect(isExpiredDeleted(new Date(now - TRASH_RETENTION_DAYS * dayMs).toISOString(), now)).toBe(
      true,
    )
    expect(daysUntilPurge(new Date(now - 5 * dayMs).toISOString(), now)).toBe(25)
    expect(daysUntilPurge(new Date(now - 45 * dayMs).toISOString(), now)).toBe(0)
  })

  it('resolves density line step while preserving legacy explicit lineStep', () => {
    expect(resolveLineStep({ density: 'compact' })).toBe(DENSITY_LINE_STEPS.compact)
    expect(resolveLineStep({ density: 'normal' })).toBe(DENSITY_LINE_STEPS.normal)
    expect(resolveLineStep({ density: 'relaxed' })).toBe(DENSITY_LINE_STEPS.relaxed)
    expect(resolveLineStep({ density: 'compact', lineStep: 42 })).toBe(42)
    expect(resolveLineStep({ density: 'normal', lineStep: 10 })).toBe(20)
    expect(resolveLineStep({ density: 'normal', lineStep: 90 })).toBe(56)
  })

  it('computes fit-width, fit-page, and zoom-centered scroll positions', () => {
    expect(computeFitWidthZoom(1000, 794, 48)).toBe(120)
    expect(computeFitWidthZoom(400, 794, 48)).toBe(50)
    expect(computeFitPageZoom(1200, 900, 794, A4_HEIGHT_PX, 48)).toBe(80)

    const scrolled = computeZoomCenteredScroll({
      scrollTop: 400,
      scrollLeft: 0,
      viewportHeight: 800,
      viewportWidth: 1000,
      prevZoom: 100,
      nextZoom: 200,
    })
    // Center Y = 800 -> scaled 1600 -> scrollTop = 1600 - 400 = 1200
    expect(scrolled.scrollTop).toBe(1200)
    expect(scrolled.scrollLeft).toBe(500)
  })
})
