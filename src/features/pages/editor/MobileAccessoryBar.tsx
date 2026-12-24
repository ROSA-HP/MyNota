import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import {
  ALargeSmall,
  AlignCenter,
  Camera,
  Image as ImageIcon,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckSquare,
  Highlighter,
  Indent,
  Italic,
  List,
  Outdent,
  Palette,
  Redo2,
  Sigma,
  Slash,
  Sparkles,
  Undo2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { indentBlock, outdentBlock } from './blockCommands'
import {
  FONT_SIZE_STEPS,
  getActiveBlockDir,
  getActiveFontSize,
  getActiveTextAlign,
  logicalToPhysicalAlign,
  physicalToLogicalAlign,
  setActiveFontSize,
  setActiveTextAlign,
  type FontSizeStep,
} from './formattingExtensions'
import { insertImages } from '../media/ImageNode'
import { pickImages } from '../media/imageUploads'
import { imagesAllowed, openMathNodeFromEditor, openSymbolPicker } from './slashRegistry'
import { HIGHLIGHT_COLORS, type HighlightColor } from './tokens'
import {
  TEXT_INK_SHORTCUT_ORDER,
  resolveTextInkCss,
  setLastHighlight,
  setLastTextColor,
} from '../shortcuts/colorPrefs'

type Sheet = null | 'color' | 'highlight' | 'size' | 'align'

/**
 * Touch-screen keyboard accessory bar positioned via `visualViewport` above the on-screen keyboard.
 * All tap targets are at least 40px, with compact formatting sheets anchored inside the same bar.
 */
export function MobileAccessoryBar({ editor }: { editor: Editor }) {
  const { t } = useTranslation()
  const [bottom, setBottom] = useState(0)
  const [isTouch, setIsTouch] = useState(false)
  const [sheet, setSheet] = useState<Sheet>(null)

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

  const btn = (active = false) =>
    cn(
      'inline-flex h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-neo text-ink hover:bg-paper-sunken active:bg-selected active:text-selected-ink',
      active && 'bg-selected text-selected-ink',
    )

  const toggleSheet = (next: Sheet) => setSheet((cur) => (cur === next ? null : next))
  const currentSize = getActiveFontSize(editor)
  const dir = getActiveBlockDir(editor)
  const physicalAlign = logicalToPhysicalAlign(getActiveTextAlign(editor), dir)

  return (
    <div
      style={{ bottom }}
      data-buddy-avoid
      className="fixed inset-x-0 z-[var(--z-popover,40)] sm:hidden"
    >
      {sheet && (
        <div className="border-t-2 border-line bg-surface-overlay px-3 py-2.5 text-ink neo-shadow">
          {sheet === 'color' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label={t('pages.format.inkDefault')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editor.chain().focus().unsetTextColor().run()
                  setSheet(null)
                }}
                className="flex h-10 min-w-10 cursor-pointer items-center justify-center rounded-full border-2 border-line bg-paper text-sm font-black text-ink"
              >
                A
              </button>
              {TEXT_INK_SHORTCUT_ORDER.map((token) => (
                <button
                  key={token}
                  type="button"
                  aria-label={token}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    editor.chain().focus().setTextColor(token).run()
                    setLastTextColor(token)
                    setSheet(null)
                  }}
                  style={{ color: resolveTextInkCss(token) }}
                  className="flex h-10 min-w-10 cursor-pointer items-center justify-center rounded-full border-2 border-line-soft bg-paper text-sm font-black"
                >
                  A
                </button>
              ))}
            </div>
          )}

          {sheet === 'highlight' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label="palette"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editor.chain().focus().setHighlight({ color: 'palette', style: 'marker' }).run()
                  setLastHighlight('palette', 'marker')
                  setSheet(null)
                }}
                style={{ backgroundColor: 'var(--nb-hl, var(--ch-yellow))' }}
                className="size-10 cursor-pointer rounded-full border-2 border-line-soft"
              />
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.token}
                  type="button"
                  aria-label={c.token}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    editor
                      .chain()
                      .focus()
                      .setHighlight({ color: c.token as HighlightColor, style: 'marker' })
                      .run()
                    setLastHighlight(c.token, 'marker')
                    setSheet(null)
                  }}
                  style={{ backgroundColor: c.cssVar }}
                  className="size-10 cursor-pointer rounded-full border-2 border-line-soft"
                />
              ))}
              <button
                type="button"
                aria-label={t('pages.format.hlNone')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editor.chain().focus().unsetHighlight().run()
                  setSheet(null)
                }}
                className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full border-2 border-line-soft text-sm font-bold"
              >
                ×
              </button>
            </div>
          )}

          {sheet === 'size' && (
            <div className="grid grid-cols-6 gap-1.5">
              {FONT_SIZE_STEPS.map((sz: FontSizeStep) => (
                <button
                  key={sz}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setActiveFontSize(editor, sz)
                    setSheet(null)
                  }}
                  className={cn(
                    'flex h-10 cursor-pointer items-center justify-center rounded-neo border text-xs font-bold uppercase',
                    currentSize === sz
                      ? 'border-line bg-selected text-selected-ink'
                      : 'border-line-soft bg-paper text-ink',
                  )}
                >
                  {t(`pages.format.size_${sz}`)}
                </button>
              ))}
            </div>
          )}

          {sheet === 'align' && (
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { key: 'left', icon: AlignLeft, label: t('pages.format.alignLeft') },
                  { key: 'center', icon: AlignCenter, label: t('pages.format.alignCenter') },
                  { key: 'right', icon: AlignRight, label: t('pages.format.alignRight') },
                  { key: 'justify', icon: AlignJustify, label: t('pages.format.alignJustify') },
                ] as const
              ).map(({ key, icon: Icon, label }) => (
                <button
                  key={key}
                  type="button"
                  aria-label={label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setActiveTextAlign(editor, physicalToLogicalAlign(key, dir))
                    setSheet(null)
                  }}
                  className={cn(
                    'flex h-10 cursor-pointer items-center justify-center rounded-neo border',
                    physicalAlign === key
                      ? 'border-line bg-selected text-selected-ink'
                      : 'border-line-soft bg-paper text-ink',
                  )}
                >
                  <Icon size={18} aria-hidden />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div
        role="toolbar"
        aria-label={t('pages.editor.mobileToolbar')}
        className="flex items-center gap-1 overflow-x-auto border-t-2 border-line bg-surface px-2 py-1.5 neo-shadow [scrollbar-width:none]"
      >
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.editor.bold')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.editor.italic')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(sheet === 'color')}
          aria-label={t('pages.editor.textColor')}
          aria-expanded={sheet === 'color'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleSheet('color')}
        >
          <Palette size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(sheet === 'highlight')}
          aria-label={t('pages.editor.highlight')}
          aria-expanded={sheet === 'highlight'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleSheet('highlight')}
        >
          <Highlighter size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(sheet === 'size')}
          aria-label={t('pages.format.sizeUp')}
          aria-expanded={sheet === 'size'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleSheet('size')}
        >
          <ALargeSmall size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(sheet === 'align')}
          aria-label={t('pages.format.alignLeft')}
          aria-expanded={sheet === 'align'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleSheet('align')}
        >
          <AlignLeft size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.editor.bulletList')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.slash.todo')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
        >
          <CheckSquare size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.editor.indent')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => indentBlock(editor)}
        >
          <Indent size={18} className="rtl:-scale-x-100" aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.editor.outdent')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => outdentBlock(editor)}
        >
          <Outdent size={18} className="rtl:-scale-x-100" aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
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
          className={btn(false)}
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
          className={btn(false)}
          aria-label={t('pages.math.inlineMathAction')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => openMathNodeFromEditor(editor, 'mathInline', '')}
        >
          <Sigma size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.slash.symbol')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => openSymbolPicker()}
        >
          <Sparkles size={18} aria-hidden />
        </button>
        {imagesAllowed() ? (
          <>
            <button
              type="button"
              className={btn(false)}
              aria-label={t('pages.slash.image')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pickImages((files) => insertImages(editor, files))}
            >
              <ImageIcon size={18} aria-hidden />
            </button>
            <button
              type="button"
              className={btn(false)}
              aria-label={t('pages.slash.camera')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pickImages((files) => insertImages(editor, files), { camera: true, multiple: false })}
            >
              <Camera size={18} aria-hidden />
            </button>
          </>
        ) : null}
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.slash.label')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().insertContent('/').run()}
        >
          <Slash size={18} aria-hidden />
        </button>
      </div>
    </div>
  )
}
