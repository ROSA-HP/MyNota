import { Extension } from '@tiptap/core'
import {
  indentBlock,
  moveBlockDown,
  moveBlockUp,
  toggleTodoChecked,
} from './blockCommands'

export interface ShortcutHandlers {
  onOpenShortcuts?: () => void
  onOpenFind?: () => void
}

let shortcutHandlers: ShortcutHandlers = {}

export function setShortcutHandlers(handlers: ShortcutHandlers): void {
  shortcutHandlers = handlers
}

/**
 * Keyboard shortcuts for fast RemNote-style writing:
 * Tab/Shift+Tab indent/outdent (list & task items), Alt+↑/↓ move block,
 * Ctrl/Cmd+Alt+1..4 headings, Ctrl/Cmd+Enter toggle task, Ctrl/Cmd+/ shortcuts dialog,
 * Ctrl/Cmd+F find bar (only when focused inside the editor).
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
      'Alt-ArrowUp': ({ editor }) => moveBlockUp(editor),
      'Alt-ArrowDown': ({ editor }) => moveBlockDown(editor),
      'Mod-Alt-1': ({ editor }) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
      'Mod-Alt-2': ({ editor }) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      'Mod-Alt-3': ({ editor }) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
      'Mod-Alt-4': ({ editor }) => editor.chain().focus().toggleHeading({ level: 4 }).run(),
      'Mod-Enter': ({ editor }) => toggleTodoChecked(editor),
      'Mod-/': () => {
        shortcutHandlers.onOpenShortcuts?.()
        return true
      },
      'Mod-f': ({ editor }) => {
        if (!editor.isFocused) return false
        shortcutHandlers.onOpenFind?.()
        return true
      },
    }
  },
})
