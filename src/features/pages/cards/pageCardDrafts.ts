import type { CardRow, CardType, PageJsonContent } from '@/lib/database.types'
import { readingOrder } from '../board/boardGeometry'
import { boardJsonCards, boardJsonItems } from '../board/boardSnapshot'
import { extrasFromJson } from '../media/imgxDoc'
import { labelsUnder } from '../media/imageGeometry'
import { imageToken } from '@/features/study/cardFace'

export const MAX_PAGE_CARDS = 300

export interface PageCardDraft {
  page_id: string
  anchor: string | null
  type: CardType
  front: string
  back: string
  languages: string[]
  origin: 'auto'
  source_key: string
  suspended: boolean
}

export interface PageCardsDiff {
  insert: PageCardDraft[]
  update: Array<{
    id: string
    patch: Pick<CardRow, 'type' | 'front' | 'back' | 'anchor' | 'languages'> & { source_key?: string }
  }>
  suspend: string[]
}

const ARABIC_RE = /[\u0600-\u06FF]/
const LATIN_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/
const GERMAN_RE = /[äöüßÄÖÜ]/

function detectLanguages(text: string): string[] {
  const langs: string[] = []
  if (ARABIC_RE.test(text)) langs.push('ar')
  if (GERMAN_RE.test(text)) langs.push('de')
  if (LATIN_RE.test(text) && !langs.includes('de')) langs.push('en')
  return langs
}

function uidOf(node: PageJsonContent | undefined, fallback: string): string {
  const u = typeof node?.attrs?.uid === 'string' && node.attrs.uid.trim() ? node.attrs.uid.trim() : ''
  return u || fallback
}

export function inlineWithMath(node: PageJsonContent | undefined): string {
  if (!node) return ''
  if (node.type === 'hardBreak') return ' '
  if (node.type === 'mathInline') {
    const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex.trim() : ''
    return latex ? `$${latex}$` : ''
  }
  if (node.type === 'mathBlock') {
    const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex.trim() : ''
    return latex ? `$${latex}$` : ''
  }
  if (node.type === 'ref') {
    return typeof node.attrs?.label === 'string' ? node.attrs.label : ''
  }
  if (node.type === 'tag') {
    return typeof node.attrs?.name === 'string' ? `#${node.attrs.name}` : ''
  }
  if (node.type === 'date') {
    return typeof node.attrs?.iso === 'string' ? node.attrs.iso : ''
  }
  if (typeof node.text === 'string') return node.text
  if (!Array.isArray(node.content)) return ''
  return node.content.map(inlineWithMath).join('')
}

const GAP = /\{\{([^{}]+)\}\}/g

export interface CardGap {
  /** Stays the same while the words in the gap do, wherever they move in the line. */
  id: string
  text: string
  start: number
  end: number
}

/** The gaps of a line. Each makes a card of its own. */
export function clozeGaps(text: string): CardGap[] {
  const used = new Map<string, number>()
  return [...text.matchAll(GAP)].map((m) => {
    const words = m[1] ?? ''
    const answer = (words.split('::')[0] ?? '').trim().toLowerCase()
    // djb2: short, and the same on every device.
    let h = 5381
    for (const c of answer) h = (h * 33 + (c.codePointAt(0) ?? 0)) >>> 0
    const nth = used.get(answer) ?? 0
    used.set(answer, nth + 1)
    return { id: `${h.toString(36)}${nth ? `-${nth}` : ''}`, text: words, start: m.index, end: m.index + m[0].length }
  })
}

/** The line with only this gap hidden, or with none: the other gaps show their words. */
export function withOnlyGap(text: string, id: string | null): string {
  let out = ''
  let last = 0
  for (const g of clozeGaps(text)) {
    out += text.slice(last, g.start) + (g.id === id ? text.slice(g.start, g.end) : (g.text.split('::')[0] ?? ''))
    last = g.end
  }
  return out + text.slice(last)
}

/**
 * Finds the first top-level flashcard marker (`>>`, `==`, `::`, `<>`, `<<`, `;;`, optionally
 * followed by `-` to indicate suspended) OUTSIDE any `{{ ... }}` cloze gap and `$ ... $` math.
 */
export function splitCardMarker(
  raw: string,
): { marker: '>>' | '==' | '::' | '<>' | '<<' | ';;'; suspended: boolean; front: string; back: string } | null {
  let inCloze = false
  let inMath = false
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    const next = raw[i + 1]
    if (!inCloze && ch === '$') {
      inMath = !inMath
      continue
    }
    if (!inMath && ch === '{' && next === '{') {
      inCloze = true
      i += 1
      continue
    }
    if (inCloze && ch === '}' && next === '}') {
      inCloze = false
      i += 1
      continue
    }
    if (inCloze || inMath) continue

    const pair = `${ch}${next ?? ''}`
    if (
      pair === '>>' ||
      pair === '==' ||
      pair === '::' ||
      pair === '<>' ||
      pair === '<<' ||
      pair === ';;'
    ) {
      const suspended = raw[i + 2] === '-'
      const backStart = i + (suspended ? 3 : 2)
      const front = raw.slice(0, i).trim()
      const back = raw.slice(backStart).trim()
      if (!front) continue
      return {
        marker: pair,
        suspended,
        front,
        back,
      }
    }
  }
  return null
}

function clampFront(s: string): string {
  return s.trim().slice(0, 1000)
}

function clampBack(s: string): string {
  return s.trim().slice(0, 2000)
}

function safeSourceKey(key: string): string {
  return key.slice(0, 80)
}

/** The own text of a list item, without what is nested in it. */
function firstLine(item: PageJsonContent): string[] {
  const para = item.content?.find((n) => n.type === 'paragraph' || n.type === 'heading')
  const text = para ? inlineWithMath(para).trim() : ''
  return text ? [text] : []
}

function extractChildrenLines(listItem: PageJsonContent): string[] {
  const lines: string[] = []
  const kids = Array.isArray(listItem.content) ? listItem.content : []
  for (const child of kids) {
    if (child.type === 'bulletList' || child.type === 'orderedList' || child.type === 'taskList') {
      const subItems = Array.isArray(child.content) ? child.content : []
      lines.push(...subItems.flatMap(firstLine))
    }
  }
  return lines
}

function cellText(cell: PageJsonContent | undefined): string {
  if (!cell || !Array.isArray(cell.content)) return ''
  return cell.content
    .map((n) => inlineWithMath(n).trim())
    .filter(Boolean)
    .join(' ')
    .trim()
}

/**
 * Pure parser: converts a Tiptap/ProseMirror page JSON document into stable flashcard drafts.
 * Supports:
 * - `>>` / `==` (basic one-way)
 * - `::` / `<>` (reversed)
 * - `<<` (reversed back-to-front)
 * - `;;` (descriptor using parent bullet/heading context)
 * - `{{gap}}` / `{{answer::hint}}` (cloze; ignores `::` inside `{{ }}`): one card per gap,
 *   `pg:<uid>:cz:<gapId>`, also in a line that has a marker
 * - `>>-` (suspended marker variant)
 * - parent bullet with child bullets
 * - whole-side & inline `$latex$` equations + equation block partial gap (`\square`)
 * - pictures with covers (`pg:<imageUid>:io:<coverId>`)
 * - tables with `attrs.cards === 'rowKey'` (`tb:<rowUid>:<colIndex>`)
 */
export function pageCardDrafts(
  doc: PageJsonContent | null | undefined,
  pageId: string,
  /** `board_json` of a Board page: its text cards make flashcards like the main text. */
  boardJson?: unknown,
): PageCardDraft[] {
  const boardCards = readingOrder(boardJsonCards(boardJson))
  const imgx = (boardJson as { imgx?: unknown } | null | undefined)?.imgx
  if (!pageId || (!Array.isArray(doc?.content) && !boardJson)) return []
  const out: PageCardDraft[] = []
  const seenKeys = new Set<string>()
  let synthIdx = 0

  const push = (draft: Omit<PageCardDraft, 'page_id' | 'origin' | 'languages'>) => {
    if (out.length >= MAX_PAGE_CARDS) return
    const key = safeSourceKey(draft.source_key)
    const front = clampFront(draft.front)
    const back = clampBack(draft.back)
    if (!front || seenKeys.has(key)) return
    seenKeys.add(key)
    out.push({
      page_id: pageId,
      anchor: draft.anchor ? draft.anchor.slice(0, 120) : null,
      type: draft.type,
      front,
      back,
      languages: detectLanguages(`${front} ${back}`),
      origin: 'auto',
      source_key: key,
      suspended: draft.suspended,
    })
  }

  /** One card per cover, when "Make cards from covers" is on for this picture. */
  const pushCovers = (picture: string, mediaId: unknown, caption: unknown) => {
    if (!picture || typeof mediaId !== 'string') return
    const { covers, labels, cards } = extrasFromJson(imgx, picture)
    if (!cards) return
    for (const cover of covers) {
      const under = labelsUnder(labels, [cover])
      const answer = cover.note || labels.filter((l) => under.has(l.id) && l.text).map((l) => l.text).join(', ')
      const part = { mediaId, picture, hide: cover.id, mode: cards }
      const title = typeof caption === 'string' ? caption.trim() : ''
      push({
        anchor: picture,
        type: 'basic',
        front: `${imageToken({ ...part, open: false })} ${title}`,
        back: `${imageToken({ ...part, open: true })} ${answer}`,
        source_key: `pg:${picture}:io:${cover.id}`,
        suspended: false,
      })
    }
  }

  const processLine = (
    node: PageJsonContent,
    rawText: string,
    parentContext: string,
    childLines: string[],
  ) => {
    const text = rawText.replace(/\s+/g, ' ').trim()
    if (!text) return
    synthIdx += 1
    const uid = uidOf(node, `b${synthIdx}`)

    const split = splitCardMarker(text)
    if (split) {
      let front = split.front
      let back = split.back
      if (!back && childLines.length > 0) {
        back = childLines.join('\n')
      }
      if (!back) return

      let kind: string
      let type: CardType
      if (split.marker === '::' || split.marker === '<>') {
        kind = 'rv'
        type = 'reversed'
      } else if (split.marker === '<<') {
        kind = 'rb'
        type = 'basic'
        const tmp = front
        front = back
        back = tmp
      } else if (split.marker === ';;') {
        kind = 'dc'
        type = 'basic'
        if (parentContext) front = `${parentContext} — ${front}`
      } else {
        kind = 'bb'
        type = 'basic'
      }

      push({
        anchor: uid,
        type,
        front: withOnlyGap(front, null),
        back: withOnlyGap(back, null),
        source_key: `pg:${uid}:${kind}`,
        suspended: split.suspended,
      })
    }

    // The marker is no word of the line; on a gap card an arrow stands for it.
    const line = split ? `${split.front} → ${split.back}` : text
    for (const gap of clozeGaps(line)) {
      push({
        anchor: uid,
        type: 'cloze',
        front: withOnlyGap(line, gap.id),
        back: parentContext,
        source_key: `pg:${uid}:cz:${gap.id}`,
        suspended: split?.suspended ?? false,
      })
    }
  }

  const visit = (node: PageJsonContent, contextStack: string[], next?: PageJsonContent) => {
    if (out.length >= MAX_PAGE_CARDS) return
    if (!node || node.type === 'codeBlock' || node.type === 'drawing') return

    if (node.type === 'image') {
      pushCovers(uidOf(node, ''), node.attrs?.mediaId, node.attrs?.caption)
      return
    }

    // Table row-key flashcards (header row provides column labels).
    if (node.type === 'table') {
      if (node.attrs?.cards === 'rowKey' && Array.isArray(node.content) && node.content.length >= 2) {
        const rows = node.content.filter((r) => r.type === 'tableRow')
        if (rows.length >= 2) {
          const headerCells = Array.isArray(rows[0]?.content) ? rows[0].content : []
          const headers = headerCells.map((c, idx) => cellText(c) || `Col ${idx + 1}`)
          for (let r = 1; r < rows.length; r += 1) {
            const row = rows[r]
            if (!row || !Array.isArray(row.content)) continue
            const rowKey = cellText(row.content[0])
            if (!rowKey) continue
            const rowUid = uidOf(row, `r${r}`)
            for (let c = 1; c < row.content.length; c += 1) {
              const val = cellText(row.content[c])
              if (!val) continue
              const colLabel = headers[c] ?? `Col ${c + 1}`
              push({
                anchor: rowUid,
                type: 'basic',
                front: `${rowKey} — ${colLabel}`,
                back: val,
                source_key: `tb:${rowUid}:${c}`,
                suspended: false,
              })
            }
          }
        }
      }
      return
    }

    // Equation block with partial gap (`{{...}}` or `\square`).
    if (node.type === 'mathBlock') {
      const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex.trim() : ''
      if (latex && (latex.includes('{{') || latex.includes('\\square'))) {
        synthIdx += 1
        const uid = uidOf(node, `eq${synthIdx}`)
        const normalized = latex.includes('{{')
          ? latex
          : latex.replace(/\\square/g, '{{?}}')
        const ctx = contextStack[contextStack.length - 1] ?? ''
        push({
          anchor: uid,
          type: 'cloze',
          front: normalized,
          back: ctx,
          source_key: `pg:${uid}:eq`,
          suspended: false,
        })
      }
      return
    }

    if (node.type === 'listItem' || node.type === 'taskItem') {
      const kids = Array.isArray(node.content) ? node.content : []
      const firstPara = kids.find((k) => k.type === 'paragraph' || k.type === 'heading')
      const firstText = firstPara ? inlineWithMath(firstPara).trim() : ''
      const childLines = extractChildrenLines(node)
      if (firstPara && firstText) {
        processLine(firstPara, firstText, contextStack[contextStack.length - 1] ?? '', childLines)
      }
      const nextCtx = firstText
        ? [...contextStack, firstText.replace(/\s*(>>|==|::|<>|<<|;;)-?.*$/, '').trim()].filter(Boolean)
        : contextStack
      for (const child of kids) {
        if (child === firstPara) continue
        visit(child, nextCtx)
      }
      return
    }

    if (node.type === 'heading') {
      // "Parts of a cell >>" asks for the list under it.
      const below = next && /List$/.test(next.type ?? '') ? (next.content ?? []).flatMap(firstLine) : []
      const text = inlineWithMath(node).trim()
      if (text) {
        processLine(node, text, contextStack[contextStack.length - 1] ?? '', below)
        contextStack.push(text.replace(/\s*(>>|==|::|<>|<<|;;)-?.*$/, '').trim())
      }
      return
    }

    if (node.type === 'paragraph' || node.type === 'detailsSummary') {
      processLine(node, inlineWithMath(node), contextStack[contextStack.length - 1] ?? '', [])
      return
    }

    if (Array.isArray(node.content)) {
      const nextCtx = [...contextStack]
      for (const [i, child] of node.content.entries()) {
        visit(child, nextCtx, node.content[i + 1])
      }
    }
  }

  if (doc) visit(doc, [])
  // Every card starts fresh: a heading in one card is no context for another.
  for (const card of boardCards) visit(card.doc, [])
  for (const item of boardJsonItems(boardJson))
    if (item.type === 'image') pushCovers(item.id, item.mediaId, item.caption)
  return out
}

/**
 * Computes a minimal sync diff between freshly parsed page drafts and existing page cards.
 * Rules:
 * - Never recreates or unsuspends cards already suspended by the user.
 * - Marker changes produce a new `source_key` (inserting new card & suspending old card).
 * - Removed lines leave their card suspended (preserving student review history).
 * - A line used to have one card for all its gaps (`pg:<uid>:cz`). The card of the first gap takes
 *   it over, with its review history.
 */
export function diffPageCards(
  drafts: PageCardDraft[],
  existingCards: CardRow[],
): PageCardsDiff {
  const byKey = new Map<string, CardRow>()
  for (const c of existingCards) {
    if (c.source_key && c.origin === 'auto') {
      byKey.set(c.source_key, c)
    }
  }

  const insert: PageCardDraft[] = []
  const update: PageCardsDiff['update'] = []
  const seenDraftKeys = new Set<string>()

  const taken = new Set<string>()

  for (const d of drafts) {
    seenDraftKeys.add(d.source_key)
    const old = /^pg:.+:cz(?=:[\w-]+$)/.exec(d.source_key)?.[0]
    const before = old && !byKey.has(d.source_key) && !taken.has(old) ? byKey.get(old) : undefined
    if (old && before) {
      taken.add(old)
      update.push({
        id: before.id,
        patch: { type: d.type, front: d.front, back: d.back, anchor: d.anchor, languages: d.languages, source_key: d.source_key },
      })
      continue
    }
    const cur = byKey.get(d.source_key)
    if (!cur) {
      insert.push(d)
      continue
    }
    // Never overwrite or unsuspend a card the user already suspended.
    if (cur.suspended) continue

    const changed =
      cur.type !== d.type ||
      cur.front !== d.front ||
      cur.back !== d.back ||
      (cur.anchor ?? null) !== (d.anchor ?? null)
    if (changed) {
      update.push({
        id: cur.id,
        patch: {
          type: d.type,
          front: d.front,
          back: d.back,
          anchor: d.anchor,
          languages: d.languages,
        },
      })
    }
  }

  const suspend: string[] = []
  for (const c of existingCards) {
    if (c.origin === 'auto' && c.source_key && !c.suspended && !seenDraftKeys.has(c.source_key) && !taken.has(c.source_key)) {
      suspend.push(c.id)
    }
  }

  return { insert, update, suspend }
}
