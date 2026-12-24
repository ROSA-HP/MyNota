import type { PageJsonContent } from '@/lib/database.types'

import type { Piece } from './verify'
import type { Emphasis, Segment } from './types'
import { findQuote } from './verify'

/** Copied text with the marks of each character, before it becomes Tiptap nodes. */
export interface Rich {
  text: string
  /** One entry per UTF-16 unit: the marks as a stable string, "" for none. */
  marks: string[]
}

/** Replaces a stretch when the nodes are made: by other text, or by an equation. */
export interface Edit {
  from: number
  to: number
  text?: string
  node?: PageJsonContent
}

type Mark = NonNullable<PageJsonContent['marks']>[number]

const rgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Middle tones of the app's own colours, to find the nearest one to a colour of the source. */
const HL: Record<string, string> = {
  yellow: '#fde047', coral: '#fb7185', sky: '#7dd3fc', mint: '#6ee7b7', lavender: '#c4b5fd',
  pink: '#f9a8d4', orange: '#fdba74', lime: '#bef264',
}
const INK: Record<string, string> = {
  'ink-red': '#dc2626', 'ink-blue': '#2563eb', 'ink-green': '#16a34a', 'ink-purple': '#9333ea',
  'ink-teal': '#0d9488', 'ink-orange': '#ea580c', 'ink-grey': '#6b7280',
}

function hue([r, g, b]: [number, number, number]): number {
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (!d) return -1
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return h * 60
}

function nearest(hex: string, table: Record<string, string>, fallback: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return fallback
  const h = hue(rgb(hex))
  if (h < 0) return fallback
  let best = fallback
  let bestD = 1e9
  for (const [token, sample] of Object.entries(table)) {
    const sampleHue = hue(rgb(sample))
    if (token === 'ink-grey') continue
    const a = Math.abs(h - sampleHue)
    const d = Math.min(a, 360 - a)
    if (d < bestD) [best, bestD] = [token, d]
  }
  return best
}

export const nearestHighlight = (hex: string | undefined, fallback = 'yellow') =>
  hex ? nearest(hex, HL, fallback) : fallback
export const nearestInk = (hex: string) => nearest(hex, INK, 'ink-red')

const MARK_OF: Record<string, (color: string) => Mark> = {
  bold: () => ({ type: 'bold' }),
  italic: () => ({ type: 'italic' }),
  underline: () => ({ type: 'underline' }),
  highlight: (color) => ({ type: 'highlight', attrs: { color } }),
  color: (ink) => ({ type: 'textColor', attrs: { ink } }),
}
const keyOf = (e: Emphasis) =>
  `${e.style}:${e.style === 'highlight' ? nearestHighlight(e.color) : e.style === 'color' ? (e.color ? nearestInk(e.color) : 'ink-red') : ''}`

export function addMark(rich: Rich, from: number, to: number, key: string): void {
  const style = key.slice(0, key.indexOf(':'))
  for (let i = from; i < to; i += 1) {
    const have = (rich.marks[i] ?? '').split('|').filter(Boolean)
    if (have.some((k) => k.startsWith(`${style}:`))) continue
    rich.marks[i] = [...have, key].sort().join('|')
  }
}

/** The words of a segment with its emphasis (every occurrence is the first one of that text). */
function segmentRich(seg: Segment): Rich {
  const rich: Rich = { text: seg.text, marks: Array.from({ length: seg.text.length }, () => '') }
  for (const e of seg.emphasis) {
    const at = e.q ? findQuote(seg.text, e.q) : null
    if (at) addMark(rich, at[0], at[1], keyOf(e))
  }
  return rich
}

/** Copies the pieces one after another; pieces that do not touch get a space between them. */
export function richOf(pieces: readonly Piece[], byN: ReadonlyMap<number, Segment>): Rich {
  const out: Rich = { text: '', marks: [] }
  let last: Piece | null = null
  for (const p of pieces) {
    const seg = byN.get(p.s)
    if (!seg) continue
    const rich = segmentRich(seg)
    let { from, to } = p
    while (from < to && /\s/.test(seg.text[from] ?? '')) from += 1
    while (to > from && /\s/.test(seg.text[to - 1] ?? '')) to -= 1
    if (from === to) continue
    if (out.text && !(last && last.s === p.s && last.to === p.from && from === p.from)) {
      out.text += ' '
      out.marks.push('')
    }
    out.text += rich.text.slice(from, to)
    out.marks.push(...rich.marks.slice(from, to))
    last = p
  }
  return out
}

export const sliceRich = (r: Rich, from: number, to = r.text.length): Rich => ({
  text: r.text.slice(from, to),
  marks: r.marks.slice(from, to),
})

export function trimRich(r: Rich): Rich {
  const start = r.text.length - r.text.trimStart().length
  return sliceRich(r, start, start + r.text.trim().length)
}

const marksOf = (key: string): Mark[] =>
  key
    .split('|')
    .filter(Boolean)
    .flatMap((k) => {
      const [style = '', color = ''] = k.split(':')
      return MARK_OF[style]?.(color) ?? []
    })

const textNode = (text: string, key: string): PageJsonContent => {
  const marks = marksOf(key)
  return marks.length ? { type: 'text', text, marks } : { type: 'text', text }
}

/** Inline nodes of the text, with the edits applied. Edits must not overlap. */
export function inlineNodes(rich: Rich, edits: readonly Edit[] = []): PageJsonContent[] {
  const out: PageJsonContent[] = []
  const add = (node: PageJsonContent) => {
    const prev = out.at(-1)
    if (node.type === 'text' && prev?.type === 'text' && JSON.stringify(prev.marks) === JSON.stringify(node.marks))
      out[out.length - 1] = { ...prev, text: `${prev.text ?? ''}${node.text ?? ''}` }
    else out.push(node)
  }
  const plain = (from: number, to: number) => {
    let i = from
    while (i < to) {
      const key = rich.marks[i] ?? ''
      let j = i + 1
      while (j < to && (rich.marks[j] ?? '') === key) j += 1
      add(textNode(rich.text.slice(i, j), key))
      i = j
    }
  }
  let at = 0
  for (const e of [...edits].sort((a, b) => a.from - b.from || a.to - b.to)) {
    plain(at, Math.max(at, e.from))
    if (e.node) add(e.node)
    else if (e.text) add(textNode(e.text, ''))
    at = Math.max(at, e.to)
  }
  plain(at, rich.text.length)
  return out
}
