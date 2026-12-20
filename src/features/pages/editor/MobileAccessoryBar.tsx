import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import {
  Bold,
  CheckSquare,
  Indent,
  Italic,
  List,
  Outdent,
  Redo2,
  Sigma,
  Slash,
  Sparkles,
  Undo2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { indentBlock, outdentBlock } from './blockCommands'
import { openMathNodeFromEditor, openSymbolPicker } from './slashRegistry'

/**
 * Touch-screen keyboard accessory bar positioned via `visualViewport` above the on-screen keyboard.
 * All tap targets are at least 40px.
 */
export function MobileAccessoryBar({ editor }: { editor: Editor }) {
  const { t } = useTranslation()
  const [bottom, setBottom] = useState(0)
  const [isTouch, setIsTouch] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)')
    const sync = () => setIsTouch(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (!isTouch) return
    const vv = window.visualViewport
    const ensureCaretAboveBar = () => {
      if (!editor.isFocused || editor.isDestroyed) return
      try {
        const coords = editor.view.coordsAtPos(editor.state.selection.from)
        const visibleBottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - 56
        if (coords.bottom > visibleBottom) {
          const dom = editor.view.domAtPos(editor.state.selection.from).node
          const el = dom instanceof Element ? dom : dom.parentElement
          el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }
      } catch {
        /* ignore out-of-range selection during unmount */
      }
    }

    const update = () => {
      const gap = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0
      setBottom(gap)
      if (gap > 40) ensureCaretAboveBar()
    }
    update()
    vv?.addEventListener('resize', update)
    vv?.addEventListener('scroll', update)
    editor.on('selectionUpdate', ensureCaretAboveBar)
    return () => {
      vv?.removeEventListener('resize', update)
      vv?.removeEventListener('scroll', update)
      editor.off('selectionUpdate', ensureCaretAboveBar)
    }
  }, [isTouch, editor])

  if (!isTouch || !editor.isEditable) return null

  const btn =
    'inline-flex h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-neo text-ink hover:bg-paper-sunken active:bg-selected active:text-selected-ink'

  return (
    <div
      role="toolbar"
      aria-label={t('pages.editor.mobileToolbar')}
      style={{ bottom }}
      className="fixed inset-x-0 z-40 flex items-center gap-1 overflow-x-auto border-t-2 border-line bg-surface px-2 py-1.5 neo-shadow [scrollbar-width:none] sm:hidden"
    >
      <button
        type="button"
        className={btn}
        aria-label={t('pages.editor.bold')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold size={18} aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('pages.editor.italic')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic size={18} aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('pages.editor.bulletList')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List size={18} aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('pages.slash.todo')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleTaskList().run()}
      >
        <CheckSquare size={18} aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('pages.editor.indent')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => indentBlock(editor)}
      >
        <Indent size={18} className="rtl:-scale-x-100" aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('pages.editor.outdent')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => outdentBlock(editor)}
      >
        <Outdent size={18} className="rtl:-scale-x-100" aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('ws.undo')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (typeof editor.commands.undo === 'function') editor.chain().focus().undo().run()
        }}
      >
        <Undo2 size={18} className="rtl:-scale-x-100" aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('ws.redo')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (typeof editor.commands.redo === 'function') editor.chain().focus().redo().run()
        }}
      >
        <Redo2 size={18} className="rtl:-scale-x-100" aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('pages.math.inlineMathAction')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => openMathNodeFromEditor(editor, 'mathInline', '')}
      >
        <Sigma size={18} aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('pages.slash.symbol')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => openSymbolPicker()}
      >
        <Sparkles size={18} aria-hidden />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={t('pages.slash.label')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().insertContent('/').run()}
      >
        <Slash size={18} aria-hidden />
      </button>
    </div>
  )
}
