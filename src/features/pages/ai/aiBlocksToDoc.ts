import type { PageAiBlock } from '@/ai/schemas/pageAi'
import type { PageJsonContent } from '@/lib/database.types'

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]*>/g, '').trim()
}

function stripMathDelimiters(latex: string): string {
  return latex.replace(/^\$\$?|\$\$?$/g, '').trim()
}

function textToInlineNodes(raw: string): PageJsonContent[] {
  const clean = stripHtmlTags(raw)
  if (!clean) return []
  const out: PageJsonContent[] = []
  const regex = /\$([^$\n]{1,300})\$/g
  let last = 0
  for (const match of clean.matchAll(regex)) {
    const idx = match.index ?? 0
    if (idx > last) {
      out.push({ type: 'text', text: clean.slice(last, idx) })
    }
    const expr = (match[1] ?? '').trim()
    if (expr) {
      out.push({ type: 'mathInline', attrs: { latex: expr, ink: 'default' } })
    }
    last = idx + match[0].length
  }
  if (last < clean.length) {
    out.push({ type: 'text', text: clean.slice(last) })
  }
  return out
}

function pNode(text: string): PageJsonContent {
  const content = textToInlineNodes(text)
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
}

/**
 * Converts validated `PageAiBlock[]` from AI responses into safe Tiptap JSON nodes.
 * Strips raw HTML and ensures rectangular tables / valid LaTeX.
 */
export function aiBlocksToPageNodes(blocks: PageAiBlock[]): PageJsonContent[] {
  const out: PageJsonContent[] = []

  for (const b of blocks) {
    if (b.type === 'heading' && b.text) {
      const level = Math.max(1, Math.min(4, Math.round(b.level ?? 2)))
      const content = textToInlineNodes(b.text)
      if (content.length) {
        out.push({ type: 'heading', attrs: { level }, content })
      }
      continue
    }

    if (b.type === 'paragraph' && b.text) {
      out.push(pNode(b.text))
      continue
    }

    if (b.type === 'bulletList' && b.items?.length) {
      const items = b.items
        .map((item) => stripHtmlTags(item))
        .filter(Boolean)
        .map((item) => ({ type: 'listItem', content: [pNode(item)] }))
      if (items.length) {
        out.push({ type: 'bulletList', content: items })
      }
      continue
    }

    if (b.type === 'callout') {
      const bodyNodes: PageJsonContent[] = []
      if (b.text) bodyNodes.push(pNode(b.text))
      if (b.items?.length) {
        bodyNodes.push({
          type: 'bulletList',
          content: b.items.map((it) => ({ type: 'listItem', content: [pNode(it)] })),
        })
      }
      if (!bodyNodes.length) bodyNodes.push({ type: 'paragraph' })
      out.push({
        type: 'callout',
        attrs: {
          variant: b.variant ?? 'note',
          color: 'palette',
          shape: 'solid',
          title: stripHtmlTags(b.title ?? ''),
        },
        content: bodyNodes,
      })
      continue
    }

    if (b.type === 'table' && b.headers?.length) {
      const headers = b.headers.map((h) => stripHtmlTags(h) || '—')
      const cols = headers.length
      const rows = (b.rows ?? []).map((row) => {
        const padded = Array.from({ length: cols }, (_, i) => stripHtmlTags(row[i] ?? ''))
        return {
          type: 'tableRow',
          content: padded.map((cell) => ({ type: 'tableCell', content: [pNode(cell)] })),
        }
      })
      out.push({
        type: 'table',
        attrs: { cards: 'none', style: 'bands', stickyHeader: true },
        content: [
          {
            type: 'tableRow',
            content: headers.map((h) => ({ type: 'tableHeader', content: [pNode(h)] })),
          },
          ...rows,
        ],
      })
      continue
    }

    if (b.type === 'cornell') {
      const cues = (b.cues ?? []).map((c) => pNode(c))
      const notes = (b.notes ?? []).map((n) => pNode(n))
      if (!cues.length && b.title) cues.push(pNode(b.title))
      if (!cues.length) cues.push({ type: 'paragraph' })
      if (!notes.length && b.text) notes.push(pNode(b.text))
      if (!notes.length) notes.push({ type: 'paragraph' })
      const summary = pNode(b.summary ?? '')
      out.push({
        type: 'cornell',
        content: [
          {
            type: 'cornellHeader',
            attrs: {
              subject: '',
              topic: stripHtmlTags(b.title ?? ''),
              date: new Date().toISOString().slice(0, 10),
              className: '',
            },
          },
          { type: 'cornellCues', content: cues },
          { type: 'cornellNotes', content: notes },
          { type: 'cornellSummary', content: [summary] },
        ],
      })
      continue
    }

    if (b.type === 'mathBlock' && b.latex) {
      const latex = stripMathDelimiters(b.latex)
      if (latex) {
        out.push({
          type: 'mathBlock',
          attrs: { latex, box: 'box', label: false },
        })
      }
      continue
    }

    if (b.type === 'flowChain' && b.steps && b.steps.length >= 2) {
      const steps = b.steps.map((s) => stripHtmlTags(s)).filter(Boolean)
      if (steps.length >= 2) {
        out.push({
          type: 'flowChain',
          attrs: { direction: 'row', arrow: 'straight', cycle: false, numbered: true, color: 'palette' },
          content: steps.map((s) => ({ type: 'flowStep', content: [{ type: 'text', text: s }] })),
        })
      }
    }
  }

  return out
}
