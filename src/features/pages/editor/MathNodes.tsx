import { useEffect, useMemo, useRef, useState } from 'react'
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
import { SymbolPalette } from './SymbolPalette'
import { TEXT_INKS, type TextInkToken } from './tokens'

export type MathBoxStyle = 'none' | 'box' | 'underline'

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
export function renderKatexHtml(latex: string, displayMode: boolean): string {
  const source = latex.trim() || '\\square'
  return katex.renderToString(source, {
    displayMode,
    throwOnError: false,
    output: 'htmlAndMathml',
    trust: false,
    strict: 'ignore',
    errorColor: '#c2261d',
  })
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

function MathInlineView({ node, editor, getPos, selected }: NodeViewProps) {
  const { t } = useTranslation()
  const latex = String(node.attrs.latex ?? '')
  const ink = normalizeInk(node.attrs.ink)
  const box = normalizeBox(node.attrs.box)
  const wrapRef = useRef<HTMLSpanElement>(null)

  const html = useMemo(() => renderKatexHtml(latex, false), [latex])
  const isEmpty = !latex.trim()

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
      data-text-ink={ink !== 'default' ? ink : undefined}
      onClick={(e: React.MouseEvent) => {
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

  const openEditor = () => {
    if (!editor.isEditable || typeof pos !== 'number') return
    mathEditorBridge.open({
      pos,
      kind: 'mathBlock',
      latex,
      ink,
      box,
      label: numbered,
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
      data-text-ink={ink !== 'default' ? ink : undefined}
      onClick={(e: React.MouseEvent) => {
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
    }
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
    }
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
        if (
          !state.selection.empty ||
          $from.parent.type.name !== 'paragraph' ||
          $from.parent.textContent.trim() !== '$$'
        ) {
          return false
        }
        const blockPos = $from.before()
        const blockEnd = $from.after()
        if (!$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), this.type)) {
          return false
        }
        const node = this.type.create({ latex: '' })
        const tr = state.tr.replaceWith(blockPos, blockEnd, node)
        tr.setSelection(NodeSelection.create(tr.doc, blockPos))
        view.dispatch(tr)
        window.setTimeout(() => {
          const dom = view.nodeDOM(blockPos)
          mathEditorBridge.open({
            pos: blockPos,
            kind: 'mathBlock',
            latex: '',
            ink: 'default',
            box: 'none',
            label: false,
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
  const [copied, setCopied] = useState(false)
  const [symbolsOpen, setSymbolsOpen] = useState(false)
  const [isTouch, setIsTouch] = useState(false)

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
      if (next) {
        initialRef.current = { ...next }
        setDraft(next.latex)
        setKind(next.kind)
        setInk(next.ink)
        setBox(next.box)
        setNumbered(next.label)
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
      ...(nextKind === 'mathBlock' ? { label: nextLabel } : {}),
    }

    if (node.type.name === nextKind) {
      view.dispatch(state.tr.setNodeMarkup(target.pos, undefined, attrs))
      return target.pos
    }

    const newType = state.schema.nodes[nextKind]
    if (!newType) return null
    const newNode = newType.create(
      nextKind === 'mathBlock'
        ? { latex: nextLatex, ink: nextInk, box: nextBox, label: nextLabel }
        : { latex: nextLatex, ink: nextInk, box: nextBox },
    )
    const tr = state.tr
    if (nextKind === 'mathBlock') {
      const $pos = state.doc.resolve(target.pos)
      // If converting inline inside a paragraph that only holds this node, replace the paragraph
      if ($pos.parent.type.name === 'paragraph' && $pos.parent.childCount === 1) {
        const pFrom = $pos.before()
        const pTo = $pos.after()
        tr.replaceWith(pFrom, pTo, newNode)
        view.dispatch(tr)
        setTarget((cur) => (cur ? { ...cur, pos: pFrom, kind: nextKind } : null))
        return pFrom
      }
      // Insert block after current block & remove inline node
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

  const handleToggleKind = () => {
    const nextKind = kind === 'mathBlock' ? 'mathInline' : 'mathBlock'
    setKind(nextKind)
    applyUpdate(draft, nextKind, ink, box, numbered)
  }

  const handleCancel = () => {
    if (aiPreview !== null) {
      setAiPreview(null)
      return
    }
    const init = initialRef.current
    if (init && target) {
      applyUpdate(init.latex, init.kind, init.ink, init.box, init.label)
    }
    mathEditorBridge.close()
    editor.commands.focus()
  }

  const handleDone = () => {
    applyUpdate(draft, kind, ink, box, numbered)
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
    applyUpdate(nextValue, kind, ink, box, numbered)
    window.setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus()
        inputRef.current.setSelectionRange(nextCaret, nextCaret)
      }
    }, 5)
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
    applyUpdate(aiPreview, kind, ink, box, numbered)
    setAiPreview(null)
    setAiDesc('')
    inputRef.current?.focus()
  }

  const previewHtml = useMemo(() => renderKatexHtml(draft, kind === 'mathBlock'), [draft, kind])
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
          top: Math.min(Math.max(16, target.rect.bottom + 8), Math.max(16, window.innerHeight - 430)),
          left: Math.min(Math.max(12, target.rect.left), Math.max(12, window.innerWidth - 440)),
          zIndex: 55,
        }
      : undefined

  return (
    <>
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={handleDone}
        className="mynota-print-hide fixed inset-0 z-50 bg-scrim sm:bg-transparent"
      />
      <div
        role="dialog"
        aria-label={t('pages.math.editorTitle')}
        style={popoverStyle}
        className={cn(
          'mynota-print-hide z-55 flex flex-col border-2 border-line bg-surface text-ink neo-shadow-lg',
          isTouch
            ? 'fixed inset-x-0 bottom-0 max-h-[84vh] rounded-t-neo-lg'
            : 'fixed w-[420px] max-w-[94vw] rounded-neo-lg',
        )}
      >
        {/* Sticky Live KaTeX Preview */}
        <div className="sticky top-0 z-10 border-b border-line-subtle bg-paper px-3.5 py-2.5 rounded-t-neo-lg">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wide text-ink-faint uppercase">
              {t('pages.math.preview')}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleToggleKind}
                title="Alt+B"
                className="h-6 cursor-pointer rounded border border-line-soft bg-surface px-2 text-[11px] font-bold hover:border-line"
              >
                {kind === 'mathBlock' ? t('pages.math.blockMode') : t('pages.math.inlineMode')}
              </button>
              {kind === 'mathBlock' && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !numbered
                    setNumbered(next)
                    applyUpdate(draft, kind, ink, box, next)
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
          <div className="space-y-1">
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
              onChange={(e) => {
                const v = e.target.value
                setDraft(v)
                applyUpdate(v, kind, ink, box, numbered)
              }}
              onKeyDown={(e) => {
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
                  handleDone()
                  return
                }
                if (e.key === 'Tab' && aiPreview) {
                  e.preventDefault()
                  acceptAiPreview()
                  return
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleDone()
                }
              }}
              className="w-full resize-y rounded-neo border-2 border-line bg-input-bg px-2.5 py-2 font-mono text-xs leading-relaxed text-ink focus:outline-none"
            />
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
                    applyUpdate(draft, kind, ink, b, numbered)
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
                    applyUpdate(draft, kind, item.token, box, numbered)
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
