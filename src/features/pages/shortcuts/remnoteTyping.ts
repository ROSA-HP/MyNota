import { Extension, InputRule } from '@tiptap/core'

export interface RemNoteTypingOptions {
  /** Getter so preference toggle takes effect immediately without rebuilding the editor. */
  isEnabled: () => boolean
  /** Triggered when user types `%%` to open emoji picker. */
  onOpenEmoji?: () => void
  /** Triggered when user types `((` to open map-block reference picker (same as `[[`). */
  onOpenRef?: () => void
}

export let remnoteTypingEnabledGetter: () => boolean = () => false

export function setRemnoteTypingEnabledGetter(fn: () => boolean): void {
  remnoteTypingEnabledGetter = fn
}

/**
 * Optional RemNote-style typing shortcuts (OFF by default; controlled by Settings › Notes):
 * - `*text*` -> **bold**
 * - `_text_` -> underline
 * - `%%` -> emoji picker
 * - `((` -> map-block reference picker
 */
export const RemNoteTypingExtension = Extension.create<RemNoteTypingOptions>({
  name: 'remnoteTyping',

  addOptions() {
    return {
      isEnabled: () => remnoteTypingEnabledGetter(),
    }
  },

  addInputRules() {
    return [
      // *text* -> bold (avoid colliding with **bold** by checking preceding char isn't *)
      new InputRule({
        find: /(?:^|[^*])(\*([^*\s][^*]*?)\*)$/,
        handler: ({ state, range, match }) => {
          if (!this.options.isEnabled()) return
          const full = match[0]
          const inner = match[2]
          const marker = match[1]
          if (!full || !inner || !marker) return
          const boldMark = state.schema.marks.bold
          if (!boldMark) return
          const start = range.from + (full.length - marker.length)
          state.tr.replaceWith(start, range.to, state.schema.text(inner, [boldMark.create()]))
        },
      }),
      // _text_ -> underline
      new InputRule({
        find: /(?:^|[^_])(_([^_\s][^_]*?)_)$/,
        handler: ({ state, range, match }) => {
          if (!this.options.isEnabled()) return
          const full = match[0]
          const inner = match[2]
          const marker = match[1]
          if (!full || !inner || !marker) return
          const ulMark = state.schema.marks.underline
          if (!ulMark) return
          const start = range.from + (full.length - marker.length)
          state.tr.replaceWith(start, range.to, state.schema.text(inner, [ulMark.create()]))
        },
      }),
      // %% -> emoji picker
      new InputRule({
        find: /(?:^|\s)(%%)$/,
        handler: ({ state, range, match }) => {
          if (!this.options.isEnabled()) return
          const marker = match[1]
          if (!marker) return
          const start = range.to - marker.length
          state.tr.delete(start, range.to)
          queueMicrotask(() => {
            if (this.options.onOpenEmoji) this.options.onOpenEmoji()
            else this.editor?.chain().focus().insertContent(':').run()
          })
        },
      }),
      // (( -> map-block reference picker
      new InputRule({
        find: /(?:^|\s)(\(\()$/,
        handler: ({ state, range, match }) => {
          if (!this.options.isEnabled()) return
          const marker = match[1]
          if (!marker) return
          const start = range.to - marker.length
          state.tr.delete(start, range.to)
          queueMicrotask(() => {
            if (this.options.onOpenRef) this.options.onOpenRef()
            else this.editor?.chain().focus().insertContent('[[').run()
          })
        },
      }),
    ]
  },
})
