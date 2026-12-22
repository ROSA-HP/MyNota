import { Extension } from '@tiptap/core'
import { indentBlock } from './blockCommands'
import type { ShortcutContext } from '../shortcuts/registry'

export interface ShortcutHandlers extends ShortcutContext {
  onOpenShortcuts?: () => void
  onOpenFind?: () => void
  onOpenFormatBar?: () => void
  onOpenLink?: () => void
  onOpenQuickSwitcher?: () => void
  onInsertMathInline?: () => void
  onInsertMathBlock?: () => void
}

let shortcutHandlers: ShortcutHandlers = {}

export function setShortcutHandlers(handlers: ShortcutHandlers): void {
  shortcutHandlers = handlers
}

export function getShortcutHandlers(): ShortcutContext {
  return {
    openFormatBar: shortcutHandlers.onOpenFormatBar ?? shortcutHandlers.openFormatBar,
    openShortcuts: shortcutHandlers.onOpenShortcuts ?? shortcutHandlers.openShortcuts,
    openFind: shortcutHandlers.onOpenFind ?? shortcutHandlers.openFind,
    openLink: shortcutHandlers.onOpenLink ?? shortcutHandlers.openLink,
    openQuickSwitcher: shortcutHandlers.onOpenQuickSwitcher ?? shortcutHandlers.openQuickSwitcher,
    insertMathInline: shortcutHandlers.onInsertMathInline ?? shortcutHandlers.insertMathInline,
    insertMathBlock: shortcutHandlers.onInsertMathBlock ?? shortcutHandlers.insertMathBlock,
  }
}

/**
 * Structural keyboard shortcuts (Tab / Shift+Tab indentation and Mod+F editor-scoped find).
 * All formatting, color, size, alignment, block, math, and navigation shortcuts are handled
 * by the single rebindable `ShortcutRegistryExtension`.
 */
export const EditorShortcutsExtension = Extension.create({
  name: 'mynotaShortcuts',

  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        if (editor.state.selection.$from.parent.type.name === 'codeBlock') {
          return editor.commands.insertContent('  ')
        }
        return indentBlock(editor)
      },
      'Shift-Tab': ({ editor }) => {
        if (editor.can().liftListItem('taskItem')) {
          return editor.chain().focus().liftListItem('taskItem').run()
        }
        if (editor.can().liftListItem('listItem')) {
          return editor.chain().focus().liftListItem('listItem').run()
        }
        return false
      },
      'Mod-f': ({ editor }) => {
        if (!editor.isFocused) return false
        shortcutHandlers.onOpenFind?.()
        return true
      },
    }
  },
})
