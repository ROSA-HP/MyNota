import { Extension, type Editor, type Range } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import Suggestion, { type SuggestionOptions } from '@tiptap/suggestion'
import { recordRecentSlashId, type SlashItem } from './slashRegistry'
import { suggestionBridge } from './suggestionBridge'

export interface RefPickPayload {
  kind: 'page' | 'heading' | 'node' | 'equation'
  id: string
  uid: string
  label: string
}

const SLASH_KEY = new PluginKey('mynotaSlashSuggestion')
const EMOJI_KEY = new PluginKey('mynotaEmojiSuggestion')
const REF_BRACKET_KEY = new PluginKey('mynotaRefBracketSuggestion')
const REF_AT_KEY = new PluginKey('mynotaRefAtSuggestion')
const DATE_KEY = new PluginKey('mynotaDateSuggestion')

function safeRect(fn?: (() => DOMRect | null) | null): DOMRect | null {
  try {
    return fn ? fn() : null
  } catch {
    return null
  }
}

function makeBridgeRender(
  kind: 'slash' | 'emoji' | 'ref' | 'date',
): SuggestionOptions['render'] {
  return () => ({
    onStart(props) {
      suggestionBridge.setState({
        kind,
        query: props.query,
        range: props.range,
        editor: props.editor,
        clientRect: safeRect(props.clientRect),
        command: (payload) => props.command(payload),
      })
    },
    onUpdate(props) {
      suggestionBridge.setState({
        kind,
        query: props.query,
        range: props.range,
        editor: props.editor,
        clientRect: safeRect(props.clientRect),
        command: (payload) => props.command(payload),
      })
    },
    onKeyDown(props) {
      if (props.event.key === 'Escape') {
        suggestionBridge.clear()
        return true
      }
      return suggestionBridge.handleKeyDown(props.event)
    },
    onExit() {
      const cur = suggestionBridge.getState()
      if (cur?.kind === kind) {
        suggestionBridge.clear()
      }
    },
  })
}

const notInCodeBlock = ({ state }: { state: Editor['state'] }) =>
  state.selection.$from.parent.type.name !== 'codeBlock'

export const SlashSuggestionExtension = Extension.create({
  name: 'mynotaSlash',

  addProseMirrorPlugins() {
    return [
      Suggestion({
        editor: this.editor,
        pluginKey: SLASH_KEY,
        char: '/',
        allowedPrefixes: [' ', '\u00a0'],
        allowSpaces: false,
        allow: notInCodeBlock,
        command: ({ editor, range, props }: { editor: Editor; range: Range; props: unknown }) => {
          const item = props as SlashItem
          recordRecentSlashId(item.id)
          item.run(editor, range)
        },
        render: makeBridgeRender('slash'),
      }),
    ]
  },
})

export const EmojiSuggestionExtension = Extension.create({
  name: 'mynotaEmoji',

  addProseMirrorPlugins() {
    return [
      Suggestion({
        editor: this.editor,
        pluginKey: EMOJI_KEY,
        char: ':',
        allowedPrefixes: [' ', '\u00a0'],
        allowSpaces: false,
        allow: notInCodeBlock,
        command: ({ editor, range, props }: { editor: Editor; range: Range; props: unknown }) => {
          const emoji = String(props ?? '')
          if (!emoji) return
          editor.chain().focus().deleteRange(range).insertContent(`${emoji} `).run()
        },
        render: makeBridgeRender('emoji'),
      }),
    ]
  },
})

function insertRefCommand({
  editor,
  range,
  props,
}: {
  editor: Editor
  range: Range
  props: unknown
}) {
  const payload = props as RefPickPayload
  if (!payload?.id) return
  editor
    .chain()
    .focus()
    .deleteRange(range)
    .insertContent([
      {
        type: 'ref',
        attrs: {
          kind: payload.kind,
          id: payload.id,
          uid: payload.uid,
          label: payload.label,
        },
      },
      { type: 'text', text: ' ' },
    ])
    .run()
}

export const RefSuggestionExtension = Extension.create({
  name: 'mynotaRefSuggestion',

  addProseMirrorPlugins() {
    return [
      Suggestion({
        editor: this.editor,
        pluginKey: REF_BRACKET_KEY,
        char: '[[',
        allowedPrefixes: null,
        allowSpaces: true,
        allow: notInCodeBlock,
        command: insertRefCommand,
        render: makeBridgeRender('ref'),
      }),
      Suggestion({
        editor: this.editor,
        pluginKey: REF_AT_KEY,
        char: '@',
        allowedPrefixes: [' ', '\u00a0'],
        allowSpaces: true,
        allow: notInCodeBlock,
        command: insertRefCommand,
        render: makeBridgeRender('ref'),
      }),
    ]
  },
})

export const DateSuggestionExtension = Extension.create({
  name: 'mynotaDateSuggestion',

  addProseMirrorPlugins() {
    return [
      Suggestion({
        editor: this.editor,
        pluginKey: DATE_KEY,
        char: '!!',
        allowedPrefixes: null,
        allowSpaces: false,
        allow: notInCodeBlock,
        command: ({ editor, range, props }: { editor: Editor; range: Range; props: unknown }) => {
          const iso = String(props ?? '').trim()
          if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertContent([{ type: 'date', attrs: { iso } }, { type: 'text', text: ' ' }])
            .run()
        },
        render: makeBridgeRender('date'),
      }),
    ]
  },
})
