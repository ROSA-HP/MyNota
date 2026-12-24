import { useEffect, useMemo, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { isChangeOrigin } from '@tiptap/extension-collaboration'
import { DragHandle } from '@tiptap/extension-drag-handle-react'
import type { TableOfContentData } from '@tiptap/extension-table-of-contents'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDownUp,
  Crosshair,
  GripVertical,
  Plus,
} from 'lucide-react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import type { PageAiAction } from '@/ai/schemas/pageAi'
import type { PageJsonContent, PageRefKind, PageSettings } from '@/lib/database.types'
import { EMPTY_PAGE_DOC } from '../types'
import { moveDoneTodosToBottom } from './blockCommands'
import { setShortcutHandlers } from './editorShortcuts'
import {
  createPageEditorExtensions,
  setCardSyntaxEnabledGetter,
  setSmartSymbolSettingsGetter,
  setTocCallbacks,
} from './extensions'
import { cardSyntaxPluginKey } from '../cards/cardSyntax'
import { usePreferences } from '@/features/settings/preferencesStore'
import { FindBar } from './FindBar'
import type { FindState } from './findExtension'
import { setInlineNodeCallbacks } from './inlineNodes'
import { MobileAccessoryBar } from './MobileAccessoryBar'
import { SelectionToolbar } from './SelectionToolbar'
import { ShortcutsDialog } from './ShortcutsDialog'
import { getAnnotationBridge } from '../annotations/AnnotationOverlay'
import { PageUndoCoordinator } from '../annotations/annUndo'
import {
  setSlashNoteOpener,
  setSlashStickerOpener,
  setSlashSymbolOpener,
  setSlashTableOpener,
  setSlashTemplateOpener,
} from './slashRegistry'
import { TemplateGalleryDialog } from '../templates/TemplateGalleryDialog'
import { SuggestionPopover } from './SlashMenu'
import { buildCornellTemplateNode } from './CornellNodes'
import { MathEditorPopover } from './MathNodes'
import {
  BLOCK_ALIGN_NODE_TYPES,
  TEXT_ALIGN_NODE_TYPES,
  getActiveBlockDir,
  physicalToLogicalAlign,
  type BlockAlignValue,
  type TextAlignValue,
} from './formattingExtensions'
import { FormatCommandBar } from '../shortcuts/FormatCommandBar'
import { setRemnoteTypingEnabledGetter } from '../shortcuts/remnoteTyping'
import { setShortcutOverridesGetter } from '../shortcuts/ShortcutExtension'
import {
  loadShortcutOverrides,
  type ShortcutOverrides,
} from '../shortcuts/registry'
import { openMathNodeFromEditor } from './slashRegistry'
import { SymbolPalette } from './SymbolPalette'
import { TablePickerPopover } from './TablePickerPopover'
import { TableToolbar } from './TableToolbar'
import {
  DIVIDER_STYLES,
  HEADING_DECOS,
  type DividerStyle,
  type HeadingDeco,
} from './HeadingAndDividerNodes'
import { StickerPicker } from '../stickers/StickerPicker'
import { setDrawingYDocGetter } from '../ink/DrawingNode'
import { mapLinkDecorationsKey, setLinkedHeadingMapState } from '../bridge/mapLinkDecorations'

export interface EditorActions {
  openFind: () => void
  openShortcuts: () => void
  undo: () => void
  redo: () => void
}

interface PageEditorProps {
  pageId: string
  lang?: 'en' | 'ar' | 'de'
  paper?: string
  smartSymbols?: boolean
  arrowFlip?: 'auto' | 'off'
  fragment?: Y.XmlFragment | null
  yDoc?: Y.Doc | null
  staticContent?: PageJsonContent | null
  canEdit: boolean
  scrollUid?: string | null
  linkedNodesByUid?: Map<string, string>
  onJsonChange?: (json: PageJsonContent) => void
  onTocUpdate?: (items: TableOfContentData) => void
  onOpenRef?: (kind: PageRefKind, id: string, uid?: string) => void
  onOpenTag?: (tagName: string) => void
  onOpenDate?: (iso: string) => void
  onScrollParent?: () => HTMLElement | Window
  onEditorReady?: (editor: Editor | null) => void
  onSendSelectionToMap?: (selectionDoc: PageJsonContent) => void
  onOpenAiTools?: (
    range: { from: number; to: number },
    selectedText: string,
    initialAction?: PageAiAction,
  ) => void
  onApplyTemplateSettings?: (settings: Partial<PageSettings>) => void
  onRegisterActions?: (actions: EditorActions) => void
  /** The host (a board) keeps one undo history for all its cards. */
  externalUndo?: boolean
  /** Where menus and popovers go when the editor sits inside a zoomed board. */
  overlayHost?: HTMLElement | null
  /** An extra text card of a board: shorter, limited, and it does not own the page outline. */
  charLimit?: number
  onCharLimit?: () => void
}

const INITIAL_FIND_STATE: FindState = {
  query: '',
  caseSensitive: false,
  activeIndex: -1,
  total: 0,
  ranges: [],
}

export function PageEditor({
  pageId,
  lang,
  paper,
  smartSymbols = true,
  arrowFlip = 'auto',
  fragment,
  yDoc,
  staticContent,
  canEdit,
  scrollUid,
  linkedNodesByUid,
  onJsonChange,
  onTocUpdate,
  onOpenRef,
  onOpenTag,
  onOpenDate,
  onScrollParent,
  onEditorReady,
  onSendSelectionToMap,
  onOpenAiTools,
  onApplyTemplateSettings,
  onRegisterActions,
  externalUndo = false,
  overlayHost = null,
  charLimit,
  onCharLimit,
}: PageEditorProps) {
  const { t, i18n } = useTranslation()
  const cardSyntax = usePreferences((s) => s.cardSyntax)
  const remnoteTyping = usePreferences((s) => s.remnoteTyping)
  const cardSyntaxRef = useRef(cardSyntax)
  const remnoteTypingRef = useRef(remnoteTyping)
  const shortcutOverridesRef = useRef<ShortcutOverrides>(loadShortcutOverrides())
  const editorRef = useRef<Editor | null>(null)
  const onJsonChangeRef = useRef(onJsonChange)
  const canEditRef = useRef(canEdit)
  const onTocUpdateRef = useRef(onTocUpdate)
  const onOpenRefRef = useRef(onOpenRef)
  const onOpenTagRef = useRef(onOpenTag)
  const onOpenDateRef = useRef(onOpenDate)
  const onApplyTemplateSettingsRef = useRef(onApplyTemplateSettings)
  const onScrollParentRef = useRef(onScrollParent)
  const onCharLimitRef = useRef(onCharLimit)
  const undoCoordRef = useRef<PageUndoCoordinator | null>(null)
  const smartCfgRef = useRef({ smartSymbols, arrowFlip })
  const lastFlashedRef = useRef<string | null>(null)
  const cornellInsertedForRef = useRef<string | null>(null)

  const [findOpen, setFindOpen] = useState(false)
  const [findState, setFindState] = useState<FindState>(INITIAL_FIND_STATE)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [formatBarOpen, setFormatBarOpen] = useState(false)
  const [formatBarRect, setFormatBarRect] = useState<DOMRect | null>(null)
  const [shortcutOverrides, setShortcutOverrides] = useState<ShortcutOverrides>(() =>
    loadShortcutOverrides(),
  )
  const [openLinkSignal, setOpenLinkSignal] = useState(0)
  const [stickerOpen, setStickerOpen] = useState(false)
  const [symbolOpen, setSymbolOpen] = useState(false)
  const [tablePickerOpen, setTablePickerOpen] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [focusedUid, setFocusedUid] = useState<string | null>(null)
  const [focusedLabel, setFocusedLabel] = useState('')
  const [hoveredBlock, setHoveredBlock] = useState<{
    pos: number
    uid: string
    label: string
    type: string
    deco?: HeadingDeco
    hrStyle?: DividerStyle
    align?: TextAlignValue | null
    blockAlign?: BlockAlignValue | null
  } | null>(null)
  const [handleMenuOpen, setHandleMenuOpen] = useState(false)

  useEffect(() => {
    smartCfgRef.current = { smartSymbols, arrowFlip }
  }, [smartSymbols, arrowFlip])

  useEffect(() => {
    cardSyntaxRef.current = cardSyntax
    setCardSyntaxEnabledGetter(() => cardSyntaxRef.current)
  }, [cardSyntax])

  useEffect(() => {
    remnoteTypingRef.current = remnoteTyping
    setRemnoteTypingEnabledGetter(() => remnoteTypingRef.current)
  }, [remnoteTyping])

  useEffect(() => {
    const syncOverrides = () => {
      const next = loadShortcutOverrides()
      shortcutOverridesRef.current = next
      setShortcutOverrides(next)
    }
    setShortcutOverridesGetter(() => shortcutOverridesRef.current)
    window.addEventListener('mynota:shortcuts-changed', syncOverrides)
    return () => window.removeEventListener('mynota:shortcuts-changed', syncOverrides)
  }, [])

  // Open shortcuts cheatsheet with bare `?` when not typing inside an editable field.
  useEffect(() => {
    const onQuestionKey = (e: KeyboardEvent) => {
      if (e.key !== '?' || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      e.preventDefault()
      setShortcutsOpen(true)
    }
    window.addEventListener('keydown', onQuestionKey)
    return () => window.removeEventListener('keydown', onQuestionKey)
  }, [])

  useEffect(() => {
    onJsonChangeRef.current = onJsonChange
    onCharLimitRef.current = onCharLimit
    canEditRef.current = canEdit
    onTocUpdateRef.current = onTocUpdate
    onOpenRefRef.current = onOpenRef
    onOpenTagRef.current = onOpenTag
    onOpenDateRef.current = onOpenDate
    onApplyTemplateSettingsRef.current = onApplyTemplateSettings
    onScrollParentRef.current = onScrollParent
  }, [onJsonChange, onCharLimit, canEdit, onTocUpdate, onOpenRef, onOpenTag, onOpenDate, onApplyTemplateSettings, onScrollParent])

  useEffect(() => {
    setInlineNodeCallbacks({
      onOpenRef: (kind, id, uid) => onOpenRefRef.current?.(kind, id, uid),
      onOpenTag: (tag) => onOpenTagRef.current?.(tag),
      onOpenDate: (iso) => onOpenDateRef.current?.(iso),
    })
    setTocCallbacks({
      scrollParent: () => onScrollParentRef.current?.() ?? window,
      onTocUpdate: (items) => onTocUpdateRef.current?.(items),
    })
    setSmartSymbolSettingsGetter(() => smartCfgRef.current)
    setCardSyntaxEnabledGetter(() => cardSyntaxRef.current)
    setShortcutHandlers({
      onOpenShortcuts: () => setShortcutsOpen(true),
      onOpenFind: () => setFindOpen(true),
      onOpenFormatBar: () => {
        const ed = editorRef.current
        if (!ed || ed.isDestroyed) return
        try {
          const coords = ed.view.coordsAtPos(ed.state.selection.from)
          setFormatBarRect(new DOMRect(coords.left, coords.top, 0, coords.bottom - coords.top))
        } catch {
          setFormatBarRect(null)
        }
        setFormatBarOpen(true)
      },
      onOpenLink: () => {
        const ed = editorRef.current
        if (!ed || ed.isDestroyed) return
        if (!ed.state.selection.empty) {
          setOpenLinkSignal((n) => n + 1)
        }
      },
      onInsertMathInline: () => {
        const ed = editorRef.current
        if (!ed || ed.isDestroyed) return
        const { from, to } = ed.state.selection
        const selected = ed.state.doc.textBetween(from, to, ' ').trim()
        openMathNodeFromEditor(ed, 'mathInline', selected)
      },
      onInsertMathBlock: () => {
        const ed = editorRef.current
        if (!ed || ed.isDestroyed) return
        const { from, to } = ed.state.selection
        const selected = ed.state.doc.textBetween(from, to, ' ').trim()
        openMathNodeFromEditor(ed, 'mathBlock', selected)
      },
    })
    setSlashStickerOpener(() => setStickerOpen(true))
    setSlashSymbolOpener(() => setSymbolOpen(true))
    setSlashTableOpener(() => setTablePickerOpen(true))
    setSlashNoteOpener(() => getAnnotationBridge()?.addStickyNote())
    setSlashTemplateOpener(() => setTemplateOpen(true))
    return () => {
      setSlashStickerOpener(null)
      setSlashSymbolOpener(null)
      setSlashTableOpener(null)
      setSlashNoteOpener(null)
      setSlashTemplateOpener(null)
    }
  }, [])

  useEffect(() => {
    setDrawingYDocGetter(() => yDoc ?? null)
    return () => setDrawingYDocGetter(null)
  }, [yDoc])

  const spellLang = lang ?? (i18n.language?.slice(0, 2) || 'en')

  const extensions = useMemo(
    () =>
      createPageEditorExtensions({
        pageId,
        fragment,
        yDoc,
        placeholder: canEdit ? t('pages.editor.placeholder') : undefined,
        onFindStateChange: (next) => setFindState(next),
        charLimit,
        onCharLimit: () => onCharLimitRef.current?.(),
        ...(charLimit ? { onTocUpdate: () => undefined } : {}),
      }),
    // Rebuilt cleanly on page / mode switch via outer key & dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pageId, fragment, yDoc],
  )

  const editor = useEditor(
    {
      extensions,
      content: fragment ? undefined : (staticContent ?? EMPTY_PAGE_DOC),
      editable: canEdit,
      editorProps: {
        attributes: {
          class: externalUndo
            ? 'mynota-prosemirror focus:outline-none'
            : 'mynota-prosemirror focus:outline-none min-h-[52vh]',
          dir: 'auto',
          spellcheck: 'true',
          lang: spellLang,
          'aria-label': t('pages.editor.bodyLabel'),
        },
      },
      onUpdate: ({ editor: ed, transaction }) => {
        if (!canEditRef.current) return
        // Only snapshot local edits from this device so peers do not duplicate writes.
        if (isChangeOrigin(transaction)) return
        undoCoordRef.current?.recordAction('text')
        onJsonChangeRef.current?.(ed.getJSON() as PageJsonContent)
      },
    },
    [pageId, fragment],
  )

  useEffect(() => {
    editorRef.current = editor ?? null
    onEditorReady?.(editor ?? null)
    return () => {
      editorRef.current = null
      onEditorReady?.(null)
    }
  }, [editor, onEditorReady])

  // Interleaved dual-stack undo across editor text and `ann` Y.Map annotations.
  useEffect(() => {
    if (!yDoc || !editor || editor.isDestroyed || externalUndo) {
      undoCoordRef.current = null
      return
    }
    const coord = new PageUndoCoordinator(yDoc, {
      onTextUndo: () => editor.commands.undo(),
      onTextRedo: () => editor.commands.redo(),
    })
    undoCoordRef.current = coord

    const onKeyDown = (e: KeyboardEvent) => {
      if (!canEditRef.current) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const mod = e.metaKey || e.ctrlKey
      if (!mod || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        if (coord.canUndo) {
          e.preventDefault()
          e.stopPropagation()
          coord.undo()
        }
      } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
        if (coord.canRedo) {
          e.preventDefault()
          e.stopPropagation()
          coord.redo()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      coord.destroy()
      if (undoCoordRef.current === coord) undoCoordRef.current = null
    }
  }, [yDoc, editor, externalUndo])

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    if (editor.isEditable !== canEdit) {
      editor.setEditable(canEdit)
    }
  }, [editor, canEdit])

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.view.dom.setAttribute('lang', spellLang)
  }, [editor, spellLang])

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.view.dispatch(editor.state.tr.setMeta(cardSyntaxPluginKey, true))
  }, [editor, cardSyntax])

  useEffect(() => {
    setLinkedHeadingMapState({
      linksByUid: linkedNodesByUid ?? new Map(),
      label: t('pages.bridge.onTheMap'),
      onOpenNode: (nodeId) => onOpenRefRef.current?.('node', nodeId),
    })
    if (!editor || editor.isDestroyed) return
    editor.view.dispatch(editor.state.tr.setMeta(mapLinkDecorationsKey, true))
  }, [editor, linkedNodesByUid, t])

  useEffect(() => {
    if (!editor || editor.isDestroyed || fragment) return
    editor.commands.setContent(staticContent ?? EMPTY_PAGE_DOC, { emitUpdate: false })
  }, [editor, fragment, staticContent])

  // Auto-insert a Cornell block when picking paper='cornell' on an empty page.
  useEffect(() => {
    if (!editor || editor.isDestroyed || !canEdit || paper !== 'cornell' || externalUndo) return
    if (cornellInsertedForRef.current === pageId) return
    const doc = editor.state.doc
    const isEmpty =
      doc.childCount === 1 &&
      doc.firstChild?.type.name === 'paragraph' &&
      doc.firstChild.content.size === 0
    if (!isEmpty) return
    cornellInsertedForRef.current = pageId
    editor.commands.setContent({ type: 'doc', content: [buildCornellTemplateNode()] })
  }, [editor, canEdit, paper, pageId, externalUndo])

  // Scroll to and briefly flash target block when opened via `#uid` deep link.
  useEffect(() => {
    if (!editor || editor.isDestroyed || !scrollUid || lastFlashedRef.current === scrollUid) return
    const dom = editor.view.dom
    const target =
      dom.querySelector<HTMLElement>(`[data-id="${CSS.escape(scrollUid)}"]`) ??
      dom.querySelector<HTMLElement>(`[uid="${CSS.escape(scrollUid)}"]`)
    if (!target) return
    lastFlashedRef.current = scrollUid
    target.scrollIntoView({ block: 'center', behavior: 'smooth' })
    target.classList.add('mynota-block-flash')
    window.setTimeout(() => target.classList.remove('mynota-block-flash'), 1800)
  }, [editor, scrollUid])

  // Focus-on-this-block filter (shows only that block via CSS without mutating Yjs).
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const root = editor.view.dom
    const children = [...root.children] as HTMLElement[]
    if (!focusedUid) {
      root.classList.remove('mynota-focus-mode')
      for (const el of children) el.classList.remove('mynota-focused-block')
      return
    }
    root.classList.add('mynota-focus-mode')
    for (const el of children) {
      const match =
        el.getAttribute('data-id') === focusedUid ||
        el.getAttribute('uid') === focusedUid ||
        Boolean(el.querySelector(`[data-id="${CSS.escape(focusedUid)}"]`))
      el.classList.toggle('mynota-focused-block', match)
    }
  }, [editor, focusedUid])

  const editorMeta = useEditorState({
    editor,
    selector: (ctx) => {
      const ed = ctx.editor
      if (!ed) return { isEmptyLine: false, hasTaskList: false }
      const { $from } = ed.state.selection
      const isEmptyLine =
        $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0
      let hasTaskList = false
      ed.state.doc.descendants((n) => {
        if (n.type.name === 'taskList') {
          hasTaskList = true
          return false
        }
        return true
      })
      return { isEmptyLine, hasTaskList }
    },
  })

  useEffect(() => {
    onRegisterActions?.({
      openFind: () => setFindOpen(true),
      openShortcuts: () => setShortcutsOpen(true),
      undo: () => void undoCoordRef.current?.undo(),
      redo: () => void undoCoordRef.current?.redo(),
    })
  }, [onRegisterActions])

  const overlays = (
    <>
      <SuggestionPopover />
      <ShortcutsDialog
        open={shortcutsOpen}
        overrides={shortcutOverrides}
        onClose={() => setShortcutsOpen(false)}
      />
      <FormatCommandBar
        open={formatBarOpen}
        editor={editor}
        anchorRect={formatBarRect}
        overrides={shortcutOverrides}
        context={{
          openFind: () => setFindOpen(true),
          openShortcuts: () => setShortcutsOpen(true),
          openLink: () => setOpenLinkSignal((n) => n + 1),
          insertMathInline: () => {
            if (!editor || editor.isDestroyed) return
            const { from, to } = editor.state.selection
            openMathNodeFromEditor(editor, 'mathInline', editor.state.doc.textBetween(from, to, ' ').trim())
          },
          insertMathBlock: () => {
            if (!editor || editor.isDestroyed) return
            const { from, to } = editor.state.selection
            openMathNodeFromEditor(editor, 'mathBlock', editor.state.doc.textBetween(from, to, ' ').trim())
          },
        }}
        onClose={() => setFormatBarOpen(false)}
      />
      {editor && <MathEditorPopover editor={editor} />}
      {editor && (
        <SymbolPalette
          open={symbolOpen}
          mode="text"
          onClose={() => setSymbolOpen(false)}
          onPickSymbol={(entry) => {
            editor.chain().focus().insertContent(entry.glyph).run()
            setSymbolOpen(false)
          }}
          onPickTemplate={(snippet) => {
            editor.chain().focus().insertContent({ type: 'mathInline', attrs: { latex: snippet } }).run()
            setSymbolOpen(false)
          }}
        />
      )}
      {editor && (
        <TablePickerPopover
          open={tablePickerOpen}
          lang={spellLang}
          onClose={() => setTablePickerOpen(false)}
          onInsert={(tableNode) => {
            editor.chain().focus().insertContent(tableNode).run()
          }}
        />
      )}
      {editor && (
        <StickerPicker
          open={stickerOpen}
          onClose={() => setStickerOpen(false)}
          onPick={(st) => {
            editor
              .chain()
              .focus()
              .insertContent([{ type: 'sticker', attrs: st }, { type: 'text', text: ' ' }])
              .run()
          }}
          onPlaceOnPage={
            yDoc
              ? (st) => {
                  getAnnotationBridge()?.placeSticker(st)
                }
              : undefined
          }
        />
      )}
      {editor && (
        <TemplateGalleryDialog
          open={templateOpen}
          mode="insert"
          onClose={() => setTemplateOpen(false)}
          onApply={(payload) => {
            const blocks = payload.contentJson.content ?? []
            if (blocks.length > 0) {
              editor.chain().focus().insertContent(blocks).run()
            }
            if (Object.keys(payload.settings).length > 0) {
              onApplyTemplateSettingsRef.current?.(payload.settings)
            }
          }}
        />
      )}
    </>
  )

  return (
    <div className="mynota-editor relative">
      {focusedUid && (
        <div className="mynota-print-hide mb-2 flex items-center">
          <button
            type="button"
            onClick={() => setFocusedUid(null)}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-neo border border-[var(--nb-a,#121c1b22)] bg-[var(--nb-b,#f2ecdf)] px-2.5 text-xs font-bold text-[var(--nb-ink,#121c1b)] hover:bg-[var(--nb-hl,#fde68a)]"
          >
            <Crosshair size={12} aria-hidden />
            <span className="max-w-44 truncate">
              {t('pages.editor.exitFocus', { block: focusedLabel || t('pages.slash.text') })}
            </span>
          </button>
        </div>
      )}

      {editor && (
        <FindBar
          editor={editor}
          open={findOpen}
          state={findState}
          onClose={() => setFindOpen(false)}
        />
      )}

      {/* Touch floating "+" button on empty paragraphs */}
      {canEdit && editor && editorMeta?.isEmptyLine && (
        <button
          type="button"
          aria-label={t('pages.slash.label')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().insertContent('/').run()}
          className="mynota-print-hide mb-2 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border-2 border-[var(--nb-a,#121c1b33)] bg-[var(--nb-b,#fbf7ee)] text-[var(--nb-ink,#121c1b)] sm:hidden"
        >
          <Plus size={18} aria-hidden />
        </button>
      )}

      {canEdit && editor && (
        <>
          <DragHandle
            editor={editor}
            onNodeChange={({ node, pos }) => {
              if (!node) {
                setHoveredBlock(null)
                return
              }
              const uid = typeof node.attrs?.uid === 'string' ? node.attrs.uid : ''
              setHoveredBlock({
                pos,
                uid,
                label: node.textContent.slice(0, 40),
                type: node.type.name,
                deco: (node.attrs?.deco as HeadingDeco | undefined) ?? 'none',
                hrStyle: (node.attrs?.style as DividerStyle | undefined) ?? 'line',
                align: (node.attrs?.align as TextAlignValue | null | undefined) ?? null,
                blockAlign: (node.attrs?.blockAlign as BlockAlignValue | null | undefined) ?? null,
              })
            }}
          >
            <div className="mynota-print-hide relative flex items-center gap-0.5 pe-1">
              <button
                type="button"
                aria-label={t('pages.editor.dragBlock')}
                title={t('pages.editor.dragBlock')}
                onClick={() => setHandleMenuOpen((o) => !o)}
                className="flex h-7 w-5 cursor-grab items-center justify-center rounded text-[var(--nb-ink-muted,#8c9693)] hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)] active:cursor-grabbing"
              >
                <GripVertical size={14} aria-hidden />
              </button>
              {handleMenuOpen && hoveredBlock && (
                <>
                  <button
                    type="button"
                    aria-hidden
                    tabIndex={-1}
                    onClick={() => setHandleMenuOpen(false)}
                    className="fixed inset-0 z-[var(--z-toolbar,30)] cursor-default"
                  />
                  <div
                    role="menu"
                    className="absolute start-0 top-8 z-[var(--z-popover,40)] w-44 rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow"
                  >
                    {hoveredBlock.uid && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setFocusedUid(hoveredBlock.uid)
                          setFocusedLabel(hoveredBlock.label)
                          setHandleMenuOpen(false)
                        }}
                        className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                      >
                        <Crosshair size={13} aria-hidden />
                        <span>{t('pages.editor.focusBlock')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        moveDoneTodosToBottom(editor)
                        setHandleMenuOpen(false)
                      }}
                      className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                    >
                      <ArrowDownUp size={13} aria-hidden />
                      <span>{t('pages.editor.moveDoneBottom')}</span>
                    </button>

                    {hoveredBlock.type === 'heading' && (
                      <div className="mt-1 border-t border-line-subtle pt-1">
                        <div className="px-2 py-1 text-[10px] font-bold text-ink-faint uppercase">
                          {t('pages.editor.headingStyle')}
                        </div>
                        <div className="grid grid-cols-2 gap-0.5 px-1 pb-1">
                          {HEADING_DECOS.map((deco) => (
                            <button
                              key={deco}
                              type="button"
                              onClick={() => {
                                const node = editor.state.doc.nodeAt(hoveredBlock.pos)
                                if (node) {
                                  editor.view.dispatch(
                                    editor.state.tr.setNodeMarkup(hoveredBlock.pos, undefined, {
                                      ...node.attrs,
                                      deco,
                                    }),
                                  )
                                }
                                setHandleMenuOpen(false)
                              }}
                              className={
                                hoveredBlock.deco === deco
                                  ? 'h-7 cursor-pointer rounded bg-selected px-2 text-start text-[11px] font-bold text-selected-ink'
                                  : 'h-7 cursor-pointer rounded px-2 text-start text-[11px] font-semibold hover:bg-paper-sunken'
                              }
                            >
                              {t(`pages.editor.headingDecos.${deco}`)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {hoveredBlock.type === 'horizontalRule' && (
                      <div className="mt-1 border-t border-line-subtle pt-1">
                        <div className="px-2 py-1 text-[10px] font-bold text-ink-faint uppercase">
                          {t('pages.editor.dividerStyle')}
                        </div>
                        <div className="grid grid-cols-2 gap-0.5 px-1 pb-1">
                          {DIVIDER_STYLES.map((style) => (
                            <button
                              key={style}
                              type="button"
                              onClick={() => {
                                const node = editor.state.doc.nodeAt(hoveredBlock.pos)
                                if (node) {
                                  editor.view.dispatch(
                                    editor.state.tr.setNodeMarkup(hoveredBlock.pos, undefined, {
                                      ...node.attrs,
                                      style,
                                    }),
                                  )
                                }
                                setHandleMenuOpen(false)
                              }}
                              className={
                                hoveredBlock.hrStyle === style
                                  ? 'h-7 cursor-pointer rounded bg-selected px-2 text-start text-[11px] font-bold text-selected-ink'
                                  : 'h-7 cursor-pointer rounded px-2 text-start text-[11px] font-semibold hover:bg-paper-sunken'
                              }
                            >
                              {t(`pages.editor.dividerStyles.${style}`)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {(TEXT_ALIGN_NODE_TYPES as readonly string[]).includes(hoveredBlock.type) && (
                      <div className="mt-1 border-t border-line-subtle pt-1">
                        <div className="grid grid-cols-4 gap-0.5 px-1 pb-1">
                          {(
                            [
                              { key: 'left', icon: AlignLeft, label: t('pages.format.alignLeft') },
                              { key: 'center', icon: AlignCenter, label: t('pages.format.alignCenter') },
                              { key: 'right', icon: AlignRight, label: t('pages.format.alignRight') },
                              { key: 'justify', icon: AlignJustify, label: t('pages.format.alignJustify') },
                            ] as const
                          ).map(({ key, icon: Icon, label }) => {
                            const logical = physicalToLogicalAlign(key, getActiveBlockDir(editor))
                            return (
                              <button
                                key={key}
                                type="button"
                                aria-label={label}
                                title={label}
                                onClick={() => {
                                  const node = editor.state.doc.nodeAt(hoveredBlock.pos)
                                  if (node) {
                                    editor.view.dispatch(
                                      editor.state.tr.setNodeMarkup(hoveredBlock.pos, undefined, {
                                        ...node.attrs,
                                        align: logical,
                                      }),
                                    )
                                  }
                                  setHandleMenuOpen(false)
                                }}
                                className={
                                  hoveredBlock.align === logical
                                    ? 'flex h-7 cursor-pointer items-center justify-center rounded bg-selected text-selected-ink'
                                    : 'flex h-7 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken'
                                }
                              >
                                <Icon size={13} aria-hidden />
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {(BLOCK_ALIGN_NODE_TYPES as readonly string[]).includes(hoveredBlock.type) && (
                      <div className="mt-1 border-t border-line-subtle pt-1">
                        <div className="grid grid-cols-4 gap-0.5 px-1 pb-1">
                          {(['start', 'center', 'end', 'full'] as const).map((ba) => (
                            <button
                              key={ba}
                              type="button"
                              onClick={() => {
                                const node = editor.state.doc.nodeAt(hoveredBlock.pos)
                                if (node) {
                                  editor.view.dispatch(
                                    editor.state.tr.setNodeMarkup(hoveredBlock.pos, undefined, {
                                      ...node.attrs,
                                      blockAlign: ba === hoveredBlock.blockAlign ? null : ba,
                                    }),
                                  )
                                }
                                setHandleMenuOpen(false)
                              }}
                              className={
                                hoveredBlock.blockAlign === ba
                                  ? 'h-7 cursor-pointer rounded bg-selected text-[10px] font-bold text-selected-ink capitalize'
                                  : 'h-7 cursor-pointer rounded text-[10px] font-semibold capitalize hover:bg-paper-sunken'
                              }
                            >
                              {ba}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </DragHandle>

          <SelectionToolbar
            editor={editor}
            overrides={shortcutOverrides}
            openLinkSignal={openLinkSignal}
            onSendToMap={onSendSelectionToMap}
            onOpenAiTools={onOpenAiTools}
          />
          <div className="mynota-mobile-accessory mynota-print-hide">
            <MobileAccessoryBar editor={editor} />
          </div>
        </>
      )}

      {canEdit && editor && <TableToolbar editor={editor} />}
      <EditorContent editor={editor} />
      {overlayHost ? createPortal(overlays, overlayHost) : overlays}
    </div>
  )
}
