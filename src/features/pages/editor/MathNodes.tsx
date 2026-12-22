import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { InputRule, mergeAttributes, type Editor } from '@tiptap/core'
import { BlockMath, InlineMath } from '@tiptap/extension-mathematics'
import type { Node as PmNode } from '@tiptap/pm/model'
import { NodeSelection } from '@tiptap/pm/state'
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Copy,
  Hash,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import katex from 'katex'
import 'katex/contrib/mhchem'
import 'katex/dist/katex.min.css'
import { useTranslation } from 'react-i18next'
import { toProviderSchema } from '@/ai/jsonSchema'
import { formulaPrompt } from '@/ai/prompts/formula.v1'
import { createAdapter } from '@/ai/providers'
import { FormulaResponseSchema } from '@/ai/schemas/formula'
import { generateStructured } from '@/ai/structured'
import { useAiKey } from '@/features/settings/aiKeyStore'
import { cn } from '@/lib/cn'
import {
  deleteEmptyPair,
  filterLatexCommands,
  findNextBraceStop,
  getActiveLatexToken,
  getAutoCloseInsertion,
  shouldOvertypeClosing,
} from './mathAutocomplete'
import { SymbolPalette } from './SymbolPalette'
import { TEXT_INKS, type TextInkToken } from './tokens'

export type MathBoxStyle = 'none' | 'box' | 'underline'
export type MathBlockAlign = 'start' | 'center' | 'end'

export interface MathErrorInfo {
  message: string
  position: number | null
}

const MATH_COLORS: readonly TextInkToken[] = TEXT_INKS.map((i) => i.token)

const MOBILE_MATH_KEYS: ReadonlyArray<{ label: string; insert: string }> = [
  { label: '(', insert: '(' },
  { label: ')', insert: ')' },
  { label: '[', insert: '[' },
  { label: ']', insert: ']' },
  { label: '{', insert: '{' },
  { label: '}', insert: '}' },
  { label: '^', insert: '^{|}' },
  { label: '_', insert: '_{|}' },
  { label: '/', insert: '\\frac{|}{}' },
  { label: '\\', insert: '\\' },
  { label: '=', insert: '=' },
  { label: '+', insert: '+' },
  { label: '−', insert: '-' },
  { label: '×', insert: '\\times ' },
  { label: '÷', insert: '\\div ' },
  { label: '√', insert: '\\sqrt{|}' },
  { label: 'π', insert: '\\pi ' },
]

/** Rejects currency like `$20 and $10` while allowing real inline math like `$x^2$` or `$2+3$`. */
export function isLikelyInlineMath(inner: string): boolean {
  if (!inner || /^\s|\s$/.test(inner)) return false
  if (inner.includes('$')) return false
  if (/^\d+(?:[.,]\d+)?$/.test(inner)) return false
  if (/^\d+(?:[.,]\d+)?\s+[A-Za-z]/.test(inner) && !/[\\^_{}=+\-*/<>|]/.test(inner)) {
    return false
  }
  return true
}

/** Formats KaTeX ParseError into a concise, student-friendly message with 1-based position. */
export function formatFriendlyKatexError(err: unknown): MathErrorInfo {
  const raw = err instanceof Error ? err.message : String(err ?? '')
  const cleaned = raw.replace(/^KaTeX parse error:\s*/i, '').trim()
  const posMatch = cleaned.match(/at position (\d+)/i)
  const position = posMatch && posMatch[1] ? Number(posMatch[1]) : null
  const message = cleaned.replace(/\s*:\s*.*$/, '').trim() || 'Check LaTeX syntax'
  return { message, position }
}

/** Renders LaTeX safely with KaTeX + mhchem (`trust: false`, `throwOnError: false`). */
export function renderKatexHtml(latex: string, displayMode: boolean, displayStyleInline = false): string {
  const trimmed = latex.trim()
  const source = trimmed
    ? !displayMode && displayStyleInline && !trimmed.startsWith('\\displaystyle')
      ? `\\displaystyle ${trimmed}`
      : !displayMode && !displayStyleInline && !trimmed.startsWith('\\textstyle') && !trimmed.startsWith('\\displaystyle')
        ? `\\textstyle ${trimmed}`
        : trimmed
    : '\\square'
  try {
    return katex.renderToString(source, {
      displayMode,
      throwOnError: true,
      output: 'htmlAndMathml',
      trust: false,
      strict: 'ignore',
      errorColor: '#c2261d',
    })
  } catch {
    return katex.renderToString(trimmed || '\\square', {
      displayMode,
      throwOnError: false,
      output: 'htmlAndMathml',
      trust: false,
      strict: 'ignore',
      errorColor: '#c2261d',
    })
  }
}

/** Validates LaTeX syntax and returns a friendly error if malformed, or null when valid. */
export function validateKatexSyntax(latex: string, displayMode = true): MathErrorInfo | null {
  const trimmed = latex.trim()
  if (!trimmed) return null
  try {
    katex.renderToString(trimmed, {
      displayMode,
      throwOnError: true,
      output: 'htmlAndMathml',
      trust: false,
      strict: 'ignore',
    })
    return null
  } catch (err) {
    return formatFriendlyKatexError(err)
  }
}

/** Computes sequential `(1)`, `(2)` equation numbers for numbered `mathBlock` nodes on a page. */
export function computeEquationNumbers(doc: PmNode): {
  byPos: Map<number, number>
  byUid: Map<string, number>
} {
  const byPos = new Map<number, number>()
  const byUid = new Map<string, number>()
  let index = 0
  doc.descendants((node, pos) => {
    if (node.type.name === 'mathBlock' && Boolean(node.attrs.label)) {
      index += 1
      byPos.set(pos, index)
      if (typeof node.attrs.uid === 'string' && node.attrs.uid) {
        byUid.set(node.attrs.uid, index)
      }
    }
    return true
  })
  return { byPos, byUid }
}

/** Inserts a snippet (supporting `|` caret placeholder) into an active input/textarea value. */
export function insertSnippetAtCursor(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  snippet: string,
): { nextValue: string; nextCaret: number } {
  const caretMarker = snippet.indexOf('|')
  const cleanSnippet = caretMarker >= 0 ? snippet.replace('|', '') : snippet
  const before = value.slice(0, selectionStart)
  const after = value.slice(selectionEnd)
  const nextValue = `${before}${cleanSnippet}${after}`
  const nextCaret =
    caretMarker >= 0 ? before.length + caretMarker : before.length + cleanSnippet.length
  return { nextValue, nextCaret }
}

export interface MathEditorTarget {
  pos: number
  kind: 'mathInline' | 'mathBlock'
  latex: string
  ink: TextInkToken
  box: MathBoxStyle
  label: boolean
  displayStyle?: boolean
  blockAlign?: MathBlockAlign
  rect?: DOMRect | null
}

type MathTargetListener = (target: MathEditorTarget | null) => void

class MathEditorBridge {
  private current: MathEditorTarget | null = null
  private listeners = new Set<MathTargetListener>()

  open(target: MathEditorTarget) {
    this.current = target
    this.emit()
  }

  close() {
    if (!this.current) return
    this.current = null
    this.emit()
  }

  get(): MathEditorTarget | null {
    return this.current
  }

  subscribe(listener: MathTargetListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit() {
    for (const l of this.listeners) l(this.current)
  }
}

export const mathEditorBridge = new MathEditorBridge()

function normalizeBox(raw: unknown): MathBoxStyle {
  return raw === 'box' || raw === 'underline' ? raw : 'none'
}

function normalizeInk(raw: unknown): TextInkToken {
  return MATH_COLORS.includes(raw as TextInkToken) ? (raw as TextInkToken) : 'default'
}

function normalizeBlockAlign(raw: unknown): MathBlockAlign {
  return raw === 'start' || raw === 'end' ? raw : 'center'
}

function MathInlineView({ node, editor, getPos, selected }: NodeViewProps) {
  const { t } = useTranslation()
  const latex = String(node.attrs.latex ?? '')
  const ink = normalizeInk(node.attrs.ink)
  const box = normalizeBox(node.attrs.box)
  const displayStyle = Boolean(node.attrs.displayStyle)
  const wrapRef = useRef<HTMLSpanElement>(null)

  const html = useMemo(() => renderKatexHtml(latex, false, displayStyle), [latex, displayStyle])
  const isEmpty = !latex.trim()

  const selectNode = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    const tr = editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos))
    editor.view.dispatch(tr)
  }

  const openEditor = () => {
    if (!editor.isEditable) return
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    mathEditorBridge.open({
      pos,
      kind: 'mathInline',
      latex,
      ink,
      box,
      label: false,
      displayStyle,
      rect: wrapRef.current?.getBoundingClientRect() ?? null,
    })
  }

  return (
    <NodeViewWrapper
      as="span"
      ref={wrapRef}
      dir="ltr"
      data-math-inline=""
      data-latex={latex}
      data-math-box={box}
      data-display-style={displayStyle ? 'true' : undefined}
      data-text-ink={ink !== 'default' ? ink : undefined}
      onClick={(e: React.MouseEvent) => {
        if (!editor.isEditable) return
        e.preventDefault()
        e.stopPropagation()
        if (selected) {
          openEditor()
        } else {
          selectNode()
        }
      }}
      onDoubleClick={(e: React.MouseEvent) => {
        if (!editor.isEditable) return
        e.preventDefault()
        e.stopPropagation()
        openEditor()
      }}
      title={editor.isEditable ? `${latex || t('pages.math.emptyPlaceholder')} — ${t('pages.math.clickToEdit')}` : latex}
      className={cn(
        'mynota-math-inline',
        isEmpty && 'mynota-math-empty',
        selected && 'mynota-math-selected',
      )}
    >
      <span
        contentEditable={false}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </NodeViewWrapper>
  )
}

function MathBlockView({ node, editor, getPos, selected }: NodeViewProps) {
  const { t } = useTranslation()
  const latex = String(node.attrs.latex ?? '')
  const ink = normalizeInk(node.attrs.ink)
  const box = normalizeBox(node.attrs.box)
  const numbered = Boolean(node.attrs.label)
  const blockAlign = normalizeBlockAlign(node.attrs.blockAlign)
  const uid = typeof node.attrs.uid === 'string' ? node.attrs.uid : ''
  const wrapRef = useRef<HTMLDivElement>(null)

  const pos = typeof getPos === 'function' ? getPos() : undefined
  const eqNum = useMemo(() => {
    if (!numbered || typeof pos !== 'number') return null
    const map = computeEquationNumbers(editor.state.doc)
    return map.byPos.get(pos) ?? null
  }, [numbered, pos, editor.state.doc])

  const html = useMemo(() => renderKatexHtml(latex, true), [latex])
  const isEmpty = !latex.trim()

  const selectNode = () => {
    if (typeof pos !== 'number') return
    const tr = editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos))
    editor.view.dispatch(tr)
  }

  const openEditor = () => {
    if (!editor.isEditable || typeof pos !== 'number') return
    mathEditorBridge.open({
      pos,
      kind: 'mathBlock',
      latex,
      ink,
      box,
      label: numbered,
      blockAlign,
      rect: wrapRef.current?.getBoundingClientRect() ?? null,
    })
  }

  return (
    <NodeViewWrapper
      ref={wrapRef}
      dir="ltr"
      data-id={uid || undefined}
      data-math-block=""
      data-latex={latex}
      data-math-box={box}
      data-block-align={blockAlign}
      data-text-ink={ink !== 'default' ? ink : undefined}
      onClick={(e: React.MouseEvent) => {
        if (!editor.isEditable) return
        e.preventDefault()
        e.stopPropagation()
        if (selected) {
          openEditor()
        } else {
          selectNode()
        }
      }}
      onDoubleClick={(e: React.MouseEvent) => {
        if (!editor.isEditable) return
        e.preventDefault()
        e.stopPropagation()
        openEditor()
      }}
      className={cn(
        'mynota-math-block',
        isEmpty && 'mynota-math-empty',
        selected && 'mynota-math-selected',
      )}
    >
      <div className="mynota-math-block-inner" contentEditable={false}>
        <div
          className="mynota-math-katex"
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {isEmpty && editor.isEditable && (
          <span className="mynota-math-placeholder">{t('pages.math.emptyPlaceholder')}</span>
        )}
      </div>
      {eqNum !== null && (
        <span className="mynota-math-number" contentEditable={false} aria-label={`(${eqNum})`}>
          ({eqNum})
        </span>
      )}
    </NodeViewWrapper>
  )
}

function openSelectedMathNode(editor: Editor): boolean {
  const { selection } = editor.state
  if (!(selection instanceof NodeSelection)) return false
  const node = selection.node
  if (node.type.name !== 'mathInline' && node.type.name !== 'mathBlock') return false
  if (!editor.isEditable) return false
  const pos = selection.from
  const dom = editor.view.nodeDOM(pos)
  const rect = dom instanceof HTMLElement ? dom.getBoundingClientRect() : null
  mathEditorBridge.open({
    pos,
    kind: node.type.name,
    latex: String(node.attrs.latex ?? ''),
    ink: normalizeInk(node.attrs.ink),
    box: normalizeBox(node.attrs.box),
    label: Boolean(node.attrs.label),
    displayStyle: Boolean(node.attrs.displayStyle),
    blockAlign: normalizeBlockAlign(node.attrs.blockAlign),
    rect,
  })
  return true
}

export const MathInlineNode = InlineMath.extend({
  name: 'mathInline',
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') ?? '',
        renderHTML: (attrs) => ({ 'data-latex': String(attrs.latex ?? '') }),
      },
      ink: {
        default: 'default',
        parseHTML: (el) => normalizeInk(el.getAttribute('data-text-ink')),
        renderHTML: (attrs) =>
          attrs.ink && attrs.ink !== 'default' ? { 'data-text-ink': String(attrs.ink) } : {},
      },
      box: {
        default: 'none',
        parseHTML: (el) => normalizeBox(el.getAttribute('data-math-box')),
        renderHTML: (attrs) =>
          attrs.box && attrs.box !== 'none' ? { 'data-math-box': String(attrs.box) } : {},
      },
      displayStyle: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-display-style') === 'true',
        renderHTML: (attrs) => (attrs.displayStyle ? { 'data-display-style': 'true' } : {}),
      },
    }
  },

  renderText({ node }) {
    const latex = String(node.attrs.latex ?? '').trim()
    return latex ? `$${latex}$` : ''
  },

  parseHTML() {
    return [
      { tag: 'span[data-math-inline]' },
      { tag: 'span[data-type="inline-math"]' },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-math-inline': '',
        dir: 'ltr',
        class: 'mynota-math-inline',
      }),
    ]
  },

  addInputRules() {
    return [
      // `$x^2$` on closing `$` (ignores currency like `$20 and $10`, ignores codeBlock)
      new InputRule({
        find: /\$([^$\n]+?)\$$/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.name === 'codeBlock') return
          const prevChar =
            range.from > $from.start()
              ? state.doc.textBetween(range.from - 1, range.from, '', '')
              : ''
          if (prevChar === '\\' || prevChar === '$') return
          const inner = match[1] ?? ''
          if (!isLikelyInlineMath(inner)) return
          const node = this.type.create({ latex: inner.trim() })
          state.tr.replaceWith(range.from, range.to, [node, state.schema.text(' ')])
        },
      }),
      // `\(...\)` -> inline math
      new InputRule({
        find: /\\\((.+?)\\\)$/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.name === 'codeBlock') return
          const inner = (match[1] ?? '').trim()
          if (!inner) return
          const node = this.type.create({ latex: inner })
          state.tr.replaceWith(range.from, range.to, [node, state.schema.text(' ')])
        },
      }),
    ]
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => openSelectedMathNode(this.editor),
      Backspace: () => {
        const { state, view } = this.editor
        const { selection } = state
        if (!selection.empty) return false
        const $from = selection.$from
        const nodeBefore = $from.nodeBefore
        if (nodeBefore && nodeBefore.type.name === 'mathInline') {
          const pos = $from.pos - nodeBefore.nodeSize
          view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, pos)))
          return true
        }
        return false
      },
      Delete: () => {
        const { state, view } = this.editor
        const { selection } = state
        if (!selection.empty) return false
        const $from = selection.$from
        const nodeAfter = $from.nodeAfter
        if (nodeAfter && nodeAfter.type.name === 'mathInline') {
          view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, $from.pos)))
          return true
        }
        return false
      },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathInlineView)
  },
})

export const MathBlockNode = BlockMath.extend({
  name: 'mathBlock',
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') ?? '',
        renderHTML: (attrs) => ({ 'data-latex': String(attrs.latex ?? '') }),
      },
      label: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-math-label') === 'true',
        renderHTML: (attrs) => (attrs.label ? { 'data-math-label': 'true' } : {}),
      },
      ink: {
        default: 'default',
        parseHTML: (el) => normalizeInk(el.getAttribute('data-text-ink')),
        renderHTML: (attrs) =>
          attrs.ink && attrs.ink !== 'default' ? { 'data-text-ink': String(attrs.ink) } : {},
      },
      box: {
        default: 'none',
        parseHTML: (el) => normalizeBox(el.getAttribute('data-math-box')),
        renderHTML: (attrs) =>
          attrs.box && attrs.box !== 'none' ? { 'data-math-box': String(attrs.box) } : {},
      },
      blockAlign: {
        default: 'center',
        parseHTML: (el) => normalizeBlockAlign(el.getAttribute('data-block-align')),
        renderHTML: (attrs) =>
          attrs.blockAlign && attrs.blockAlign !== 'center'
            ? { 'data-block-align': String(attrs.blockAlign) }
            : {},
      },
    }
  },

  renderText({ node }) {
    const latex = String(node.attrs.latex ?? '').trim()
    return latex ? `$$\n${latex}\n$$` : ''
  },

  parseHTML() {
    return [
      { tag: 'div[data-math-block]' },
      { tag: 'div[data-type="block-math"]' },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-math-block': '',
        dir: 'ltr',
        class: 'mynota-math-block',
      }),
    ]
  },

  addInputRules() {
    return [
      // `$$x^2$$` on a line -> mathBlock
      new InputRule({
        find: /^\$\$([^$\n]+)\$\$$/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.name === 'codeBlock') return
          const inner = (match[1] ?? '').trim()
          if (!inner) return
          const node = this.type.create({ latex: inner })
          const replaceFrom = $from.depth > 0 ? $from.before() : range.from
          const replaceTo = $from.depth > 0 ? $from.after() : range.to
          if ($from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), this.type)) {
            state.tr.replaceWith(replaceFrom, replaceTo, node)
          }
        },
      }),
      // `\[...\]` -> mathBlock
      new InputRule({
        find: /^\\\[(.+?)\\\]$/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.name === 'codeBlock') return
          const inner = (match[1] ?? '').trim()
          if (!inner) return
          const node = this.type.create({ latex: inner })
          const replaceFrom = $from.depth > 0 ? $from.before() : range.from
          const replaceTo = $from.depth > 0 ? $from.after() : range.to
          if ($from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), this.type)) {
            state.tr.replaceWith(replaceFrom, replaceTo, node)
          }
        },
      }),
    ]
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        if (openSelectedMathNode(this.editor)) return true
        const { state, view } = this.editor
        const { $from } = state.selection
        if (!state.selection.empty || $from.parent.type.name !== 'paragraph') {
          return false
        }
        const parentText = $from.parent.textContent
        const isWholeDollarBlock = parentText.trim() === '$$'
        const textBeforeCursor = state.doc.textBetween($from.start(), $from.pos, '', '')
        const isTrailingDollarBlock = textBeforeCursor.endsWith('$$') && !isWholeDollarBlock

        if (!isWholeDollarBlock && !isTrailingDollarBlock) {
          return false
        }
        if (!$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), this.type)) {
          return false
        }

        const blockPos = $from.before()
        const blockEnd = $from.after()
        const mathNode = this.type.create({ latex: '' })
        let insertedPos = blockPos

        if (isWholeDollarBlock) {
          const tr = state.tr.replaceWith(blockPos, blockEnd, mathNode)
          tr.setSelection(NodeSelection.create(tr.doc, blockPos))
          view.dispatch(tr)
        } else {
          // Split mid-sentence paragraph around `$$` into [before, mathBlock, after]
          const paraType = state.schema.nodes.paragraph
          if (!paraType) return false
          const beforeContent = $from.parent.content.cut(0, Math.max(0, $from.parentOffset - 2))
          const afterContent = $from.parent.content.cut($from.parentOffset)
          const replacement: PmNode[] = []
          if (beforeContent.size > 0) replacement.push(paraType.create($from.parent.attrs, beforeContent))
          const beforeSize = replacement[0]?.nodeSize ?? 0
          insertedPos = blockPos + beforeSize
          replacement.push(mathNode)
          if (afterContent.size > 0) replacement.push(paraType.create($from.parent.attrs, afterContent))
          const tr = state.tr.replaceWith(blockPos, blockEnd, replacement)
          tr.setSelection(NodeSelection.create(tr.doc, insertedPos))
          view.dispatch(tr)
        }

        window.setTimeout(() => {
          const dom = view.nodeDOM(insertedPos)
          mathEditorBridge.open({
            pos: insertedPos,
            kind: 'mathBlock',
            latex: '',
            ink: 'default',
            box: 'none',
            label: false,
            blockAlign: 'center',
            rect: dom instanceof HTMLElement ? dom.getBoundingClientRect() : null,
          })
        }, 10)
        return true
      },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView)
  },
})

/** Opens an interactive equation editor for an existing or newly inserted math node. */
export function MathEditorPopover({ editor }: { editor: Editor }) {
  const { t } = useTranslation()
  const aiKey = useAiKey((s) => s.key)
  const [target, setTarget] = useState<MathEditorTarget | null>(() => mathEditorBridge.get())
  const [draft, setDraft] = useState('')
  const [kind, setKind] = useState<'mathInline' | 'mathBlock'>('mathBlock')
  const [ink, setInk] = useState<TextInkToken>('default')
  const [box, setBox] = useState<MathBoxStyle>('none')
  const [numbered, setNumbered] = useState(false)
  const [displayStyle, setDisplayStyle] = useState(false)
  const [blockAlign, setBlockAlign] = useState<MathBlockAlign>('center')
  const [copied, setCopied] = useState(false)
  const [symbolsOpen, setSymbolsOpen] = useState(false)
  const [isTouch, setIsTouch] = useState(false)
  const [caretPos, setCaretPos] = useState(0)
  const [acIndex, setAcIndex] = useState(0)

  // Optional AI helper state
  const [aiDesc, setAiDesc] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiPreview, setAiPreview] = useState<string | null>(null)
  const [aiError, setAiError] = useState<string | null>(null)

  const inputRef = useRef<HTMLTextAreaElement>(null)
  const initialRef = useRef<MathEditorTarget | null>(null)

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)')
    const sync = () => setIsTouch(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    return mathEditorBridge.subscribe((next) => {
      setTarget(next)
      setCopied(false)
      setSymbolsOpen(false)
      setAiDesc('')
      setAiPreview(null)
      setAiError(null)
      setAcIndex(0)
      if (next) {
        initialRef.current = { ...next }
        setDraft(next.latex)
        setKind(next.kind)
        setInk(next.ink)
        setBox(next.box)
        setNumbered(next.label)
        setDisplayStyle(Boolean(next.displayStyle))
        setBlockAlign(next.blockAlign ?? 'center')
        setCaretPos(next.latex.length)
        window.setTimeout(() => {
          inputRef.current?.focus()
          inputRef.current?.select()
        }, 15)
      } else {
        initialRef.current = null
      }
    })
  }, [])

  const applyUpdate = (
    nextLatex: string,
    nextKind: 'mathInline' | 'mathBlock',
    nextInk: TextInkToken,
    nextBox: MathBoxStyle,
    nextLabel: boolean,
    nextDisplayStyle: boolean,
    nextBlockAlign: MathBlockAlign,
    recordHistory = false,
  ): number | null => {
    if (!target) return null
    const { state, view } = editor
    const node = state.doc.nodeAt(target.pos)
    if (!node) return null

    const attrs = {
      ...node.attrs,
      latex: nextLatex,
      ink: nextInk,
      box: nextBox,
      ...(nextKind === 'mathBlock'
        ? { label: nextLabel, blockAlign: nextBlockAlign }
        : { displayStyle: nextDisplayStyle }),
    }

    if (node.type.name === nextKind) {
      const tr = state.tr.setNodeMarkup(target.pos, undefined, attrs)
      if (!recordHistory) tr.setMeta('addToHistory', false)
      view.dispatch(tr)
      return target.pos
    }

    const newType = state.schema.nodes[nextKind]
    if (!newType) return null
    const newNode = newType.create(
      nextKind === 'mathBlock'
        ? { latex: nextLatex, ink: nextInk, box: nextBox, label: nextLabel, blockAlign: nextBlockAlign }
        : { latex: nextLatex, ink: nextInk, box: nextBox, displayStyle: nextDisplayStyle },
    )
    const tr = state.tr
    if (!recordHistory) tr.setMeta('addToHistory', false)

    if (nextKind === 'mathBlock') {
      const $pos = state.doc.resolve(target.pos)
      if ($pos.parent.type.name === 'paragraph') {
        const pFrom = $pos.before()
        const pTo = $pos.after()
        // Split paragraph around the inline node into [before, mathBlock, after]
        const beforeSlice = $pos.parent.content.cut(0, $pos.parentOffset)
        const afterSlice = $pos.parent.content.cut(
          Math.min($pos.parent.content.size, $pos.parentOffset + node.nodeSize),
        )
        const replacement: PmNode[] = []
        if (beforeSlice.size > 0) replacement.push($pos.parent.type.create($pos.parent.attrs, beforeSlice))
        const blockInsertPos = pFrom + (replacement[0]?.nodeSize ?? 0)
        replacement.push(newNode)
        if (afterSlice.size > 0) replacement.push($pos.parent.type.create($pos.parent.attrs, afterSlice))
        tr.replaceWith(pFrom, pTo, replacement)
        view.dispatch(tr)
        setTarget((cur) => (cur ? { ...cur, pos: blockInsertPos, kind: nextKind } : null))
        return blockInsertPos
      }
      const afterBlock = $pos.after()
      tr.delete(target.pos, target.pos + node.nodeSize)
      const mapped = tr.mapping.map(afterBlock)
      tr.insert(mapped, newNode)
      view.dispatch(tr)
      setTarget((cur) => (cur ? { ...cur, pos: mapped, kind: nextKind } : null))
      return mapped
    }

    // Converting mathBlock -> mathInline wrapped in paragraph
    const paraType = state.schema.nodes.paragraph
    if (!paraType) return null
    const para = paraType.create(null, newNode)
    tr.replaceWith(target.pos, target.pos + node.nodeSize, para)
    const inlinePos = target.pos + 1
    view.dispatch(tr)
    setTarget((cur) => (cur ? { ...cur, pos: inlinePos, kind: nextKind } : null))
    return inlinePos
  }

  const handleSetKind = (nextKind: 'mathInline' | 'mathBlock') => {
    if (nextKind === kind) return
    setKind(nextKind)
    applyUpdate(draft, nextKind, ink, box, numbered, displayStyle, blockAlign, true)
  }

  const handleToggleKind = () => {
    handleSetKind(kind === 'mathBlock' ? 'mathInline' : 'mathBlock')
  }

  const handleCancel = () => {
    if (aiPreview !== null) {
      setAiPreview(null)
      return
    }
    const init = initialRef.current
    if (init && target) {
      applyUpdate(
        init.latex,
        init.kind,
        init.ink,
        init.box,
        init.label,
        Boolean(init.displayStyle),
        init.blockAlign ?? 'center',
        false,
      )
    }
    mathEditorBridge.close()
    editor.commands.focus()
  }

  const handleDone = () => {
    const init = initialRef.current
    if (init && target) {
      const changed =
        init.latex !== draft ||
        init.kind !== kind ||
        init.ink !== ink ||
        init.box !== box ||
        init.label !== numbered ||
        Boolean(init.displayStyle) !== displayStyle ||
        (init.blockAlign ?? 'center') !== blockAlign
      if (changed) {
        // Restore initial snapshot without history so the final commit forms exactly one Undo step.
        const restoredPos = applyUpdate(
          init.latex,
          init.kind,
          init.ink,
          init.box,
          init.label,
          Boolean(init.displayStyle),
          init.blockAlign ?? 'center',
          false,
        )
        if (restoredPos !== null) {
          const { state, view } = editor
          const node = state.doc.nodeAt(restoredPos)
          if (node && node.type.name === kind) {
            const tr = state.tr.setNodeMarkup(restoredPos, undefined, {
              ...node.attrs,
              latex: draft,
              ink,
              box,
              ...(kind === 'mathBlock'
                ? { label: numbered, blockAlign }
                : { displayStyle }),
            })
            view.dispatch(tr)
          } else if (node) {
            applyUpdate(draft, kind, ink, box, numbered, displayStyle, blockAlign, true)
          }
        }
      }
    }
    mathEditorBridge.close()
    editor.commands.focus()
  }

  const handleDelete = () => {
    if (!target) return
    const node = editor.state.doc.nodeAt(target.pos)
    if (node) {
      editor.view.dispatch(editor.state.tr.delete(target.pos, target.pos + node.nodeSize))
    }
    mathEditorBridge.close()
    editor.commands.focus()
  }

  const insertIntoDraft = (snippet: string) => {
    const el = inputRef.current
    const start = el?.selectionStart ?? draft.length
    const end = el?.selectionEnd ?? draft.length
    const { nextValue, nextCaret } = insertSnippetAtCursor(draft, start, end, snippet)
    setDraft(nextValue)
    setCaretPos(nextCaret)
    applyUpdate(nextValue, kind, ink, box, numbered, displayStyle, blockAlign, false)
    window.setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus()
        inputRef.current.setSelectionRange(nextCaret, nextCaret)
      }
    }, 5)
  }

  const activeLatexToken = useMemo(
    () => getActiveLatexToken(draft, caretPos),
    [draft, caretPos],
  )
  const acItems = useMemo(
    () => (activeLatexToken ? filterLatexCommands(activeLatexToken.token, 8) : []),
    [activeLatexToken],
  )
  const clampedAcIndex = acItems.length === 0 ? 0 : Math.min(acIndex, acItems.length - 1)

  const applyAutocomplete = (entryIdx: number) => {
    const entry = acItems[entryIdx]
    if (!entry || !activeLatexToken) return false
    const nextValue = `${draft.slice(0, activeLatexToken.start)}${entry.insert}${draft.slice(caretPos)}`
    const nextCaret = activeLatexToken.start + entry.caretOffset
    setDraft(nextValue)
    setCaretPos(nextCaret)
    setAcIndex(0)
    applyUpdate(nextValue, kind, ink, box, numbered, displayStyle, blockAlign, false)
    window.setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus()
        inputRef.current.setSelectionRange(nextCaret, nextCaret)
      }
    }, 5)
    return true
  }

  const handleAiGenerate = async () => {
    const desc = aiDesc.trim()
    if (!desc || !aiKey || aiLoading) return
    setAiLoading(true)
    setAiError(null)
    setAiPreview(null)
    try {
      const adapter = createAdapter({
        provider: aiKey.provider,
        apiKey: aiKey.apiKey,
        model: aiKey.model,
        baseUrl: aiKey.baseUrl,
      })
      const res = await generateStructured({
        adapter,
        system: 'You are a concise LaTeX & mhchem equation generator.',
        prompt: formulaPrompt(desc),
        schema: FormulaResponseSchema,
        jsonSchema: toProviderSchema(FormulaResponseSchema),
        maxOutputTokens: 256,
      })
      setAiPreview(res.data.latex)
    } catch {
      setAiError(t('pages.math.aiFailed'))
    } finally {
      setAiLoading(false)
    }
  }

  const acceptAiPreview = () => {
    if (!aiPreview) return
    setDraft(aiPreview)
    applyUpdate(aiPreview, kind, ink, box, numbered, displayStyle, blockAlign, false)
    setAiPreview(null)
    setAiDesc('')
    inputRef.current?.focus()
  }

  const previewHtml = useMemo(
    () => renderKatexHtml(draft, kind === 'mathBlock', displayStyle),
    [draft, kind, displayStyle],
  )
  const syntaxError = useMemo(
    () => validateKatexSyntax(draft, kind === 'mathBlock'),
    [draft, kind],
  )
  const aiPreviewHtml = useMemo(
    () => (aiPreview ? renderKatexHtml(aiPreview, true) : ''),
    [aiPreview],
  )

  if (!target) return null

  const popoverStyle: React.CSSProperties | undefined =
    !isTouch && target.rect
      ? {
          position: 'fixed',
          top: Math.min(Math.max(16, target.rect.bottom + 8), Math.max(16, window.innerHeight - 460)),
          left: Math.min(Math.max(12, target.rect.left), Math.max(12, window.innerWidth - 440)),
          zIndex: 'var(--z-dialog, 50)',
        }
      : undefined

  return (
    <>
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={handleDone}
        className="mynota-print-hide fixed inset-0 z-[var(--z-dialog,50)] bg-scrim sm:bg-transparent"
      />
      <div
        role="dialog"
        aria-label={t('pages.math.editorTitle')}
        style={popoverStyle}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault()
            e.stopPropagation()
            handleDone()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            handleCancel()
          }
        }}
        className={cn(
          'mynota-print-hide z-[var(--z-dialog,50)] flex flex-col border-2 border-line bg-surface text-ink neo-shadow-lg',
          isTouch
            ? 'fixed inset-x-0 bottom-0 max-h-[84vh] rounded-t-neo-lg'
            : 'fixed w-[420px] max-w-[94vw] rounded-neo-lg',
        )}
      >
        {/* Sticky Live KaTeX Preview */}
        <div className="sticky top-0 z-[var(--z-sticky,10)] rounded-t-neo-lg border-b border-line-subtle bg-paper px-3.5 py-2.5">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            {/* Inline / Block segmented control */}
            <div
              role="group"
              aria-label={t('pages.math.editorTitle')}
              className="inline-flex overflow-hidden rounded border border-line-soft bg-surface"
            >
              <button
                type="button"
                aria-pressed={kind === 'mathInline'}
                onClick={() => handleSetKind('mathInline')}
                className={cn(
                  'h-6 cursor-pointer px-2 text-[11px] font-bold transition-colors',
                  kind === 'mathInline'
                    ? 'bg-selected text-selected-ink'
                    : 'text-ink-muted hover:bg-paper-sunken',
                )}
              >
                {t('pages.math.inlineMode')}
              </button>
              <button
                type="button"
                aria-pressed={kind === 'mathBlock'}
                onClick={() => handleSetKind('mathBlock')}
                className={cn(
                  'h-6 cursor-pointer border-s border-line-soft px-2 text-[11px] font-bold transition-colors',
                  kind === 'mathBlock'
                    ? 'bg-selected text-selected-ink'
                    : 'text-ink-muted hover:bg-paper-sunken',
                )}
              >
                {t('pages.math.blockMode')}
              </button>
            </div>

            <div className="flex items-center gap-1">
              {kind === 'mathInline' && (
                <button
                  type="button"
                  aria-pressed={displayStyle}
                  onClick={() => {
                    const next = !displayStyle
                    setDisplayStyle(next)
                    applyUpdate(draft, kind, ink, box, numbered, next, blockAlign, false)
                  }}
                  title={t('pages.math.displayStyle')}
                  className={cn(
                    'h-6 cursor-pointer rounded border px-2 text-[11px] font-bold',
                    displayStyle
                      ? 'border-line bg-selected text-selected-ink'
                      : 'border-line-soft bg-surface text-ink-muted hover:border-line',
                  )}
                >
                  {t('pages.math.displayStyleShort')}
                </button>
              )}
              {kind === 'mathBlock' && (
                <>
                  <div className="inline-flex overflow-hidden rounded border border-line-soft bg-surface">
                    {(['start', 'center', 'end'] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        aria-pressed={blockAlign === al}
                        aria-label={al}
                        onClick={() => {
                          setBlockAlign(al)
                          applyUpdate(draft, kind, ink, box, numbered, displayStyle, al, false)
                        }}
                        className={cn(
                          'inline-flex h-6 w-6 cursor-pointer items-center justify-center',
                          blockAlign === al
                            ? 'bg-selected text-selected-ink'
                            : 'text-ink-muted hover:bg-paper-sunken',
                        )}
                      >
                        {al === 'start' ? (
                          <AlignLeft size={12} aria-hidden />
                        ) : al === 'end' ? (
                          <AlignRight size={12} aria-hidden />
                        ) : (
                          <AlignCenter size={12} aria-hidden />
                        )}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !numbered
                      setNumbered(next)
                      applyUpdate(draft, kind, ink, box, next, displayStyle, blockAlign, false)
                    }}
                    aria-pressed={numbered}
                    title={t('pages.math.numberEq')}
                    className={cn(
                      'inline-flex h-6 cursor-pointer items-center gap-0.5 rounded border px-2 text-[11px] font-bold',
                      numbered
                        ? 'border-line bg-selected text-selected-ink'
                        : 'border-line-soft bg-surface hover:border-line',
                    )}
                  >
                    <Hash size={11} aria-hidden />
                    <span>(1)</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div
            dir="ltr"
            data-text-ink={ink !== 'default' ? ink : undefined}
            className="flex min-h-[48px] items-center justify-center overflow-x-auto rounded-neo border border-line-subtle bg-surface px-3 py-2"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
          {syntaxError && (
            <p className="mt-1.5 text-xs font-semibold text-danger">
              {syntaxError.message}
              {syntaxError.position !== null ? ` (${t('pages.math.position')} ${syntaxError.position})` : ''}
            </p>
          )}
        </div>

        {/* LaTeX Editor Body */}
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">
          <div className="relative space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor="mynota-latex-input" className="text-xs font-bold text-ink-muted">
                LaTeX / mhchem
              </label>
              <button
                type="button"
                onClick={() => setSymbolsOpen(true)}
                className="inline-flex h-6 cursor-pointer items-center gap-1 rounded bg-paper-sunken px-2 text-[11px] font-bold text-ink hover:bg-selected hover:text-selected-ink"
              >
                <span>Σ</span>
                <span>{t('pages.math.symbolsBtn')}</span>
              </button>
            </div>
            <textarea
              ref={inputRef}
              id="mynota-latex-input"
              dir="ltr"
              rows={kind === 'mathBlock' ? 3 : 2}
              value={draft}
              placeholder="\frac{a}{b}  or  \ce{H2O}"
              onSelect={(e) => setCaretPos(e.currentTarget.selectionStart ?? 0)}
              onChange={(e) => {
                const v = e.target.value
                setDraft(v)
                setCaretPos(e.target.selectionStart ?? v.length)
                setAcIndex(0)
                applyUpdate(v, kind, ink, box, numbered, displayStyle, blockAlign, false)
              }}
              onKeyDown={(e) => {
                if (acItems.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setAcIndex((i) => (i + 1) % acItems.length)
                    return
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setAcIndex((i) => (i - 1 + acItems.length) % acItems.length)
                    return
                  }
                  if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                    e.preventDefault()
                    applyAutocomplete(clampedAcIndex)
                    return
                  }
                }
                if (e.altKey && (e.key === 'b' || e.key === 'B')) {
                  e.preventDefault()
                  handleToggleKind()
                  return
                }
                if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  if (aiPreview !== null) {
                    setAiPreview(null)
                    return
                  }
                  handleCancel()
                  return
                }
                if (e.key === 'Tab' && aiPreview) {
                  e.preventDefault()
                  acceptAiPreview()
                  return
                }
                if (e.key === 'Tab' && !e.shiftKey) {
                  const el = e.currentTarget
                  const nextStop = findNextBraceStop(draft, el.selectionEnd ?? 0)
                  if (nextStop !== null) {
                    e.preventDefault()
                    el.setSelectionRange(nextStop, nextStop)
                    setCaretPos(nextStop)
                    return
                  }
                }
                if (e.key === '{' || e.key === '(' || e.key === '[') {
                  const el = e.currentTarget
                  const pair = getAutoCloseInsertion(
                    draft,
                    el.selectionStart ?? draft.length,
                    el.selectionEnd ?? draft.length,
                    e.key,
                  )
                  if (pair) {
                    e.preventDefault()
                    flushSync(() => {
                      setDraft(pair.nextValue)
                      setCaretPos(pair.caretStart)
                    })
                    el.setSelectionRange(pair.caretStart, pair.caretEnd)
                    applyUpdate(
                      pair.nextValue,
                      kind,
                      ink,
                      box,
                      numbered,
                      displayStyle,
                      blockAlign,
                      false,
                    )
                    return
                  }
                }
                if (e.key === '}' || e.key === ')' || e.key === ']') {
                  const el = e.currentTarget
                  const advance = shouldOvertypeClosing(
                    draft,
                    el.selectionStart ?? 0,
                    el.selectionEnd ?? 0,
                    e.key,
                  )
                  if (advance !== null) {
                    e.preventDefault()
                    el.setSelectionRange(advance, advance)
                    setCaretPos(advance)
                    return
                  }
                }
                if (e.key === 'Backspace') {
                  const el = e.currentTarget
                  const deleted = deleteEmptyPair(
                    draft,
                    el.selectionStart ?? 0,
                    el.selectionEnd ?? 0,
                  )
                  if (deleted) {
                    e.preventDefault()
                    flushSync(() => {
                      setDraft(deleted.nextValue)
                      setCaretPos(deleted.caret)
                    })
                    el.setSelectionRange(deleted.caret, deleted.caret)
                    applyUpdate(
                      deleted.nextValue,
                      kind,
                      ink,
                      box,
                      numbered,
                      displayStyle,
                      blockAlign,
                      false,
                    )
                    return
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleDone()
                }
              }}
              className="w-full resize-y rounded-neo border-2 border-line bg-input-bg px-2.5 py-2 font-mono text-xs leading-relaxed text-ink focus:outline-none"
            />
            {acItems.length > 0 && (
              <div
                role="listbox"
                aria-label="LaTeX autocomplete"
                dir="ltr"
                className="flex flex-wrap gap-1 rounded-neo border border-line-soft bg-surface-overlay p-1.5 shadow-sm"
              >
                {acItems.map((entry, idx) => (
                  <button
                    key={entry.cmd}
                    type="button"
                    role="option"
                    aria-selected={idx === clampedAcIndex}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyAutocomplete(idx)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px]',
                      idx === clampedAcIndex
                        ? 'border-line bg-selected font-bold text-selected-ink'
                        : 'border-line-subtle bg-paper text-ink hover:border-line',
                    )}
                  >
                    <span className="font-sans font-semibold opacity-80">{entry.preview}</span>
                    <span>{entry.cmd}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Mobile Math Quick Key Row */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 [scrollbar-width:none] sm:hidden">
            {MOBILE_MATH_KEYS.map((k) => (
              <button
                key={k.label}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertIntoDraft(k.insert)}
                className="inline-flex h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-neo border border-line-soft bg-paper font-mono text-sm font-bold text-ink active:bg-selected active:text-selected-ink"
              >
                {k.label}
              </button>
            ))}
          </div>

          {/* Box & Ink Appearance */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-2">
            <div className="flex items-center gap-1">
              {(['none', 'box', 'underline'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => {
                    setBox(b)
                    applyUpdate(draft, kind, ink, b, numbered, displayStyle, blockAlign, false)
                  }}
                  className={cn(
                    'h-7 cursor-pointer rounded px-2 text-[11px] font-bold',
                    box === b ? 'bg-selected text-selected-ink' : 'bg-paper-sunken text-ink-muted hover:text-ink',
                  )}
                >
                  {t(`pages.math.box.${b}`)}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              {TEXT_INKS.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  aria-label={item.token}
                  onClick={() => {
                    setInk(item.token)
                    applyUpdate(draft, kind, item.token, box, numbered, displayStyle, blockAlign, false)
                  }}
                  style={{ color: item.cssVar }}
                  className={cn(
                    'flex size-6 cursor-pointer items-center justify-center rounded-full border text-[11px] font-black',
                    ink === item.token ? 'border-line ring-2 ring-brand' : 'border-line-soft',
                  )}
                >
                  Σ
                </button>
              ))}
            </div>
          </div>

          {/* Optional AI "Describe it" helper (only when an AI key/provider exists) */}
          {aiKey && (
            <div className="space-y-1.5 rounded-neo border border-line-subtle bg-paper-sunken p-2">
              <div className="flex items-center gap-1.5">
                <Sparkles size={13} aria-hidden className="shrink-0 text-brand" />
                <input
                  type="text"
                  value={aiDesc}
                  onChange={(e) => setAiDesc(e.target.value)}
                  placeholder={t('pages.math.describePlaceholder')}
                  aria-label={t('pages.math.describePlaceholder')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void handleAiGenerate()
                    } else if (e.key === 'Tab' && aiPreview) {
                      e.preventDefault()
                      acceptAiPreview()
                    } else if (e.key === 'Escape') {
                      e.preventDefault()
                      e.stopPropagation()
                      if (aiPreview) setAiPreview(null)
                      else inputRef.current?.focus()
                    }
                  }}
                  className="h-8 min-w-0 flex-1 rounded border border-line-soft bg-input-bg px-2 text-xs text-ink focus:border-line focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!aiDesc.trim() || aiLoading}
                  onClick={() => void handleAiGenerate()}
                  className="h-8 shrink-0 cursor-pointer rounded border border-line bg-surface px-2.5 text-xs font-bold hover:bg-selected hover:text-selected-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {aiLoading ? '…' : t('pages.math.generate')}
                </button>
              </div>
              {aiError && <p className="text-[11px] font-semibold text-danger">{aiError}</p>}
              {aiPreview && (
                <div className="space-y-1.5 rounded border border-line-soft bg-surface p-2">
                  <div
                    dir="ltr"
                    className="overflow-x-auto text-center"
                    dangerouslySetInnerHTML={{ __html: aiPreviewHtml }}
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAiPreview(null)}
                      className="h-6 cursor-pointer rounded px-2 text-[11px] font-semibold text-ink-muted hover:bg-paper-sunken"
                    >
                      {t('pages.math.dismiss')} (Esc)
                    </button>
                    <button
                      type="button"
                      onClick={acceptAiPreview}
                      className="h-6 cursor-pointer rounded bg-selected px-2 text-[11px] font-bold text-selected-ink"
                    >
                      {t('pages.math.accept')} (Tab)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 border-t border-line-subtle bg-paper-sunken px-3.5 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(draft)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1500)
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded px-2 text-xs font-semibold text-ink-muted hover:bg-surface hover:text-ink"
            >
              {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
              <span>{copied ? t('pages.editor.copied') : t('pages.math.copyLatex')}</span>
            </button>
            <button
              type="button"
              onClick={handleDelete}
              aria-label={t('common.delete')}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded px-2 text-xs font-semibold text-danger hover:bg-danger-soft"
            >
              <Trash2 size={13} aria-hidden />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded border border-line-soft bg-surface px-2.5 text-xs font-semibold hover:bg-paper"
            >
              <X size={13} aria-hidden />
              <span>{t('common.cancel')}</span>
            </button>
            <button
              type="button"
              onClick={handleDone}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded border-2 border-line bg-selected px-3 text-xs font-bold text-selected-ink"
            >
              <Check size={13} aria-hidden />
              <span>{t('pages.math.done')}</span>
            </button>
          </div>
        </div>
      </div>

      <SymbolPalette
        open={symbolsOpen}
        mode="latex"
        onClose={() => setSymbolsOpen(false)}
        onPickSymbol={(entry) => {
          insertIntoDraft(`${entry.latex} `)
          setSymbolsOpen(false)
        }}
        onPickTemplate={(snippet) => {
          insertIntoDraft(snippet)
          setSymbolsOpen(false)
        }}
      />
    </>
  )
}
