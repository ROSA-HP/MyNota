import { useEffect, useMemo, useRef } from 'react'
import { isChangeOrigin } from '@tiptap/extension-collaboration'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import {
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Indent,
  Italic,
  List,
  ListOrdered,
  Outdent,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { cn } from '@/lib/cn'
import type { PageJsonContent } from '@/lib/database.types'
import { EMPTY_PAGE_DOC } from '../types'
import { createPageEditorExtensions } from './extensions'

interface PageEditorProps {
  pageId: string
  /** Live Yjs fragment when editing/following a collaborative document. */
  fragment?: Y.XmlFragment | null
  /** Static ProseMirror JSON fallback when viewing a share link or read-only snapshot. */
  staticContent?: PageJsonContent | null
  canEdit: boolean
  onJsonChange?: (json: PageJsonContent) => void
}

export function PageEditor({
  pageId,
  fragment,
  staticContent,
  canEdit,
  onJsonChange,
}: PageEditorProps) {
  const { t } = useTranslation()
  const onJsonChangeRef = useRef(onJsonChange)
  const canEditRef = useRef(canEdit)
  useEffect(() => {
    onJsonChangeRef.current = onJsonChange
    canEditRef.current = canEdit
  }, [onJsonChange, canEdit])

  const extensions = useMemo(
    () =>
      createPageEditorExtensions({
        fragment,
        placeholder: canEdit ? t('pages.editor.placeholder') : undefined,
      }),
    // Rebuilt cleanly on page / mode switch via outer key & dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pageId, fragment],
  )

  const editor = useEditor(
    {
      extensions,
      content: fragment ? undefined : (staticContent ?? EMPTY_PAGE_DOC),
      editable: canEdit,
      editorProps: {
        attributes: {
          class: 'mynota-prosemirror focus:outline-none min-h-[52vh]',
          dir: 'auto',
          spellcheck: 'true',
          'aria-label': t('pages.editor.bodyLabel'),
        },
      },
      onUpdate: ({ editor: ed, transaction }) => {
        if (!canEditRef.current) return
        // Only snapshot local edits from this device so peers do not duplicate writes.
        if (isChangeOrigin(transaction)) return
        onJsonChangeRef.current?.(ed.getJSON() as PageJsonContent)
      },
    },
    [pageId, fragment],
  )

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    if (editor.isEditable !== canEdit) {
      editor.setEditable(canEdit)
    }
  }, [editor, canEdit])

  useEffect(() => {
    if (!editor || editor.isDestroyed || fragment) return
    // Keep static snapshot view in sync if a share-link page updates.
    editor.commands.setContent(staticContent ?? EMPTY_PAGE_DOC, { emitUpdate: false })
  }, [editor, fragment, staticContent])

  const state = useEditorState({
    editor,
    selector: (ctx) => {
      const ed = ctx.editor
      if (!ed) {
        return {
          h1: false,
          h2: false,
          h3: false,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          bullet: false,
          ordered: false,
          canSink: false,
          canLift: false,
          canUndo: false,
          canRedo: false,
        }
      }
      return {
        h1: ed.isActive('heading', { level: 1 }),
        h2: ed.isActive('heading', { level: 2 }),
        h3: ed.isActive('heading', { level: 3 }),
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        underline: ed.isActive('underline'),
        strike: ed.isActive('strike'),
        bullet: ed.isActive('bulletList'),
        ordered: ed.isActive('orderedList'),
        canSink: ed.can().sinkListItem('listItem'),
        canLift: ed.can().liftListItem('listItem'),
        canUndo: typeof ed.can().undo === 'function' ? ed.can().undo() : false,
        canRedo: typeof ed.can().redo === 'function' ? ed.can().redo() : false,
      }
    },
  })

  const btn = (active: boolean) =>
    cn(
      'inline-flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-md px-1.5 text-xs font-bold transition-colors disabled:cursor-default disabled:opacity-35',
      active ? 'bg-selected text-selected-ink' : 'text-ink-muted hover:bg-paper-sunken hover:text-ink',
    )

  return (
    <div className="mynota-editor">
      {canEdit && editor && (
        <div
          role="toolbar"
          aria-label={t('pages.editor.toolbar')}
          className="mb-4 flex flex-wrap items-center gap-1 border-b border-line-subtle pb-3"
        >
          <button
            type="button"
            className={btn(state?.h1 ?? false)}
            aria-label={t('pages.editor.h1')}
            aria-pressed={state?.h1 ?? false}
            title={t('pages.editor.h1')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          >
            <Heading1 size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={btn(state?.h2 ?? false)}
            aria-label={t('pages.editor.h2')}
            aria-pressed={state?.h2 ?? false}
            title={t('pages.editor.h2')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            <Heading2 size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={btn(state?.h3 ?? false)}
            aria-label={t('pages.editor.h3')}
            aria-pressed={state?.h3 ?? false}
            title={t('pages.editor.h3')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          >
            <Heading3 size={15} aria-hidden />
          </button>

          <span aria-hidden className="mx-1 h-4 w-px bg-line-subtle" />

          <button
            type="button"
            className={btn(state?.bold ?? false)}
            aria-label={t('pages.editor.bold')}
            aria-pressed={state?.bold ?? false}
            title={t('pages.editor.bold')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={btn(state?.italic ?? false)}
            aria-label={t('pages.editor.italic')}
            aria-pressed={state?.italic ?? false}
            title={t('pages.editor.italic')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={btn(state?.underline ?? false)}
            aria-label={t('pages.editor.underline')}
            aria-pressed={state?.underline ?? false}
            title={t('pages.editor.underline')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <Underline size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={btn(state?.strike ?? false)}
            aria-label={t('pages.editor.strike')}
            aria-pressed={state?.strike ?? false}
            title={t('pages.editor.strike')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough size={15} aria-hidden />
          </button>

          <span aria-hidden className="mx-1 h-4 w-px bg-line-subtle" />

          <button
            type="button"
            className={btn(state?.bullet ?? false)}
            aria-label={t('pages.editor.bulletList')}
            aria-pressed={state?.bullet ?? false}
            title={t('pages.editor.bulletList')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={btn(state?.ordered ?? false)}
            aria-label={t('pages.editor.orderedList')}
            aria-pressed={state?.ordered ?? false}
            title={t('pages.editor.orderedList')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={btn(false)}
            disabled={!state?.canLift}
            aria-label={t('pages.editor.outdent')}
            title={t('pages.editor.outdent')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().liftListItem('listItem').run()}
          >
            <Outdent size={15} className="rtl:-scale-x-100" aria-hidden />
          </button>
          <button
            type="button"
            className={btn(false)}
            disabled={!state?.canSink}
            aria-label={t('pages.editor.indent')}
            title={t('pages.editor.indent')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().sinkListItem('listItem').run()}
          >
            <Indent size={15} className="rtl:-scale-x-100" aria-hidden />
          </button>

          <span aria-hidden className="mx-1 h-4 w-px bg-line-subtle" />

          <button
            type="button"
            className={btn(false)}
            disabled={!state?.canUndo}
            aria-label={t('ws.undo')}
            title={t('ws.undo')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (typeof editor.commands.undo === 'function') editor.chain().focus().undo().run()
            }}
          >
            <Undo2 size={15} className="rtl:-scale-x-100" aria-hidden />
          </button>
          <button
            type="button"
            className={btn(false)}
            disabled={!state?.canRedo}
            aria-label={t('ws.redo')}
            title={t('ws.redo')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (typeof editor.commands.redo === 'function') editor.chain().focus().redo().run()
            }}
          >
            <Redo2 size={15} className="rtl:-scale-x-100" aria-hidden />
          </button>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  )
}
