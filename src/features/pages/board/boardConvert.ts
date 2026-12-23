import type { PageJsonContent } from '@/lib/database.types'
import { inlineText } from '../snapshot'
import { readingOrder } from './boardGeometry'
import { MAIN_CARD_ID, hasText, type BoardItem } from './boardModel'
import type { BoardJsonItem } from './boardSnapshot'

/** Items other than the main card, in reading order. */
export function extraItems<T extends BoardItem>(items: readonly T[], rtl = false): T[] {
  return readingOrder(
    items.filter((i) => i.id !== MAIN_CARD_ID),
    rtl,
  )
}

/** First line of a card, for its heading. */
export function cardTitle(doc: PageJsonContent | null | undefined): string {
  for (const block of doc?.content ?? []) {
    const found = firstText(block)
    if (found) return found.slice(0, 120)
  }
  return ''
}

function firstText(node: PageJsonContent): string {
  if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'detailsSummary')
    return inlineText(node).replace(/\s+/g, ' ').trim()
  for (const c of node.content ?? []) {
    const t = firstText(c)
    if (t) return t
  }
  return ''
}

function isBlank(node: PageJsonContent): boolean {
  return node.type === 'paragraph' && !(node.content?.length ?? 0)
}

/**
 * Board → Continuous: the blocks that follow the main text. Each extra card becomes a section
 * titled by its first line; when that line is all the card says it is not repeated. Images and
 * drawings become blocks. Positions are lost, words are not.
 */
export function appendCardsAsSections(
  main: PageJsonContent | null | undefined,
  items: readonly BoardJsonItem[],
  opts: { rtl?: boolean; untitled: string; newUid?: () => string },
): PageJsonContent {
  const uid = opts.newUid ?? (() => crypto.randomUUID())
  const out: PageJsonContent[] = [...(main?.content ?? [])]
  while (out.length > 1 && isBlank(out.at(-1) ?? {})) out.pop()
  for (const item of extraItems(items, opts.rtl)) {
    if (hasText(item)) {
      const blocks = (item.doc?.content ?? []).filter((b, i, all) => !(isBlank(b) && all.length > 1 && (i === 0 || i === all.length - 1)))
      if (!blocks.length || blocks.every(isBlank)) continue
      const head = blocks[0]
      // A heading or a plain first line is already the title: turn it into the section heading.
      if (head && (head.type === 'heading' || head.type === 'paragraph') && head.content?.length) {
        const keep = (head.attrs ?? {}) as Record<string, unknown>
        out.push({
          type: 'heading',
          attrs: { ...(typeof keep.uid === 'string' ? { uid: keep.uid } : { uid: uid() }), level: 2 },
          content: head.content,
        })
        out.push(...blocks.slice(1))
      } else {
        out.push({
          type: 'heading',
          attrs: { uid: uid(), level: 2 },
          content: [{ type: 'text', text: cardTitle(item.doc) || opts.untitled }],
        })
        out.push(...blocks)
      }
    } else if (item.type === 'image' && item.mediaId) {
      out.push({
        type: 'image',
        attrs: {
          uid: item.id,
          mediaId: item.mediaId,
          alt: item.alt ?? '',
          w: 60,
          rot: ((((Math.round(item.rot / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270,
          ...(item.crop ? { crop: item.crop } : {}),
          ...(item.frame ? { frame: item.frame } : {}),
          ...(item.caption ? { caption: item.caption } : {}),
          ...(item.nw && item.nh ? { nw: item.nw, nh: item.nh } : {}),
        },
      })
    } else if (item.type === 'drawing' && item.drawingId) {
      out.push({
        type: 'drawing',
        attrs: { uid: uid(), id: item.drawingId, height: Math.round(item.h), alt: item.alt ?? '' },
      })
    } else if (item.type === 'sticker' && item.stickerId) {
      out.push({
        type: 'paragraph',
        attrs: { uid: uid() },
        content: [
          { type: 'sticker', attrs: { id: item.stickerId, ...(item.color ? { color: item.color } : {}) } },
        ],
      })
    }
  }
  return { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] }
}
