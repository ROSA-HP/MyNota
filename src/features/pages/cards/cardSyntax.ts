import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { splitCardMarker } from './pageCardDrafts'

export const cardSyntaxPluginKey = new PluginKey('mynota-card-syntax')

let cardSyntaxEnabledGetter: () => boolean = () => true

export function setCardSyntaxEnabledGetter(fn: () => boolean): void {
  cardSyntaxEnabledGetter = fn
}

const SKIP_NODES = new Set(['codeBlock', 'mathInline', 'mathBlock'])
const CLOZE_RE = /\{\{[^{}]+\}\}/g

function isInIgnoredContext(nodeNames: string[]): boolean {
  return nodeNames.some((n) => SKIP_NODES.has(n))
}

function buildCardDecorations(doc: Parameters<typeof DecorationSet.create>[0]): DecorationSet {
  const decos: Decoration[] = []

  doc.descendants((node, pos) => {
    if (SKIP_NODES.has(node.type.name)) return false
    if (node.type.name !== 'paragraph' && node.type.name !== 'heading' && node.type.name !== 'detailsSummary') {
      return true
    }

    const text = node.textContent
    if (!text) return false

    const marker = splitCardMarker(text)
    if (marker) {
      const markerStr = `${marker.marker}${marker.suspended ? '-' : ''}`
      const idx = text.indexOf(markerStr, marker.front.length)
      if (idx >= 0) {
        decos.push(
          Decoration.inline(pos + 1 + idx, pos + 1 + idx + markerStr.length, {
            class: marker.suspended
              ? 'mynota-card-marker mynota-card-marker-suspended'
              : 'mynota-card-marker',
          }),
        )
      }
      if (marker.back && !marker.suspended) {
        const backIdx = text.indexOf(marker.back, Math.max(0, idx + markerStr.length))
        if (backIdx >= 0) {
          decos.push(
            Decoration.inline(pos + 1 + backIdx, pos + 1 + backIdx + marker.back.length, {
              class: 'mynota-card-back-blur',
            }),
          )
        }
      }
    }

    for (const m of text.matchAll(CLOZE_RE)) {
      const start = m.index ?? 0
      const end = start + m[0].length
      decos.push(
        Decoration.inline(pos + 1 + start, pos + 1 + end, {
          class: 'mynota-cloze-gap mynota-card-back-blur',
        }),
      )
    }

    return false
  })

  return DecorationSet.create(doc, decos)
}

export interface CardSyntaxOptions {
  isEnabled?: () => boolean
}

/**
 * Tiptap extension for RemNote-style flashcard syntax inside Pages:
 * - Decorates `>>`, `::`, `==`, `<>`, `<<`, `;;`, `>>-`, and `{{...}}` gaps
 * - Wraps selected text in `{{selection}}` when pressing `{`
 * - Respects user preference toggle and skips code blocks / math nodes / links
 */
export const CardSyntaxExtension = Extension.create<CardSyntaxOptions>({
  name: 'cardSyntax',

  addOptions() {
    return {
      isEnabled: undefined,
    }
  },

  addProseMirrorPlugins() {
    const enabled = () => this.options.isEnabled?.() ?? cardSyntaxEnabledGetter()

    return [
      new Plugin({
        key: cardSyntaxPluginKey,
        state: {
          init: (_cfg, state) => (enabled() ? buildCardDecorations(state.doc) : DecorationSet.empty),
          apply: (tr, prev, _oldState, newState) => {
            if (!enabled()) return DecorationSet.empty
            if (tr.docChanged || tr.getMeta(cardSyntaxPluginKey)) {
              return buildCardDecorations(newState.doc)
            }
            return prev.map(tr.mapping, tr.doc)
          },
        },
        props: {
          decorations(state) {
            return enabled() ? cardSyntaxPluginKey.getState(state) : DecorationSet.empty
          },
          handleTextInput(view, from, to, text) {
            if (!enabled() || text !== '{' || from === to) return false
            const { $from } = view.state.selection
            const ancestors: string[] = []
            for (let d = $from.depth; d > 0; d -= 1) {
              ancestors.push($from.node(d).type.name)
            }
            if (isInIgnoredContext(ancestors)) return false
            if ($from.marks().some((m) => m.type.name === 'link' || m.type.name === 'code')) return false

            const selected = view.state.doc.textBetween(from, to, ' ')
            if (!selected.trim()) return false
            const wrapped = `{{${selected}}}`
            view.dispatch(view.state.tr.insertText(wrapped, from, to))
            return true
          },
        },
      }),
    ]
  },
})
