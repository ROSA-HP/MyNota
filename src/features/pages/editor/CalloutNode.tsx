import { createElement, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react'
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  FileText,
  FlaskConical,
  HelpCircle,
  KeyRound,
  Lightbulb,
  Paperclip,
  Sigma,
  Sparkles,
  StickyNote,
} from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import type { ChapterColor } from '@/lib/database.types'
import {
  PaperclipSvg,
  WashiTapeStrip,
  type TapePattern,
  type TapePosition,
} from '../notebook/NotebookDecorations'
import { HIGHLIGHT_COLORS } from './tokens'

export type CalloutVariant =
  | 'note'
  | 'key'
  | 'example'
  | 'warning'
  | 'tip'
  | 'question'
  | 'summary'
  | 'definition'
  | 'formula'
  | 'sticky'

export type CalloutShape = 'solid' | 'dashed' | 'double' | 'sketch'
export type CalloutColor = 'palette' | ChapterColor

export interface CalloutTape {
  pos: TapePosition
  pattern: TapePattern
  color?: string
}

export const CALLOUT_VARIANTS: ReadonlyArray<{
  id: CalloutVariant
  defaultColor: CalloutColor
  labelKey: ParseKeys
  Icon: typeof FileText
}> = [
  { id: 'note', defaultColor: 'palette', labelKey: 'pages.callout.note', Icon: FileText },
  { id: 'key', defaultColor: 'yellow', labelKey: 'pages.callout.key', Icon: KeyRound },
  { id: 'definition', defaultColor: 'sky', labelKey: 'pages.callout.definition', Icon: BookOpen },
  { id: 'example', defaultColor: 'mint', labelKey: 'pages.callout.example', Icon: FlaskConical },
  { id: 'warning', defaultColor: 'coral', labelKey: 'pages.callout.warning', Icon: AlertTriangle },
  { id: 'tip', defaultColor: 'lime', labelKey: 'pages.callout.tip', Icon: Lightbulb },
  { id: 'question', defaultColor: 'lavender', labelKey: 'pages.callout.question', Icon: HelpCircle },
  { id: 'summary', defaultColor: 'pink', labelKey: 'pages.callout.summary', Icon: Sparkles },
  { id: 'formula', defaultColor: 'sky', labelKey: 'pages.callout.formula', Icon: Sigma },
  { id: 'sticky', defaultColor: 'yellow', labelKey: 'pages.callout.sticky', Icon: StickyNote },
]

export const CALLOUT_SHAPES: readonly CalloutShape[] = ['solid', 'dashed', 'double', 'sketch']
const TAPE_POSITIONS: readonly TapePosition[] = ['top-center', 'top-left', 'top-right', 'bottom-right']
const TAPE_PATTERNS: readonly TapePattern[] = ['stripes', 'solid', 'dots', 'grid']

function variantMeta(v: string) {
  return (
    CALLOUT_VARIANTS.find((m) => m.id === v) ?? {
      id: 'note' as const,
      defaultColor: 'palette' as const,
      labelKey: 'pages.callout.note' as ParseKeys,
      Icon: FileText,
    }
  )
}

function parseTapeAttr(raw: unknown): CalloutTape | null {
  if (!raw) return null
  if (typeof raw === 'string') {
    try {
      const obj = JSON.parse(raw) as unknown
      return parseTapeAttr(obj)
    } catch {
      return null
    }
  }
  if (typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    const pos = TAPE_POSITIONS.includes(o.pos as TapePosition)
      ? (o.pos as TapePosition)
      : 'top-center'
    const pattern = TAPE_PATTERNS.includes(o.pattern as TapePattern)
      ? (o.pattern as TapePattern)
      : 'stripes'
    const color = typeof o.color === 'string' && o.color ? o.color : undefined
    return { pos, pattern, ...(color ? { color } : {}) }
  }
  return null
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mynotaCallout: {
      insertCallout: (attrs?: {
        variant?: CalloutVariant
        color?: CalloutColor
        shape?: CalloutShape
        title?: string
        tape?: CalloutTape | null
        clip?: boolean
      }) => ReturnType
    }
  }
}

function CalloutNodeView({ node, editor, selected, updateAttributes }: NodeViewProps) {
  const { t } = useTranslation()
  const [controlsOpen, setControlsOpen] = useState(false)

  const variant = String(node.attrs.variant ?? 'note') as CalloutVariant
  const meta = variantMeta(variant)
  const color = String(node.attrs.color ?? meta.defaultColor) as CalloutColor
  const shape = String(node.attrs.shape ?? 'solid') as CalloutShape
  const title = String(node.attrs.title ?? '')
  const collapsed = Boolean(node.attrs.collapsed)
  const tape = parseTapeAttr(node.attrs.tape)
  const clip = Boolean(node.attrs.clip)

  const fallbackTitle = t(meta.labelKey)

  return (
    <NodeViewWrapper
      className={cn('mynota-callout group/co', selected && 'ring-2 ring-brand ring-offset-2')}
      data-co-variant={variant}
      data-co-color={color}
      data-co-shape={shape}
      dir="auto"
    >
      {tape && (
        <WashiTapeStrip position={tape.pos} pattern={tape.pattern} color={tape.color} />
      )}
      {clip && <PaperclipSvg />}

      <div
        contentEditable={false}
        className="mynota-callout-header mb-2 flex flex-wrap items-center justify-between gap-2 select-none"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="mynota-callout-tab">
            {createElement(meta.Icon, { size: 13, 'aria-hidden': true })}
            {editor.isEditable ? (
              <input
                type="text"
                dir="auto"
                value={title}
                placeholder={fallbackTitle}
                aria-label={t('pages.callout.titleLabel')}
                onChange={(e) => updateAttributes({ title: e.target.value.slice(0, 60) })}
                className="w-auto min-w-[4ch] max-w-[180px] border-0 bg-transparent text-inherit placeholder:text-inherit/80 focus:outline-none"
                style={{ width: `${Math.max((title || fallbackTitle).length + 1, 6)}ch` }}
              />
            ) : (
              <span>{title || fallbackTitle}</span>
            )}
          </span>

          <button
            type="button"
            aria-label={collapsed ? t('pages.tree.expand') : t('pages.tree.collapse')}
            aria-expanded={!collapsed}
            onClick={() => updateAttributes({ collapsed: !collapsed })}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-current opacity-70 hover:bg-black/5 hover:opacity-100"
          >
            <ChevronDown
              size={14}
              aria-hidden
              className={cn('transition-transform', collapsed && '-rotate-90 rtl:rotate-90')}
            />
          </button>
        </div>

        {editor.isEditable && (
          <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover/co:opacity-100 group-focus-within/co:opacity-100 max-sm:opacity-80">
            <button
              type="button"
              onClick={() =>
                updateAttributes({
                  tape: tape ? null : { pos: 'top-center', pattern: 'stripes' },
                })
              }
              title={t('pages.callout.toggleTape')}
              aria-pressed={Boolean(tape)}
              className={cn(
                'h-6 cursor-pointer rounded px-1.5 text-[11px] font-bold',
                tape ? 'bg-black/15' : 'hover:bg-black/10',
              )}
            >
              {t('pages.callout.tape')}
            </button>
            <button
              type="button"
              onClick={() => updateAttributes({ clip: !clip })}
              title={t('pages.callout.toggleClip')}
              aria-pressed={clip}
              className={cn(
                'inline-flex h-6 cursor-pointer items-center gap-0.5 rounded px-1.5 text-[11px] font-bold',
                clip ? 'bg-black/15' : 'hover:bg-black/10',
              )}
            >
              <Paperclip size={11} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setControlsOpen((o) => !o)}
              aria-expanded={controlsOpen}
              className="h-6 cursor-pointer rounded px-1.5 text-[11px] font-bold hover:bg-black/10"
            >
              {t('pages.callout.customize')}
            </button>
          </div>
        )}
      </div>

      {controlsOpen && editor.isEditable && (
        <div
          contentEditable={false}
          className="mb-3 space-y-2 rounded-neo border border-line-soft bg-surface-overlay p-2 text-xs text-ink"
        >
          <div className="flex flex-wrap gap-1">
            {CALLOUT_VARIANTS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => updateAttributes({ variant: v.id, color: v.defaultColor })}
                className={cn(
                  'h-6 cursor-pointer rounded px-2 text-[11px] font-bold',
                  variant === v.id
                    ? 'bg-selected text-selected-ink'
                    : 'bg-paper-sunken hover:bg-paper',
                )}
              >
                {t(v.labelKey)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {CALLOUT_SHAPES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => updateAttributes({ shape: s })}
                className={cn(
                  'h-6 cursor-pointer rounded border px-2 text-[11px] font-semibold',
                  shape === s
                    ? 'border-line bg-selected text-selected-ink'
                    : 'border-line-soft bg-paper-sunken',
                )}
              >
                {t(`pages.callout.shapes.${s}`)}
              </button>
            ))}
            <span aria-hidden className="mx-1 h-4 w-px bg-line-subtle" />
            <button
              type="button"
              aria-label="palette"
              onClick={() => updateAttributes({ color: 'palette' })}
              style={{ backgroundColor: 'var(--nb-a, #0f766e)' }}
              className={cn(
                'size-5 cursor-pointer rounded-full border',
                color === 'palette' ? 'border-line ring-2 ring-brand' : 'border-line-soft',
              )}
            />
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.token}
                type="button"
                aria-label={c.token}
                onClick={() => updateAttributes({ color: c.token })}
                style={{ backgroundColor: c.cssVar }}
                className={cn(
                  'size-5 cursor-pointer rounded-full border',
                  color === c.token ? 'border-line ring-2 ring-brand' : 'border-line-soft',
                )}
              />
            ))}
          </div>
          {tape && (
            <div className="flex flex-wrap items-center gap-1">
              {TAPE_POSITIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => updateAttributes({ tape: { ...tape, pos: p } })}
                  className={cn(
                    'h-6 cursor-pointer rounded px-1.5 text-[11px] font-semibold',
                    tape.pos === p ? 'bg-selected text-selected-ink' : 'bg-paper-sunken',
                  )}
                >
                  {p}
                </button>
              ))}
              {TAPE_PATTERNS.map((pat) => (
                <button
                  key={pat}
                  type="button"
                  onClick={() => updateAttributes({ tape: { ...tape, pattern: pat } })}
                  className={cn(
                    'h-6 cursor-pointer rounded px-1.5 text-[11px] font-semibold',
                    tape.pattern === pat ? 'bg-selected text-selected-ink' : 'bg-paper-sunken',
                  )}
                >
                  {pat}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!collapsed && <NodeViewContent className="mynota-callout-body space-y-1.5" />}
    </NodeViewWrapper>
  )
}

export const CalloutNode = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: 'note',
        parseHTML: (el) => el.getAttribute('data-co-variant') ?? 'note',
        renderHTML: (attrs) => ({ 'data-co-variant': String(attrs.variant ?? 'note') }),
      },
      color: {
        default: 'palette',
        parseHTML: (el) => el.getAttribute('data-co-color') ?? 'palette',
        renderHTML: (attrs) => ({ 'data-co-color': String(attrs.color ?? 'palette') }),
      },
      shape: {
        default: 'solid',
        parseHTML: (el) => el.getAttribute('data-co-shape') ?? 'solid',
        renderHTML: (attrs) => ({ 'data-co-shape': String(attrs.shape ?? 'solid') }),
      },
      icon: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-co-icon') ?? '',
        renderHTML: (attrs) =>
          attrs.icon ? { 'data-co-icon': String(attrs.icon) } : {},
      },
      title: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-co-title') ?? '',
        renderHTML: (attrs) =>
          attrs.title ? { 'data-co-title': String(attrs.title) } : {},
      },
      collapsed: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-co-collapsed') === 'true',
        renderHTML: (attrs) =>
          attrs.collapsed ? { 'data-co-collapsed': 'true' } : {},
      },
      tape: {
        default: null,
        parseHTML: (el) => parseTapeAttr(el.getAttribute('data-co-tape')),
        renderHTML: (attrs) =>
          attrs.tape ? { 'data-co-tape': JSON.stringify(attrs.tape) } : {},
      },
      clip: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-co-clip') === 'true',
        renderHTML: (attrs) => (attrs.clip ? { 'data-co-clip': 'true' } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-co-variant]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: 'mynota-callout' }), 0]
  },

  addCommands() {
    return {
      insertCallout:
        (attrs) =>
        ({ commands }) => {
          const variant = attrs?.variant ?? 'note'
          const meta = variantMeta(variant)
          return commands.insertContent({
            type: this.name,
            attrs: {
              variant,
              color: attrs?.color ?? meta.defaultColor,
              shape: attrs?.shape ?? 'solid',
              title: attrs?.title ?? '',
              collapsed: false,
              tape: attrs?.tape ?? null,
              clip: attrs?.clip ?? false,
            },
            content: [{ type: 'paragraph' }],
          })
        },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView)
  },
})
