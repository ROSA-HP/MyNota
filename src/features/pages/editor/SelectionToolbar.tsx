import { useEffect, useMemo, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import {
  AlertTriangle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Code,
  ExternalLink,
  Highlighter,
  Italic,
  Link2,
  Minus,
  MoreHorizontal,
  MoveUpRight,
  Network,
  Plus,
  RectangleHorizontal,
  RemoveFormatting,
  Sigma,
  Table2,
  Sparkles,
  Strikethrough,
  Subscript,
  Superscript,
  Trash2,
  Type,
  Underline,
} from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { PAGE_AI_ACTIONS, type PageAiAction } from '@/ai/schemas/pageAi'
import { useAiKey } from '@/features/settings/aiKeyStore'
import { toast } from '@/components/ui/toast'
import { cn } from '@/lib/cn'
import type { PageJsonContent } from '@/lib/database.types'
import { getAnnotationBridge } from '../annotations/AnnotationOverlay'
import {
  FONT_FAMILY_TOKENS,
  FONT_SIZE_STEPS,
  getActiveBlockDir,
  getActiveFontFamily,
  getActiveFontSize,
  getActiveTextAlign,
  logicalToPhysicalAlign,
  physicalToLogicalAlign,
  setActiveFontFamily,
  setActiveFontSize,
  setActiveTextAlign,
  stepFontSize,
  type FontFamilyToken,
  type FontSizeStep,
} from './formattingExtensions'
import { mathEditorBridge } from './MathNodes'
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_STYLES,
  type HighlightColor,
  type HighlightStyle,
} from './tokens'
import {
  contrastRatio,
  getLastHighlight,
  getLastTextColor,
  getRecentColors,
  isValidHexColor,
  normalizeHexColor,
  resolveHighlightCss,
  resolveTextInkCss,
  setLastHighlight,
  setLastTextColor,
} from '../shortcuts/colorPrefs'
import {
  getFormattedShortcut,
  type ShortcutOverrides,
} from '../shortcuts/registry'
import { linesToTable } from './tableTools'
import { validateSafeUrl } from './url'

type OpenPopover = null | 'turn' | 'color' | 'highlight' | 'size' | 'align' | 'link' | 'more' | 'ai'

function selectionToPageDoc(editor: Editor): PageJsonContent {
  const { from, to } = editor.state.selection
  const slice = editor.state.doc.slice(from, to)
  const raw = (slice.content.toJSON() as PageJsonContent[] | null) ?? []
  const hasBlock = raw.some(
    (n) =>
      n.type === 'paragraph' ||
      n.type === 'heading' ||
      n.type === 'bulletList' ||
      n.type === 'orderedList' ||
      n.type === 'taskList' ||
      n.type === 'blockquote' ||
      n.type === 'callout' ||
      n.type === 'table' ||
      n.type === 'mathBlock' ||
      n.type === 'flowChain',
  )
  return hasBlock
    ? { type: 'doc', content: raw }
    : { type: 'doc', content: [{ type: 'paragraph', content: raw }] }
}

function tip(label: string, shortcut: string): string {
  return shortcut ? `${label} (${shortcut})` : label
}

export function SelectionToolbar({
  editor,
  overrides,
  openLinkSignal = 0,
  onSendToMap,
  onOpenAiTools,
}: {
  editor: Editor
  overrides?: ShortcutOverrides
  openLinkSignal?: number
  onSendToMap?: (selectionDoc: PageJsonContent) => void
  onOpenAiTools?: (
    range: { from: number; to: number },
    selectedText: string,
    initialAction?: PageAiAction,
  ) => void
}) {
  const { t } = useTranslation()
  const hasAiKey = useAiKey((s) => Boolean(s.key))
  const [popover, setPopover] = useState<OpenPopover>(null)
  const [linkDraft, setLinkDraft] = useState('')
  const [linkError, setLinkError] = useState(false)
  const [customHex, setCustomHex] = useState('')
  const [lastText, setLastText] = useState<string>(() => getLastTextColor())
  const [lastHl, setLastHl] = useState(() => getLastHighlight())
  const [isTouch, setIsTouch] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)')
    const sync = () => setIsTouch(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const [prevOpenLinkSignal, setPrevOpenLinkSignal] = useState(openLinkSignal)

  if (openLinkSignal !== prevOpenLinkSignal) {
    setPrevOpenLinkSignal(openLinkSignal)
    if (openLinkSignal > 0) {
      setLinkDraft(String(editor.getAttributes('link').href ?? ''))
      setLinkError(false)
      setPopover('link')
    }
  }

  const state = useEditorState({
    editor,
    selector: (ctx) => {
      const ed = ctx.editor
      if (!ed) return null
      const href = String(ed.getAttributes('link').href ?? '')
      const hlColor = ed.isActive('highlight')
        ? String(ed.getAttributes('highlight').color ?? 'yellow')
        : ''
      const hlStyle = ed.isActive('highlight')
        ? (String(ed.getAttributes('highlight').style ?? 'marker') as HighlightStyle)
        : 'marker'
      const ink = ed.isActive('textColor')
        ? String(ed.getAttributes('textColor').ink ?? 'default')
        : 'default'
      const fontSize = getActiveFontSize(ed)
      const fontFamily = getActiveFontFamily(ed)
      const align = getActiveTextAlign(ed)
      const dir = getActiveBlockDir(ed)
      const physicalAlign = logicalToPhysicalAlign(align, dir)
      let blockLabel: string = t('pages.slash.text')
      if (ed.isActive('heading', { level: 1 })) blockLabel = t('pages.slash.h1')
      else if (ed.isActive('heading', { level: 2 })) blockLabel = t('pages.slash.h2')
      else if (ed.isActive('heading', { level: 3 })) blockLabel = t('pages.slash.h3')
      else if (ed.isActive('heading', { level: 4 })) blockLabel = t('pages.slash.h4')
      else if (ed.isActive('blockquote')) blockLabel = t('pages.slash.quote')
      else if (ed.isActive('codeBlock')) blockLabel = t('pages.slash.code')
      return {
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        underline: ed.isActive('underline'),
        strike: ed.isActive('strike'),
        code: ed.isActive('code'),
        sub: ed.isActive('subscript'),
        sup: ed.isActive('superscript'),
        link: ed.isActive('link'),
        href,
        hlColor,
        hlStyle,
        ink,
        fontSize,
        fontFamily,
        align,
        dir,
        physicalAlign,
        blockLabel,
      }
    },
  })

  const sc = useMemo(
    () => ({
      bold: getFormattedShortcut('text.bold', overrides),
      italic: getFormattedShortcut('text.italic', overrides),
      underline: getFormattedShortcut('text.underline', overrides),
      strike: getFormattedShortcut('text.strike', overrides),
      code: getFormattedShortcut('text.code', overrides),
      sub: getFormattedShortcut('text.subscript', overrides),
      sup: getFormattedShortcut('text.superscript', overrides),
      link: getFormattedShortcut('text.link', overrides),
      clear: getFormattedShortcut('text.clearFormatting', overrides),
      sizeUp: getFormattedShortcut('size.up', overrides),
      sizeDown: getFormattedShortcut('size.down', overrides),
      sizeReset: getFormattedShortcut('size.reset', overrides),
      alignLeft: getFormattedShortcut('align.left', overrides),
      alignCenter: getFormattedShortcut('align.center', overrides),
      alignRight: getFormattedShortcut('align.right', overrides),
      alignJustify: getFormattedShortcut('align.justify', overrides),
      mathInline: getFormattedShortcut('math.inline', overrides),
      repeatColor: getFormattedShortcut('color.repeat', overrides),
    }),
    [overrides],
  )

  const recentTextColors = useMemo(
    () => (popover === 'color' ? getRecentColors().filter((c) => c.kind === 'text') : []),
    [popover],
  )
  const recentHighlights = useMemo(
    () => (popover === 'highlight' ? getRecentColors().filter((c) => c.kind === 'highlight') : []),
    [popover],
  )

  const normalizedCustomHex = normalizeHexColor(customHex)
  const customHexContrast = normalizedCustomHex
    ? contrastRatio(normalizedCustomHex, '#ffffff')
    : null

  if (!editor.isEditable) return null

  const btn = (active: boolean) =>
    cn(
      'inline-flex h-8 min-w-7 shrink-0 cursor-pointer items-center justify-center rounded-md px-1.5 text-xs font-bold transition-colors',
      active ? 'bg-selected text-selected-ink' : 'text-ink hover:bg-paper-sunken',
    )

  const togglePopover = (next: OpenPopover) => {
    if (next === 'link' && popover !== 'link') {
      setLinkDraft(state?.href ?? '')
      setLinkError(false)
    }
    setPopover((cur) => (cur === next ? null : next))
  }

  const applyTextColor = (value: string) => {
    if (value === 'default') {
      editor.chain().focus().unsetTextColor().run()
    } else {
      editor.chain().focus().setTextColor(value).run()
      setLastTextColor(value)
      setLastText(value)
    }
  }

  const applyHighlight = (color: string, style: HighlightStyle) => {
    editor
      .chain()
      .focus()
      .setHighlight({ color: color as HighlightColor, style })
      .run()
    setLastHighlight(color, style)
    setLastHl({ color, style })
  }

  const applyCustomHex = () => {
    const norm = normalizeHexColor(customHex)
    if (!norm) return
    applyTextColor(norm)
    setCustomHex('')
    setPopover(null)
  }

  const applyLink = () => {
    const trimmed = linkDraft.trim()
    if (!trimmed) {
      editor.chain().focus().unsetLink().run()
      setPopover(null)
      return
    }
    const safe = validateSafeUrl(trimmed)
    if (!safe) {
      setLinkError(true)
      return
    }
    editor
      .chain()
      .focus()
      .setLink({ href: safe, target: '_blank', rel: 'noopener noreferrer' })
      .run()
    setPopover(null)
  }

  const openInlineMathFromSelection = () => {
    const { from, to } = editor.state.selection
    const selectedText = editor.state.doc.textBetween(from, to, ' ').trim()
    const mathType = editor.state.schema.nodes.mathInline
    if (!mathType) return
    const node = mathType.create({ latex: selectedText })
    const tr = editor.state.tr.replaceRangeWith(from, to, node)
    editor.view.dispatch(tr)
    setPopover(null)
    window.setTimeout(() => {
      const dom = editor.view.nodeDOM(from)
      mathEditorBridge.open({
        pos: from,
        kind: 'mathInline',
        latex: selectedText,
        ink: 'default',
        box: 'none',
        label: false,
        rect: dom instanceof HTMLElement ? dom.getBoundingClientRect() : null,
      })
    }, 10)
  }

  const ActiveAlignIcon =
    state?.physicalAlign === 'center'
      ? AlignCenter
      : state?.physicalAlign === 'right'
        ? AlignRight
        : state?.physicalAlign === 'justify'
          ? AlignJustify
          : AlignLeft

  const textInkSwatches: Array<{ token: string; labelKey: string }> = [
    { token: 'ink-red', labelKey: 'pages.format.inkRed' },
    { token: 'ink-blue', labelKey: 'pages.format.inkBlue' },
    { token: 'ink-green', labelKey: 'pages.format.inkGreen' },
    { token: 'ink-purple', labelKey: 'pages.format.inkPurple' },
    { token: 'ink-teal', labelKey: 'pages.format.inkTeal' },
    { token: 'ink-orange', labelKey: 'pages.format.inkOrange' },
    { token: 'ink-grey', labelKey: 'pages.format.inkGrey' },
    { token: 'ink-accent', labelKey: 'pages.format.inkAccent' },
  ]

  const currentTextBarColor =
    state?.ink && state.ink !== 'default'
      ? resolveTextInkCss(state.ink)
      : resolveTextInkCss(lastText)
  const currentHlBarColor = state?.hlColor
    ? resolveHighlightCss(state.hlColor)
    : resolveHighlightCss(lastHl.color)

  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: isTouch ? 'bottom' : 'top', offset: 8 }}
      shouldShow={({ state: st, editor: ed }) => {
        if (!ed.isEditable) return false
        const { from, to, empty } = st.selection
        if (empty || from === to) return false
        if ('node' in st.selection) return false
        if (st.selection.$from.parent.type.name === 'codeBlock') return false
        return true
      }}
      className="z-[var(--z-popover,40)]"
    >
      <div className="relative flex max-w-[94vw] items-center gap-0.5 overflow-x-auto rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow [scrollbar-width:none]">
        {/* Turn into */}
        <button
          type="button"
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-bold hover:bg-paper-sunken"
          aria-expanded={popover === 'turn'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => togglePopover('turn')}
        >
          <span className="max-w-20 truncate">{state?.blockLabel}</span>
          <ChevronDown size={13} aria-hidden />
        </button>

        <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-line-subtle" />

        {/* B I U S */}
        <button
          type="button"
          className={btn(state?.bold ?? false)}
          aria-label={t('pages.editor.bold')}
          title={tip(t('pages.editor.bold'), sc.bold)}
          aria-pressed={state?.bold ?? false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(state?.italic ?? false)}
          aria-label={t('pages.editor.italic')}
          title={tip(t('pages.editor.italic'), sc.italic)}
          aria-pressed={state?.italic ?? false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(state?.underline ?? false)}
          aria-label={t('pages.editor.underline')}
          title={tip(t('pages.editor.underline'), sc.underline)}
          aria-pressed={state?.underline ?? false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <Underline size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(state?.strike ?? false)}
          aria-label={t('pages.editor.strike')}
          title={tip(t('pages.editor.strike'), sc.strike)}
          aria-pressed={state?.strike ?? false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough size={14} aria-hidden />
        </button>

        <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-line-subtle" />

        {/* Text colour split button */}
        <div className="inline-flex shrink-0 items-center rounded-md">
          <button
            type="button"
            className={cn(btn(Boolean(state?.ink && state.ink !== 'default')), 'rounded-e-none px-1.5')}
            aria-label={t('pages.editor.textColor')}
            title={tip(t('pages.editor.textColor'), sc.repeatColor)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyTextColor(lastText)}
          >
            <span className="flex flex-col items-center leading-none">
              <span className="text-[12px] font-black">A</span>
              <span
                aria-hidden
                className="mt-0.5 h-1 w-3.5 rounded-full"
                style={{ backgroundColor: currentTextBarColor }}
              />
            </span>
          </button>
          <button
            type="button"
            className={cn(btn(popover === 'color'), 'min-w-4 rounded-s-none px-0.5')}
            aria-label={`${t('pages.editor.textColor')} ▾`}
            aria-expanded={popover === 'color'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('color')}
          >
            <ChevronDown size={11} aria-hidden />
          </button>
        </div>

        {/* Highlight split button */}
        <div className="inline-flex shrink-0 items-center rounded-md">
          <button
            type="button"
            className={cn(btn(Boolean(state?.hlColor)), 'rounded-e-none px-1.5')}
            aria-label={t('pages.editor.highlight')}
            title={tip(t('pages.editor.highlight'), sc.repeatColor)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyHighlight(lastHl.color, lastHl.style)}
          >
            <span className="flex flex-col items-center leading-none">
              <Highlighter size={13} aria-hidden />
              <span
                aria-hidden
                className="mt-0.5 h-1 w-3.5 rounded-full"
                style={{ backgroundColor: currentHlBarColor }}
              />
            </span>
          </button>
          <button
            type="button"
            className={cn(btn(popover === 'highlight'), 'min-w-4 rounded-s-none px-0.5')}
            aria-label={`${t('pages.editor.highlight')} ▾`}
            aria-expanded={popover === 'highlight'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('highlight')}
          >
            <ChevronDown size={11} aria-hidden />
          </button>
        </div>

        <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-line-subtle" />

        {/* Text size stepper */}
        <div className="inline-flex shrink-0 items-center">
          <button
            type="button"
            className={cn(btn(false), 'min-w-6 px-1')}
            aria-label={t('pages.format.sizeDown')}
            title={tip(t('pages.format.sizeDown'), sc.sizeDown)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setActiveFontSize(editor, stepFontSize(state?.fontSize, -1))}
          >
            <Minus size={12} aria-hidden />
          </button>
          <button
            type="button"
            className={cn(btn(popover === 'size' || (state?.fontSize !== 'm')), 'min-w-7 px-1 text-[11px] uppercase')}
            aria-label={t('pages.format.sizeReset')}
            title={tip(t(`pages.format.size_${state?.fontSize ?? 'm'}`), sc.sizeReset)}
            aria-expanded={popover === 'size'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('size')}
          >
            {state?.fontSize ?? 'm'}
          </button>
          <button
            type="button"
            className={cn(btn(false), 'min-w-6 px-1')}
            aria-label={t('pages.format.sizeUp')}
            title={tip(t('pages.format.sizeUp'), sc.sizeUp)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setActiveFontSize(editor, stepFontSize(state?.fontSize, 1))}
          >
            <Plus size={12} aria-hidden />
          </button>
        </div>

        <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-line-subtle" />

        {/* Alignment dropdown */}
        <button
          type="button"
          className={cn(btn(popover === 'align' || Boolean(state?.align)), 'gap-0.5 px-1.5')}
          aria-label={t('pages.format.alignLeft')}
          aria-expanded={popover === 'align'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => togglePopover('align')}
        >
          <ActiveAlignIcon size={14} aria-hidden />
          <ChevronDown size={11} aria-hidden />
        </button>

        {/* Link */}
        <button
          type="button"
          className={btn(state?.link ?? false)}
          aria-label={t('pages.editor.link')}
          title={tip(t('pages.editor.link'), sc.link)}
          aria-expanded={popover === 'link'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => togglePopover('link')}
        >
          <Link2 size={14} aria-hidden />
        </button>

        {/* More menu */}
        <button
          type="button"
          className={btn(popover === 'more')}
          aria-label={t('pages.editor.toolbar')}
          aria-expanded={popover === 'more'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => togglePopover('more')}
        >
          <MoreHorizontal size={15} aria-hidden />
        </button>
      </div>

      {/* Turn into menu */}
      {popover === 'turn' && (
        <div
          role="menu"
          className="mt-1.5 w-44 rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow"
        >
          {[
            { label: t('pages.slash.text'), run: () => editor.chain().focus().setParagraph().run() },
            { label: t('pages.slash.h1'), run: () => editor.chain().focus().setHeading({ level: 1 }).run() },
            { label: t('pages.slash.h2'), run: () => editor.chain().focus().setHeading({ level: 2 }).run() },
            { label: t('pages.slash.h3'), run: () => editor.chain().focus().setHeading({ level: 3 }).run() },
            { label: t('pages.slash.h4'), run: () => editor.chain().focus().setHeading({ level: 4 }).run() },
            { label: t('pages.slash.quote'), run: () => editor.chain().focus().toggleBlockquote().run() },
            { label: t('pages.slash.code'), run: () => editor.chain().focus().toggleCodeBlock().run() },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                opt.run()
                setPopover(null)
              }}
              className="flex min-h-8 w-full cursor-pointer items-center rounded-md px-2.5 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* Text colour popover (recents + 8 swatches + custom hex with contrast check) */}
      {popover === 'color' && (
        <div className="mt-1.5 w-64 space-y-2 rounded-neo border-2 border-line bg-surface-overlay p-2.5 text-ink neo-shadow">
          {recentTextColors.length > 0 && (
            <div>
              <div className="mb-1 text-[10px] font-bold tracking-wide text-ink-faint uppercase">
                {t('pages.format.recentColors')}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {recentTextColors.map((rc) => (
                  <button
                    key={`rc-${rc.value}`}
                    type="button"
                    aria-label={rc.value}
                    title={rc.value}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      applyTextColor(rc.value)
                      setPopover(null)
                    }}
                    style={{ color: resolveTextInkCss(rc.value) }}
                    className="flex size-6 cursor-pointer items-center justify-center rounded-full border border-line-soft bg-paper text-xs font-black hover:scale-110"
                  >
                    A
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-label={t('pages.format.inkDefault')}
              title={tip(t('pages.format.inkDefault'), getFormattedShortcut('color.text.default', overrides))}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                applyTextColor('default')
                setPopover(null)
              }}
              className={cn(
                'flex size-6 cursor-pointer items-center justify-center rounded-full border-2 bg-paper text-xs font-black text-ink transition-transform hover:scale-110',
                state?.ink === 'default' ? 'border-line ring-2 ring-brand' : 'border-line-soft',
              )}
            >
              A
            </button>
            {textInkSwatches.map((ink, idx) => (
              <button
                key={ink.token}
                type="button"
                aria-label={t(ink.labelKey as ParseKeys)}
                title={tip(t(ink.labelKey as ParseKeys), getFormattedShortcut(`color.text.${idx + 1}`, overrides))}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  applyTextColor(ink.token)
                  setPopover(null)
                }}
                style={{ color: resolveTextInkCss(ink.token) }}
                className={cn(
                  'flex size-6 cursor-pointer items-center justify-center rounded-full border-2 bg-paper text-xs font-black transition-transform hover:scale-110',
                  state?.ink === ink.token ? 'border-line ring-2 ring-brand' : 'border-line-soft',
                )}
              >
                A
              </button>
            ))}
          </div>

          <div className="space-y-1 border-t border-line-subtle pt-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                dir="ltr"
                value={customHex}
                onChange={(e) => setCustomHex(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    applyCustomHex()
                  }
                }}
                placeholder={t('pages.format.customHex')}
                className="h-7 min-w-0 flex-1 rounded border border-line-soft bg-input-bg px-2 font-mono text-xs focus:border-line focus:outline-none"
              />
              <button
                type="button"
                disabled={!isValidHexColor(customHex)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={applyCustomHex}
                className="h-7 cursor-pointer rounded border border-line bg-selected px-2 text-xs font-bold text-selected-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t('common.save')}
              </button>
            </div>
            {customHexContrast !== null && customHexContrast < 4.5 && (
              <p className="flex items-center gap-1 text-[11px] font-semibold text-warning">
                <AlertTriangle size={12} aria-hidden />
                <span>
                  {t('pages.format.lowContrastWarning', {
                    ratio: customHexContrast.toFixed(1),
                  })}
                </span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Highlight popover (recents + swatches + styles) */}
      {popover === 'highlight' && (
        <div className="mt-1.5 flex flex-col gap-2 rounded-neo border-2 border-line bg-surface-overlay p-2.5 text-ink neo-shadow">
          {recentHighlights.length > 0 && (
            <div>
              <div className="mb-1 text-[10px] font-bold tracking-wide text-ink-faint uppercase">
                {t('pages.format.recentColors')}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {recentHighlights.map((rc) => (
                  <button
                    key={`rh-${rc.value}`}
                    type="button"
                    aria-label={rc.value}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      applyHighlight(rc.value, rc.style ?? state?.hlStyle ?? 'marker')
                      setPopover(null)
                    }}
                    style={{ backgroundColor: resolveHighlightCss(rc.value) }}
                    className="size-6 cursor-pointer rounded-full border border-line-soft hover:scale-110"
                  />
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-label="palette"
              title="palette"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                applyHighlight('palette', state?.hlStyle ?? 'marker')
                setPopover(null)
              }}
              style={{ backgroundColor: 'var(--nb-hl, var(--ch-yellow))' }}
              className={cn(
                'size-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110',
                state?.hlColor === 'palette' ? 'border-line ring-2 ring-brand' : 'border-line-soft',
              )}
            />
            {HIGHLIGHT_COLORS.map((c, idx) => (
              <button
                key={c.token}
                type="button"
                aria-label={c.token}
                title={tip(c.token, getFormattedShortcut(`color.hl.${idx + 1}`, overrides))}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  applyHighlight(c.token, state?.hlStyle ?? 'marker')
                  setPopover(null)
                }}
                style={{ backgroundColor: c.cssVar }}
                className={cn(
                  'size-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110',
                  state?.hlColor === c.token ? 'border-line ring-2 ring-brand' : 'border-line-soft',
                )}
              />
            ))}
            <button
              type="button"
              aria-label={t('pages.format.hlNone')}
              title={tip(t('pages.format.hlNone'), getFormattedShortcut('color.hl.none', overrides))}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().unsetHighlight().run()
                setPopover(null)
              }}
              className="ms-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full border border-line-soft text-xs font-bold text-ink-muted hover:bg-paper-sunken"
            >
              ×
            </button>
          </div>
          <div className="flex items-center gap-1 border-t border-line-subtle pt-1.5">
            {HIGHLIGHT_STYLES.map((st) => (
              <button
                key={st}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  applyHighlight(state?.hlColor || lastHl.color || 'palette', st)
                  setPopover(null)
                }}
                className={cn(
                  'h-6 cursor-pointer rounded px-2 text-[11px] font-bold transition-colors',
                  state?.hlStyle === st && state?.hlColor
                    ? 'bg-selected text-selected-ink'
                    : 'bg-paper-sunken text-ink-muted hover:text-ink',
                )}
              >
                {t(`pages.editor.hlStyles.${st}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Text size step picker */}
      {popover === 'size' && (
        <div
          role="menu"
          className="mt-1.5 flex flex-wrap items-center gap-1 rounded-neo border-2 border-line bg-surface-overlay p-1.5 text-ink neo-shadow"
        >
          {FONT_SIZE_STEPS.map((sz: FontSizeStep) => (
            <button
              key={sz}
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setActiveFontSize(editor, sz)
                setPopover(null)
              }}
              className={cn(
                'h-8 min-w-10 cursor-pointer rounded-md px-2 text-xs font-bold transition-colors',
                state?.fontSize === sz
                  ? 'bg-selected text-selected-ink'
                  : 'text-ink hover:bg-paper-sunken',
              )}
            >
              {t(`pages.format.size_${sz}`)}
            </button>
          ))}
        </div>
      )}

      {/* Alignment dropdown */}
      {popover === 'align' && (
        <div className="mt-1.5 w-52 space-y-1.5 rounded-neo border-2 border-line bg-surface-overlay p-2 text-ink neo-shadow">
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { key: 'left', icon: AlignLeft, label: t('pages.format.alignLeft'), sc: sc.alignLeft },
                { key: 'center', icon: AlignCenter, label: t('pages.format.alignCenter'), sc: sc.alignCenter },
                { key: 'right', icon: AlignRight, label: t('pages.format.alignRight'), sc: sc.alignRight },
                { key: 'justify', icon: AlignJustify, label: t('pages.format.alignJustify'), sc: sc.alignJustify },
              ] as const
            ).map(({ key, icon: Icon, label, sc: keyHint }) => (
              <button
                key={key}
                type="button"
                aria-label={label}
                title={tip(label, keyHint)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setActiveTextAlign(editor, physicalToLogicalAlign(key, state?.dir ?? 'ltr'))
                  setPopover(null)
                }}
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center justify-center rounded-md',
                  state?.physicalAlign === key && (state.align !== null || key === 'left')
                    ? 'bg-selected text-selected-ink'
                    : 'hover:bg-paper-sunken',
                )}
              >
                <Icon size={15} aria-hidden />
              </button>
            ))}
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setActiveTextAlign(editor, null)
              setPopover(null)
            }}
            className="flex min-h-7 w-full cursor-pointer items-center justify-center rounded-md bg-paper-sunken px-2 text-[11px] font-bold text-ink hover:bg-selected hover:text-selected-ink"
          >
            {t('pages.format.alignReset')}
          </button>
          <p className="text-[10px] leading-snug text-ink-faint">
            {t('pages.format.alignEnterHint')}
          </p>
        </div>
      )}

      {/* Link popover */}
      {popover === 'link' && (
        <div className="mt-1.5 flex flex-col gap-2 rounded-neo border-2 border-line bg-surface-overlay p-2.5 text-ink neo-shadow">
          <div className="flex items-center gap-1.5">
            <input
              type="url"
              dir="ltr"
              autoFocus
              value={linkDraft}
              placeholder="https://example.com"
              onChange={(e) => {
                setLinkDraft(e.target.value)
                setLinkError(false)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  applyLink()
                } else if (e.key === 'Escape') {
                  setPopover(null)
                }
              }}
              className="h-8 w-52 rounded border-2 border-line bg-input-bg px-2 text-xs focus:outline-none"
            />
            <button
              type="button"
              onClick={applyLink}
              className="h-8 cursor-pointer rounded border-2 border-line bg-selected px-2.5 text-xs font-bold text-selected-ink"
            >
              {t('common.save')}
            </button>
            {state?.href && validateSafeUrl(state.href) && (
              <a
                href={validateSafeUrl(state.href) ?? '#'}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('pages.editor.openLink')}
                className="inline-flex size-8 items-center justify-center rounded border border-line-soft hover:bg-paper-sunken"
              >
                <ExternalLink size={14} aria-hidden />
              </a>
            )}
            {state?.link && (
              <button
                type="button"
                aria-label={t('pages.editor.removeLink')}
                onClick={() => {
                  editor.chain().focus().unsetLink().run()
                  setPopover(null)
                }}
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded border border-line-soft text-danger hover:bg-danger-soft"
              >
                <Trash2 size={14} aria-hidden />
              </button>
            )}
          </div>
          {linkError && (
            <p className="text-[11px] font-semibold text-danger">{t('pages.editor.invalidUrl')}</p>
          )}
        </div>
      )}

      {/* More menu (font family, sub/sup, code, clear, math, gap, AI, send-to-map, arrow) */}
      {popover === 'more' && (
        <div
          role="menu"
          className="mt-1.5 w-60 space-y-2 rounded-neo border-2 border-line bg-surface-overlay p-2 text-ink neo-shadow"
        >
          <div>
            <div className="mb-1 flex items-center gap-1 px-1 text-[10px] font-bold tracking-wide text-ink-faint uppercase">
              <Type size={11} aria-hidden />
              <span>{t('pages.style.tabs.fonts')}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {FONT_FAMILY_TOKENS.map((ff: FontFamilyToken) => (
                <button
                  key={ff}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setActiveFontFamily(editor, ff)
                    setPopover(null)
                  }}
                  className={cn(
                    'h-7 cursor-pointer rounded px-2 text-[11px] font-semibold transition-colors',
                    ff !== 'page' && `mynota-ff-${ff}`,
                    state?.fontFamily === ff
                      ? 'bg-selected text-selected-ink'
                      : 'bg-paper-sunken text-ink hover:bg-paper',
                  )}
                >
                  {t(`pages.format.font_${ff}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 border-t border-line-subtle pt-1.5">
            <button
              type="button"
              role="menuitem"
              title={tip(t('pages.editor.subscript'), sc.sub)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().toggleSubscript().run()
                setPopover(null)
              }}
              className={cn(
                'flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold',
                state?.sub ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
              )}
            >
              <Subscript size={13} aria-hidden />
              <span className="truncate">{t('pages.editor.subscript')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              title={tip(t('pages.editor.superscript'), sc.sup)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().toggleSuperscript().run()
                setPopover(null)
              }}
              className={cn(
                'flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold',
                state?.sup ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
              )}
            >
              <Superscript size={13} aria-hidden />
              <span className="truncate">{t('pages.editor.superscript')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              title={tip(t('pages.editor.inlineCode'), sc.code)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().toggleCode().run()
                setPopover(null)
              }}
              className={cn(
                'flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold',
                state?.code ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
              )}
            >
              <Code size={13} aria-hidden />
              <span className="truncate">{t('pages.editor.inlineCode')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              title={tip(t('pages.math.inlineMathAction'), sc.mathInline)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={openInlineMathFromSelection}
              className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold hover:bg-paper-sunken"
            >
              <Sigma size={13} aria-hidden />
              <span className="truncate">{t('pages.math.inlineMathAction')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const { from, to } = editor.state.selection
                const selected = editor.state.doc.textBetween(from, to, ' ').trim()
                if (!selected) return
                editor.view.dispatch(editor.state.tr.insertText(`{{${selected}}}`, from, to))
                setPopover(null)
              }}
              className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold hover:bg-paper-sunken"
            >
              <RectangleHorizontal size={13} aria-hidden />
              <span className="truncate">{t('pages.cards.gap')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (!linesToTable(editor)) toast(t('pages.table.noLines'), 'info')
                setPopover(null)
              }}
              className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold hover:bg-paper-sunken"
            >
              <Table2 size={13} aria-hidden />
              <span className="truncate">{t('pages.table.fromLines')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                getAnnotationBridge()?.startArrowFromSelection()
                setPopover(null)
              }}
              className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold hover:bg-paper-sunken"
            >
              <MoveUpRight size={13} aria-hidden />
              <span className="truncate">{t('pages.editor.arrowFromHere')}</span>
            </button>
            {hasAiKey && onOpenAiTools && (
              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setPopover('ai')}
                className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold hover:bg-paper-sunken"
              >
                <Sparkles size={13} aria-hidden />
                <span className="truncate">{t('pages.ai.title')}</span>
              </button>
            )}
            {onSendToMap && (
              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSendToMap(selectionToPageDoc(editor))
                  setPopover(null)
                }}
                className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-semibold hover:bg-paper-sunken"
              >
                <Network size={13} aria-hidden />
                <span className="truncate">{t('pages.bridge.sendToMap')}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            role="menuitem"
            title={tip(t('pages.editor.clearFormatting'), sc.clear)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              editor.chain().focus().unsetAllMarks().run()
              setPopover(null)
            }}
            className="flex min-h-8 w-full cursor-pointer items-center gap-1.5 rounded-md border-t border-line-subtle px-2 pt-1.5 text-xs font-semibold text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <RemoveFormatting size={13} aria-hidden />
            <span>{t('pages.editor.clearFormatting')}</span>
          </button>
        </div>
      )}

      {/* AI actions menu */}
      {popover === 'ai' && hasAiKey && onOpenAiTools && (
        <div
          role="menu"
          className="mt-1.5 grid max-w-64 grid-cols-2 gap-1 rounded-neo border-2 border-line bg-surface-overlay p-1.5 text-ink neo-shadow"
        >
          {PAGE_AI_ACTIONS.map((act) => (
            <button
              key={act}
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const { from, to } = editor.state.selection
                const text = editor.state.doc.textBetween(from, to, '\n').trim()
                onOpenAiTools({ from, to }, text, act)
                setPopover(null)
              }}
              className="flex min-h-8 cursor-pointer items-center rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <span className="truncate">{t(`pages.ai.actions.${act}`)}</span>
            </button>
          ))}
        </div>
      )}
    </BubbleMenu>
  )
}
