import type { ChapterColor } from '@/lib/database.types'

export const HIGHLIGHT_COLORS: ReadonlyArray<{ token: ChapterColor; cssVar: string }> = [
  { token: 'yellow', cssVar: 'var(--ch-yellow)' },
  { token: 'coral', cssVar: 'var(--ch-coral)' },
  { token: 'sky', cssVar: 'var(--ch-sky)' },
  { token: 'mint', cssVar: 'var(--ch-mint)' },
  { token: 'lavender', cssVar: 'var(--ch-lavender)' },
  { token: 'pink', cssVar: 'var(--ch-pink)' },
  { token: 'orange', cssVar: 'var(--ch-orange)' },
  { token: 'lime', cssVar: 'var(--ch-lime)' },
]

export const HIGHLIGHT_STYLES = ['marker', 'underline', 'wavy', 'box'] as const
export type HighlightStyle = (typeof HIGHLIGHT_STYLES)[number]
export type HighlightColor = 'palette' | ChapterColor

export type TextInkToken =
  | 'default'
  | 'ink-red'
  | 'ink-blue'
  | 'ink-green'
  | 'ink-purple'
  | 'ink-teal'
  | 'ink-orange'
  | 'ink-grey'

export const TEXT_INKS: ReadonlyArray<{ token: TextInkToken; cssVar: string }> = [
  { token: 'default', cssVar: 'var(--ink)' },
  { token: 'ink-red', cssVar: 'var(--ink-red)' },
  { token: 'ink-blue', cssVar: 'var(--ink-blue)' },
  { token: 'ink-green', cssVar: 'var(--ink-green)' },
  { token: 'ink-purple', cssVar: 'var(--ink-purple)' },
  { token: 'ink-teal', cssVar: 'var(--ink-teal)' },
  { token: 'ink-orange', cssVar: 'var(--ink-orange)' },
  { token: 'ink-grey', cssVar: 'var(--ink-grey)' },
]

const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g
const TATWEEL = /ـ/g

/**
 * Arabic-aware lowercase tag normalization (removes diacritics/tatweel, keeps readable letters).
 */
export function normalizeTagName(raw: string): string {
  return raw
    .replace(/^#+/, '')
    .replace(ARABIC_MARKS, '')
    .replace(TATWEEL, '')
    .replace(/[.,;:!?()[\]{}"'«»]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .slice(0, 60)
}

/** Deterministic chapter color token from tag name hash. */
export function tagColorForName(name: string): ChapterColor {
  const norm = normalizeTagName(name)
  let hash = 2166136261
  for (let i = 0; i < norm.length; i++) {
    hash ^= norm.charCodeAt(i)
    hash = Math.imul(hash, 16777619) >>> 0
  }
  const idx = hash % HIGHLIGHT_COLORS.length
  return HIGHLIGHT_COLORS[idx]?.token ?? 'yellow'
}
