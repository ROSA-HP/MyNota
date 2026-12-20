import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import {
  Bold,
  ChevronDown,
  Code,
  ExternalLink,
  Highlighter,
  Italic,
  Link2,
  MoveUpRight,
  Network,
  Palette,
  RectangleHorizontal,
  RemoveFormatting,
  Sigma,
  Sparkles,
  Strikethrough,
  Subscript,
  Superscript,
  Trash2,
  Underline,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PAGE_AI_ACTIONS, type PageAiAction } from '@/ai/schemas/pageAi'
import { useAiKey } from '@/features/settings/aiKeyStore'
import { cn } from '@/lib/cn'
import type { PageJsonContent } from '@/lib/database.types'
import { getAnnotationBridge } from '../annotations/AnnotationOverlay'
import { mathEditorBridge } from './MathNodes'
import { HIGHLIGHT_COLORS, HIGHLIGHT_STYLES, TEXT_INKS, type HighlightColor, type HighlightStyle } from './tokens'
import { validateSafeUrl } from './url'

type OpenPopover = null | 'turn' | 'highlight' | 'color' | 'link' | 'ai'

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

export function SelectionToolbar({
  editor,
  onSendToMap,
  onOpenAiTools,
}: {
  editor: Editor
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
  const [isTouch, setIsTouch] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)')
    const sync = () => setIsTouch(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const state = useEditorState({
    editor,
    selector: (ctx) => {
      const ed = ctx.editor
      if (!ed) return null
      const href = String(ed.getAttributes('link').href ?? '')
      const hlColor = ed.isActive('highlight')
        ? (String(ed.getAttributes('highlight').color ?? 'yellow') as HighlightColor)
        : ''
      const hlStyle = ed.isActive('highlight')
        ? (String(ed.getAttributes('highlight').style ?? 'marker') as HighlightStyle)
        : 'marker'
      const ink = ed.isActive('textColor') ? String(ed.getAttributes('textColor').ink ?? 'default') : 'default'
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
        blockLabel,
      }
    },
  })

  if (!editor.isEditable) return null

  const btn = (active: boolean) =>
    cn(
      'inline-flex h-8 min-w-8 shrink-0 cursor-pointer items-center justify-center rounded-md px-1.5 text-xs font-bold transition-colors',
      active ? 'bg-selected text-selected-ink' : 'text-ink hover:bg-paper-sunken',
    )

  const togglePopover = (next: OpenPopover) => {
    if (next === 'link' && popover !== 'link') {
      setLinkDraft(state?.href ?? '')
      setLinkError(false)
    }
    setPopover((cur) => (cur === next ? null : next))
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
      className="z-50"
    >
      <div className="relative flex max-w-[94vw] items-center gap-0.5 overflow-x-auto rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow [scrollbar-width:none]">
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

        <button
          type="button"
          className={btn(state?.bold ?? false)}
          aria-label={t('pages.editor.bold')}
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
          aria-pressed={state?.strike ?? false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(state?.code ?? false)}
          aria-label={t('pages.editor.inlineCode')}
          aria-pressed={state?.code ?? false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          <Code size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(state?.link ?? false)}
          aria-label={t('pages.editor.link')}
          aria-expanded={popover === 'link'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => togglePopover('link')}
        >
          <Link2 size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(Boolean(state?.hlColor))}
          aria-label={t('pages.editor.highlight')}
          aria-expanded={popover === 'highlight'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => togglePopover('highlight')}
        >
          <Highlighter size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(Boolean(state?.ink && state.ink !== 'default'))}
          aria-label={t('pages.editor.textColor')}
          aria-expanded={popover === 'color'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => togglePopover('color')}
        >
          <Palette size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(state?.sub ?? false)}
          aria-label={t('pages.editor.subscript')}
          aria-pressed={state?.sub ?? false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleSubscript().run()}
        >
          <Subscript size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(state?.sup ?? false)}
          aria-label={t('pages.editor.superscript')}
          aria-pressed={state?.sup ?? false}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleSuperscript().run()}
        >
          <Superscript size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.math.inlineMathAction')}
          title={t('pages.math.inlineMathAction')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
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
          }}
        >
          <Sigma size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.cards.gap')}
          title={t('pages.cards.gap')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const { from, to } = editor.state.selection
            const selected = editor.state.doc.textBetween(from, to, ' ').trim()
            if (!selected) return
            editor.view.dispatch(editor.state.tr.insertText(`{{${selected}}}`, from, to))
            setPopover(null)
          }}
        >
          <RectangleHorizontal size={14} aria-hidden />
        </button>
        {hasAiKey && onOpenAiTools && (
          <button
            type="button"
            className={btn(popover === 'ai')}
            aria-label={t('pages.ai.title')}
            title={t('pages.ai.title')}
            aria-expanded={popover === 'ai'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePopover('ai')}
          >
            <Sparkles size={14} aria-hidden />
          </button>
        )}
        {onSendToMap && (
          <button
            type="button"
            className={btn(false)}
            aria-label={t('pages.bridge.sendToMap')}
            title={t('pages.bridge.sendToMap')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onSendToMap(selectionToPageDoc(editor))
              setPopover(null)
            }}
          >
            <Network size={14} aria-hidden />
          </button>
        )}
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.editor.arrowFromHere')}
          title={t('pages.editor.arrowFromHere')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            getAnnotationBridge()?.startArrowFromSelection()
            setPopover(null)
          }}
        >
          <MoveUpRight size={14} aria-hidden />
        </button>
        <button
          type="button"
          className={btn(false)}
          aria-label={t('pages.editor.clearFormatting')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            editor.chain().focus().unsetAllMarks().run()
            setPopover(null)
          }}
        >
          <RemoveFormatting size={14} aria-hidden />
        </button>
      </div>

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

      {popover === 'highlight' && (
        <div className="mt-1.5 flex flex-col gap-2 rounded-neo border-2 border-line bg-surface-overlay p-2 neo-shadow">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="palette"
              title="palette"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor
                  .chain()
                  .focus()
                  .setHighlight({ color: 'palette', style: state?.hlStyle ?? 'marker' })
                  .run()
                setPopover(null)
              }}
              style={{ backgroundColor: 'var(--nb-hl, var(--ch-yellow))' }}
              className={cn(
                'size-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110',
                state?.hlColor === 'palette' ? 'border-line ring-2 ring-brand' : 'border-line-soft',
              )}
            />
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.token}
                type="button"
                aria-label={c.token}
                title={c.token}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .setHighlight({ color: c.token, style: state?.hlStyle ?? 'marker' })
                    .run()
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
              aria-label={t('pages.editor.clearFormatting')}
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
                  const color = (state?.hlColor || 'palette') as HighlightColor
                  editor.chain().focus().setHighlight({ color, style: st }).run()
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

      {popover === 'color' && (
        <div className="mt-1.5 flex items-center gap-1.5 rounded-neo border-2 border-line bg-surface-overlay p-2 neo-shadow">
          {TEXT_INKS.map((ink) => (
            <button
              key={ink.token}
              type="button"
              aria-label={ink.token}
              title={ink.token}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().setTextColor(ink.token).run()
                setPopover(null)
              }}
              style={{ color: ink.cssVar }}
              className={cn(
                'flex size-6 cursor-pointer items-center justify-center rounded-full border-2 text-xs font-black transition-transform hover:scale-110',
                state?.ink === ink.token ? 'border-line ring-2 ring-brand' : 'border-line-soft',
              )}
            >
              A
            </button>
          ))}
        </div>
      )}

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
