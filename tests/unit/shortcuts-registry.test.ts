import { describe, expect, it } from 'vitest'
import {
  SHORTCUT_REGISTRY,
  bindingFromKeyboardEvent,
  detectShortcutConflicts,
  exportShortcutOverridesJson,
  formatBinding,
  getBrowserReservedWarning,
  importShortcutOverridesJson,
  matchesBindingEvent,
} from '@/features/pages/shortcuts/registry'
import { filterFormatCommands } from '@/features/pages/shortcuts/FormatCommandBar'

describe('shortcuts registry', () => {
  it('matches event.code regardless of Arabic, German, or macOS Option output', () => {
    // Arabic keyboard layout pressing Ctrl+Shift+E (key='َ', code='KeyE')
    expect(
      matchesBindingEvent(
        { code: 'KeyE', key: 'َ', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true },
        'Mod+Shift+E',
        false,
      ),
    ).toBe(true)

    // macOS Option+2 producing ™ (key='™', code='Digit2')
    expect(
      matchesBindingEvent(
        { code: 'Digit2', key: '™', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false },
        'Alt+2',
        true,
      ),
    ).toBe(true)

    // German layout pressing Cmd+Shift+. (key=':', code='Period')
    expect(
      matchesBindingEvent(
        { code: 'Period', key: ':', ctrlKey: false, metaKey: true, altKey: false, shiftKey: true },
        'Mod+Shift+.',
        true,
      ),
    ).toBe(true)

    // Wrong modifier does not match
    expect(
      matchesBindingEvent(
        { code: 'KeyB', key: 'b', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false },
        'Mod+B',
        false,
      ),
    ).toBe(false)
  })

  it('captures canonical bindings from physical keyboard events', () => {
    expect(
      bindingFromKeyboardEvent({
        code: 'KeyJ',
        key: 'ت',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: true,
      }),
    ).toBe('Mod+Shift+J')

    expect(
      bindingFromKeyboardEvent({
        code: 'ShiftLeft',
        key: 'Shift',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: true,
      }),
    ).toBeNull()
  })

  it('formats bindings for macOS glyphs and Windows/Linux labels', () => {
    expect(formatBinding('Mod+Shift+E', true)).toContain('⌘')
    expect(formatBinding('Mod+Shift+E', true)).toContain('⇧')
    expect(formatBinding('Mod+Alt+2', true)).toContain('⌥')
    expect(formatBinding('Mod+Shift+E', false)).toContain('Ctrl')
    expect(formatBinding('Mod+Shift+E', false)).toContain('Shift')
    expect(formatBinding('', false)).toBe('')
  })

  it('detects conflicts and flags browser-reserved shortcuts', () => {
    const conflicts = detectShortcutConflicts({ 'text.italic': 'Mod+B' }, false)
    const modB = conflicts.get('Mod+B') ?? []
    expect(modB).toContain('text.bold')
    expect(modB).toContain('text.italic')

    expect(getBrowserReservedWarning('Mod+T')).toBe('hard')
    expect(getBrowserReservedWarning('Mod+W')).toBe('hard')
    expect(getBrowserReservedWarning('Mod+D')).toBe('soft')
    expect(getBrowserReservedWarning('Alt+2')).toBeNull()
  })

  it('exports and imports shortcut override JSON safely', () => {
    const overrides = { 'align.center': 'Mod+Alt+E', 'color.text.1': 'Alt+Shift+R' }
    const json = exportShortcutOverridesJson(overrides)
    expect(importShortcutOverridesJson(json)).toEqual(overrides)
    expect(importShortcutOverridesJson('not json')).toBeNull()
    expect(importShortcutOverridesJson('[]')).toBeNull()
  })

  it('has unique IDs across the registry and avoids Mod+0 zoom reset clash', () => {
    const ids = SHORTCUT_REGISTRY.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
    const usesBareModZero = SHORTCUT_REGISTRY.some(
      (d) => d.defaults.win === 'Mod+0' || d.defaults.mac === 'Mod+0',
    )
    expect(usesBareModZero).toBe(false)
  })

  it('filters FormatCommandBar commands across EN, AR, and DE keywords', () => {
    const t = (key: string) => key
    const enHits = filterFormatCommands('red', t)
    expect(enHits.some((d) => d.id === 'color.text.1')).toBe(true)

    const arHits = filterFormatCommands('أحمر', t)
    expect(arHits.some((d) => d.id === 'color.text.1')).toBe(true)

    const deHits = filterFormatCommands('Blocksatz', t)
    expect(deHits.some((d) => d.id === 'align.justify')).toBe(true)

    const recent = filterFormatCommands('', t, ['align.justify'])
    expect(recent[0]?.id).toBe('align.justify')
  })
})
