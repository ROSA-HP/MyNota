import type { PageBoardJson, PageJsonContent } from '@/lib/database.types'
import { boardJsonCards } from '../board/boardSnapshot'
import { inlineWithMath, splitCardMarker, withOnlyGap } from './pageCardDrafts'

/** A line as context: without its marker, and only the asking side of a card. */
function asContext(node: PageJsonContent): string {
  const text = inlineWithMath(node).replace(/\s+/g, ' ').trim()
  return withOnlyGap(splitCardMarker(text)?.front ?? text, null)
}

const isText = (n: PageJsonContent) => n.type === 'paragraph' || n.type === 'heading' || n.type === 'detailsSummary'

/** Headings and bullets above a block, from the outside in. Null when it is not on the page. */
export function contextOf(doc: PageJsonContent | null | undefined, uid: string): string[] | null {
  if (!doc || !uid) return null
  let headings: Array<{ level: number; text: string }> = []
  let found: string[] | null = null
  const walk = (node: PageJsonContent, above: readonly string[]): boolean => {
    if (node.attrs?.uid === uid) {
      // A heading does not stand above itself.
      const level = node.type === 'heading' ? Number(node.attrs.level) || 1 : Infinity
      found = [...headings.filter((h) => h.level < level).map((h) => h.text), ...above].filter(Boolean)
      return true
    }
    if (node.type === 'heading') {
      const level = Number(node.attrs?.level) || 1
      headings = [...headings.filter((h) => h.level < level), { level, text: asContext(node) }]
    }
    const kids = node.content ?? []
    // The first line of a bullet or toggle is what the rest of it belongs to.
    const lead = node.type === 'listItem' || node.type === 'taskItem' || node.type === 'details' ? kids.find(isText) : undefined
    for (const kid of kids) if (walk(kid, lead && kid !== lead ? [...above, asContext(lead)] : above)) return true
    return false
  }
  walk(doc, [])
  return found
}

export function pageContextOf(content: PageJsonContent | null | undefined, board: PageBoardJson | null | undefined, uid: string): string[] {
  const main = contextOf(content, uid)
  if (main) return main
  for (const card of boardJsonCards(board)) {
    const inCard = contextOf(card.doc, uid)
    if (inCard) return inCard
  }
  return []
}
