import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import i18n from '@/lib/i18n'
import { clozeGaps, splitCardMarker } from './pageCardDrafts'

export const CARD_PREVIEW_EVENT = 'mynota:card-preview'
export interface CardPreviewDetail {
  uid: string
  /** The text the line stands in: the page, or one card of a board. */
  doc: unknown
}

export const cardSyntaxPluginKey = new PluginKey('mynota-card-syntax')

let cardSyntaxEnabledGetter: () => boolean = () => true

export function setCardSyntaxEnabledGetter(fn: () => boolean): void {
  cardSyntaxEnabledGetter = fn
}

const SKIP_NODES = new Set(['codeBlock', 'mathInline', 'mathBlock'])
const CLOZE_RE = /\{\{[^{}]+\}\}/g

/** What a marker looks like on the page. The text stays as it was typed. */
const ARROWS: Record<string, string> = { '>>': '→', '==': '→', '<<': '←', '::': '↔', '<>': '↔' }

/** At the end of the line with the cursor: opens the preview of its cards. */
function previewButton(state: EditorState): Decoration | null {
  const { $head } = state.selection
  for (let d = $head.depth; d > 0; d -= 1) {
    const node = $head.node(d)
    if (SKIP_NODES.has(node.type.name)) return null
    if (!node.isTextblock) continue
    const uid: unknown = node.attrs.uid
    const line = node.textContent
    if (typeof uid !== 'string' || !uid || !(splitCardMarker(line) || clozeGaps(line).length)) return null
    return Decoration.widget(
      $head.end(d),
      (view) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'mynota-card-preview-btn'
        b.contentEditable = 'false'
        b.tabIndex = -1
        b.title = i18n.t('pages.cards.preview')
        b.setAttribute('aria-label', b.title)
        // The cursor stays in the line.
        b.addEventListener('mousedown', (e) => e.preventDefault())
        b.addEventListener('click', () =>
          window.dispatchEvent(new CustomEvent<CardPreviewDetail>(CARD_PREVIEW_EVENT, { detail: { uid, doc: view.state.doc.toJSON() } })),
        )
        return b
      },
      { side: 1, key: `preview-${uid}`, ignoreSelection: true, stopEvent: () => true },
    )
  }
  return null
}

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
            ...(ARROWS[marker.marker] ? { 'data-arrow': ARROWS[marker.marker] } : {}),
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
    const isEditable = () => this.editor.isEditable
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
            if (!enabled()) return DecorationSet.empty
            const set = cardSyntaxPluginKey.getState(state) as DecorationSet
            const button = isEditable() ? previewButton(state) : null
            return button ? set.add(state.doc, [button]) : set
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
