import type { CardRow } from '@/lib/database.types'

/** A piece of card text: plain, a cloze gap, or a formula (LaTeX, typeset with KaTeX). */
export type Part =
  | { kind: 'text'; text: string }
  | { kind: 'gap'; text: string }
  | { kind: 'formula'; latex: string }
  /** A picture with one hidden part (V2 Prompt 15). The covers themselves are read from the page. */
  | { kind: 'image'; mediaId: string; picture: string; hide: string; mode: 'one' | 'all'; open: boolean }

export interface Faces {
  front: Part[]
  back: Part[]
  /** For cloze cards: the whole sentence with the gaps filled in (shown on the answer side). */
  filled?: Part[]
  reversed: boolean
}

const ID = '[0-9a-f-]{36}'
const IMAGE = new RegExp(`\\[\\[img:(${ID})\\|at=([\\w-]{1,64})\\|hide=(${ID})\\|mode=(one|all)(\\|open)?\\]\\]`)

export function imageToken(p: Omit<Extract<Part, { kind: 'image' }>, 'kind'>): string {
  return `[[img:${p.mediaId}|at=${p.picture}|hide=${p.hide}|mode=${p.mode}${p.open ? '|open' : ''}]]`
}

/** Card text for lists, search and exports, where a picture cannot be drawn. */
export function withoutImages(text: string, name: string): string {
  return text.replace(new RegExp(IMAGE, 'g'), name).trim()
}

/** One line of text for a list of cards. */
export function partsToText(parts: readonly Part[], imageName: string): string {
  return parts
    .map((p) => (p.kind === 'formula' ? p.latex : p.kind === 'image' ? `${imageName} ` : p.text))
    .join('')
    .trim()
}

const FORMULA = /^\$([\s\S]+)\$$/
const INLINE_FORMULA = /\$([^\n$]+?)\$/g

function splitInlineFormulas(text: string): Part[] {
  if (!text) return []
  const trimmed = text.trim()
  const whole = FORMULA.exec(trimmed)
  if (whole?.[1] && !whole[1].includes('$')) {
    return [{ kind: 'formula', latex: whole[1].trim() }]
  }
  const out: Part[] = []
  let last = 0
  for (const m of text.matchAll(INLINE_FORMULA)) {
    const idx = m.index ?? 0
    const latex = (m[1] ?? '').trim()
    if (!latex) continue
    if (idx > last) out.push({ kind: 'text', text: text.slice(last, idx) })
    out.push({ kind: 'formula', latex })
    last = idx + m[0].length
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) })
  return out.length > 0 ? out : [{ kind: 'text', text }]
}

function plain(text: string): Part[] {
  const m = IMAGE.exec(text)
  if (!m) return splitInlineFormulas(text)
  const [token, mediaId = '', picture = '', hide = '', mode, open] = m
  const rest = `${text.slice(0, m.index)}${text.slice(m.index + token.length)}`.trim()
  return [
    { kind: 'image', mediaId, picture, hide, mode: mode === 'all' ? 'all' : 'one', open: Boolean(open) },
    ...splitInlineFormulas(rest),
  ]
}

/** Splits "Osmosis moves {{water}} across" into text, inline formula, and gap parts. */
export function clozeParts(text: string): Part[] {
  const out: Part[] = []
  let last = 0
  for (const m of text.matchAll(/\{\{(.+?)\}\}/g)) {
    const idx = m.index ?? 0
    if (idx > last) out.push(...splitInlineFormulas(text.slice(last, idx)))
    out.push({ kind: 'gap', text: (m[1] ?? '').split('::')[0] ?? '' })
    last = idx + m[0].length
  }
  if (last < text.length) out.push(...splitInlineFormulas(text.slice(last)))
  return out
}

/**
 * What the two sides show. Reversed and vocabulary cards switch direction every other review,
 * so both directions get practised with one schedule.
 */
export function cardFaces(card: Pick<CardRow, 'type' | 'front' | 'back'>, reps = 0): Faces {
  if (card.type === 'cloze') {
    const parts = clozeParts(card.front)
    return {
      front: parts,
      back: card.back ? plain(card.back) : [],
      filled: parts,
      reversed: false,
    }
  }
  const reversed = (card.type === 'reversed' || card.type === 'vocab') && reps % 2 === 1
  return reversed
    ? { front: plain(card.back), back: plain(card.front), reversed }
    : { front: plain(card.front), back: plain(card.back), reversed }
}
