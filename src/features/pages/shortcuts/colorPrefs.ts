/**
 * Local storage persistence helpers for last-used and recent text inks & highlight colors,
 * plus custom hex validation, WCAG contrast ratio calculation, and dark-mode lightening.
 */

import {
  HIGHLIGHT_COLORS,
  type HighlightColor,
  type HighlightStyle,
  type TextInkToken,
} from '../editor/tokens'

export interface LastColorState {
  kind: 'text' | 'highlight'
  value: string
  style?: HighlightStyle
}

const LAST_TEXT_KEY = 'mynota.notes.lastTextColor'
const LAST_HL_KEY = 'mynota.notes.lastHighlight'
const LAST_USED_KEY = 'mynota.notes.lastColorAction'
const RECENT_COLORS_KEY = 'mynota.notes.recentColors'
const MAX_RECENTS = 6

/** Ordered list of 8 text ink tokens mapped to Alt+1..Alt+8 (Alt+0 resets to default). */
export const TEXT_INK_SHORTCUT_ORDER: readonly string[] = [
  'ink-red',
  'ink-blue',
  'ink-green',
  'ink-purple',
  'ink-teal',
  'ink-orange',
  'ink-grey',
  'ink-accent',
]

/** Ordered list of 8 highlight colours mapped to Alt+Shift+1..8 (Alt+Shift+0 removes highlight). */
export const HIGHLIGHT_SHORTCUT_ORDER: readonly HighlightColor[] = HIGHLIGHT_COLORS.map((c) => c.token)

export function isValidHexColor(raw: string): boolean {
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw.trim())
}

export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim()
  if (!isValidHexColor(trimmed)) return null
  if (trimmed.length === 4) {
    const r = trimmed[1]
    const g = trimmed[2]
    const b = trimmed[3]
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  return trimmed.toLowerCase()
}

function hexToRgb(hex: string): [number, number, number] | null {
  const norm = normalizeHexColor(hex)
  if (!norm) return null
  const r = parseInt(norm.slice(1, 3), 16)
  const g = parseInt(norm.slice(3, 5), 16)
  const b = parseInt(norm.slice(5, 7), 16)
  return [r, g, b]
}

function linearize(channel: number): number {
  const s = channel / 255
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex)
  if (!rgb) return 0
  return 0.2126 * linearize(rgb[0]) + 0.7152 * linearize(rgb[1]) + 0.0722 * linearize(rgb[2])
}

/** WCAG contrast ratio between two hex colors (1..21). */
export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex)
  const l2 = relativeLuminance(bgHex)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * Lightens a dark custom hex color automatically for dark-mode papers so it remains readable.
 * Rule: if luminance < 0.28, mix linearly toward #f4f7f5 by 45%.
 */
export function lightenForDarkMode(hex: string): string {
  const rgb = hexToRgb(hex)
  if (!rgb) return hex
  if (relativeLuminance(hex) >= 0.28) return normalizeHexColor(hex) ?? hex
  const mix = (c: number, target: number) => Math.round(c + (target - c) * 0.45)
  const toHex = (c: number) => Math.min(255, Math.max(0, c)).toString(16).padStart(2, '0')
  return `#${toHex(mix(rgb[0], 0xf4))}${toHex(mix(rgb[1], 0xf7))}${toHex(mix(rgb[2], 0xf5))}`
}

function safeRead(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}

function safeWrite(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {
    // ignore storage quota errors
  }
}

export function getLastTextColor(): string {
  return safeRead(LAST_TEXT_KEY) || 'ink-red'
}

export function setLastTextColor(color: string): void {
  safeWrite(LAST_TEXT_KEY, color)
  safeWrite(LAST_USED_KEY, JSON.stringify({ kind: 'text', value: color } satisfies LastColorState))
  if (color && color !== 'default') pushRecentColor({ kind: 'text', value: color })
}

export function getLastHighlight(): { color: string; style: HighlightStyle } {
  try {
    const raw = safeRead(LAST_HL_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { color?: string; style?: HighlightStyle }
      if (parsed.color) {
        return {
          color: parsed.color,
          style: parsed.style ?? 'marker',
        }
      }
    }
  } catch {
    // ignore
  }
  return { color: 'palette', style: 'marker' }
}

export function setLastHighlight(color: string, style: HighlightStyle = 'marker'): void {
  safeWrite(LAST_HL_KEY, JSON.stringify({ color, style }))
  safeWrite(LAST_USED_KEY, JSON.stringify({ kind: 'highlight', value: color, style } satisfies LastColorState))
  pushRecentColor({ kind: 'highlight', value: color, style })
}

export function getLastColorAction(): LastColorState {
  try {
    const raw = safeRead(LAST_USED_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as LastColorState
      if (parsed.kind === 'text' || parsed.kind === 'highlight') return parsed
    }
  } catch {
    // ignore
  }
  return { kind: 'highlight', value: 'palette', style: 'marker' }
}

export function getRecentColors(): LastColorState[] {
  try {
    const raw = safeRead(RECENT_COLORS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.slice(0, MAX_RECENTS) as LastColorState[]
  } catch {
    return []
  }
}

export function pushRecentColor(entry: LastColorState): void {
  const prev = getRecentColors().filter(
    (item) => !(item.kind === entry.kind && item.value === entry.value),
  )
  const next = [entry, ...prev].slice(0, MAX_RECENTS)
  safeWrite(RECENT_COLORS_KEY, JSON.stringify(next))
}

/** Valid CSS color preview for any text ink token or custom hex. */
export function resolveTextInkCss(ink: string | null | undefined): string {
  if (!ink || ink === 'default') return 'var(--nb-ink, #121c1b)'
  if (ink === 'ink-accent') return 'var(--nb-a, #0f766e)'
  if (isValidHexColor(ink)) return ink
  return `var(--${ink as TextInkToken}, var(--nb-ink, #121c1b))`
}

/** Valid CSS color preview for any highlight token or custom hex. */
export function resolveHighlightCss(color: string | null | undefined): string {
  if (!color || color === 'palette') return 'var(--nb-hl, #fde68a)'
  if (isValidHexColor(color)) return color
  return `var(--ch-${color}, var(--nb-hl, #fde68a))`
}
