import { Extension, Mark, mergeAttributes } from '@tiptap/core'
import type { Editor } from '@tiptap/core'

export type TextAlignValue = 'start' | 'center' | 'end' | 'justify'
export type BlockAlignValue = 'start' | 'center' | 'end' | 'full'

export type FontSizeStep = 'xs' | 's' | 'm' | 'l' | 'xl' | 'xxl'
export type FontFamilyToken = 'page' | 'marker' | 'pencil' | 'script' | 'clean' | 'serif' | 'mono'

export const FONT_SIZE_STEPS: readonly FontSizeStep[] = ['xs', 's', 'm', 'l', 'xl', 'xxl']

export const FONT_SIZE_SCALES: Record<FontSizeStep, number> = {
  xs: 0.75,
  s: 0.875,
  m: 1,
  l: 1.25,
  xl: 1.6,
  xxl: 2.2,
}

/** Ruled-line step multiplier for each font size step (1× up to l, 2× for xl/xxl). */
export const FONT_SIZE_LINE_STEPS: Record<FontSizeStep, number> = {
  xs: 1,
  s: 1,
  m: 1,
  l: 1,
  xl: 2,
  xxl: 2,
}

export const FONT_FAMILY_TOKENS: readonly FontFamilyToken[] = [
  'page',
  'marker',
  'pencil',
  'script',
  'clean',
  'serif',
  'mono',
]

export const TEXT_ALIGN_NODE_TYPES = [
  'paragraph',
  'heading',
  'listItem',
  'taskItem',
  'blockquote',
  'callout',
  'flowChain',
] as const

export const BLOCK_ALIGN_NODE_TYPES = [
  'table',
  'mathBlock',
  'drawing',
  'image',
  'chart',
  'callout',
  'columns',
] as const

/** Converts physical shortcut ('left' | 'right') into logical ('start' | 'end') for the block direction. */
export function physicalToLogicalAlign(
  physical: 'left' | 'center' | 'right' | 'justify',
  dir: 'ltr' | 'rtl',
): TextAlignValue {
  if (physical === 'center' || physical === 'justify') return physical
  if (dir === 'rtl') return physical === 'left' ? 'end' : 'start'
  return physical === 'left' ? 'start' : 'end'
}

/** Converts logical alignment into physical alignment for display/highlighting. */
export function logicalToPhysicalAlign(
  logical: TextAlignValue | null | undefined,
  dir: 'ltr' | 'rtl',
): 'left' | 'center' | 'right' | 'justify' {
  const val = logical ?? 'start'
  if (val === 'center' || val === 'justify') return val
  if (dir === 'rtl') return val === 'start' ? 'right' : 'left'
  return val === 'start' ? 'left' : 'right'
}

/** Resolves effective direction ('ltr' | 'rtl') of the currently selected block in the editor. */
export function getActiveBlockDir(editor: Editor): 'ltr' | 'rtl' {
  try {
    const dom = editor.view.domAtPos(editor.state.selection.from).node
    const el = dom.nodeType === 1 ? (dom as HTMLElement) : dom.parentElement
    if (el) {
      const nearestDir = el.closest('[dir]')
      if (nearestDir) {
        const d = nearestDir.getAttribute('dir')
        if (d === 'rtl' || d === 'ltr') return d
      }
      const computed = getComputedStyle(el).direction
      if (computed === 'rtl') return 'rtl'
    }
  } catch {
    // ignore DOM lookup errors in headless/unit tests
  }
  return typeof document !== 'undefined' && document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr'
}

/** Steps a font size up (+1) or down (-1) within `xs..xxl`. */
export function stepFontSize(current: FontSizeStep | null | undefined, delta: 1 | -1): FontSizeStep {
  const cur: FontSizeStep = current && FONT_SIZE_STEPS.includes(current) ? current : 'm'
  const idx = FONT_SIZE_STEPS.indexOf(cur)
  const nextIdx = Math.min(FONT_SIZE_STEPS.length - 1, Math.max(0, idx + delta))
  return FONT_SIZE_STEPS[nextIdx] ?? 'm'
}

/** Computes whole ruled-line height multiplier (`>= 1`) for an arbitrary visual element height. */
export function snapLineSteps(contentHeightPx: number, lineStepPx: number): number {
  if (!Number.isFinite(lineStepPx) || lineStepPx <= 0) return 1
  if (!Number.isFinite(contentHeightPx) || contentHeightPx <= 0) return 1
  return Math.max(1, Math.ceil((contentHeightPx - 1) / lineStepPx))
}

/**
 * Applies text `align` (`start | center | end | justify | null`) to all selected text blocks
 * (including table cells when inside a table).
 */
export function setActiveTextAlign(editor: Editor, align: TextAlignValue | null): boolean {
  const { state } = editor
  const { from, to } = state.selection
  const targetTypes = new Set<string>([...TEXT_ALIGN_NODE_TYPES, 'tableCell', 'tableHeader'])
  const tr = state.tr
  let changed = false

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!targetTypes.has(node.type.name)) return true
    const current = (node.attrs.align as TextAlignValue | null | undefined) ?? null
    if (current !== align) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, align })
      changed = true
    }
    // Descend into listItem/taskItem/callout/blockquote so nested blocks update consistently
    return true
  })

  if (!changed) {
    // Fallback to parent block around caret (empty selection on paragraph/heading/etc.)
    const { $from } = state.selection
    for (let d = $from.depth; d >= 1; d -= 1) {
      const n = $from.node(d)
      if (targetTypes.has(n.type.name)) {
        const pos = $from.before(d)
        const current = (n.attrs.align as TextAlignValue | null | undefined) ?? null
        if (current !== align) {
          tr.setNodeMarkup(pos, undefined, { ...n.attrs, align })
          changed = true
        }
        break
      }
    }
  }

  if (changed) editor.view.dispatch(tr)
  return changed
}

/** Reads current text `align` at selection (`null` = page default start). */
export function getActiveTextAlign(editor: Editor): TextAlignValue | null {
  const targetTypes = new Set<string>([...TEXT_ALIGN_NODE_TYPES, 'tableCell', 'tableHeader'])
  const { $from } = editor.state.selection
  for (let d = $from.depth; d >= 1; d -= 1) {
    const n = $from.node(d)
    if (targetTypes.has(n.type.name)) {
      const a = n.attrs.align as TextAlignValue | null | undefined
      return a === 'start' || a === 'center' || a === 'end' || a === 'justify' ? a : null
    }
  }
  return null
}

/** Sets `blockAlign` on the enclosing non-text block (or selected node). */
export function setActiveBlockAlign(editor: Editor, blockAlign: BlockAlignValue | null): boolean {
  const targetTypes = new Set<string>(BLOCK_ALIGN_NODE_TYPES)
  const { state } = editor
  const { selection } = state
  const nodeAtFrom = state.doc.nodeAt(selection.from)
  if (nodeAtFrom && targetTypes.has(nodeAtFrom.type.name)) {
    const tr = state.tr.setNodeMarkup(selection.from, undefined, {
      ...nodeAtFrom.attrs,
      blockAlign,
    })
    editor.view.dispatch(tr)
    return true
  }
  const { $from } = selection
  for (let d = $from.depth; d >= 1; d -= 1) {
    const n = $from.node(d)
    if (targetTypes.has(n.type.name)) {
      const tr = state.tr.setNodeMarkup($from.before(d), undefined, {
        ...n.attrs,
        blockAlign,
      })
      editor.view.dispatch(tr)
      return true
    }
  }
  return false
}

export function getActiveBlockAlign(editor: Editor): BlockAlignValue | null {
  const targetTypes = new Set<string>(BLOCK_ALIGN_NODE_TYPES)
  const nodeAtFrom = editor.state.doc.nodeAt(editor.state.selection.from)
  if (nodeAtFrom && targetTypes.has(nodeAtFrom.type.name)) {
    const a = nodeAtFrom.attrs.blockAlign as BlockAlignValue | null | undefined
    return a ?? null
  }
  const { $from } = editor.state.selection
  for (let d = $from.depth; d >= 1; d -= 1) {
    const n = $from.node(d)
    if (targetTypes.has(n.type.name)) {
      const a = n.attrs.blockAlign as BlockAlignValue | null | undefined
      return a ?? null
    }
  }
  return null
}

/** Checks whether the current selection is inside or selecting a non-text alignable block. */
export function getActiveBlockAlignNodeType(editor: Editor): string | null {
  const targetTypes = new Set<string>(BLOCK_ALIGN_NODE_TYPES)
  const nodeAtFrom = editor.state.doc.nodeAt(editor.state.selection.from)
  if (nodeAtFrom && targetTypes.has(nodeAtFrom.type.name)) return nodeAtFrom.type.name
  const { $from } = editor.state.selection
  for (let d = $from.depth; d >= 1; d -= 1) {
    const n = $from.node(d)
    if (targetTypes.has(n.type.name)) return n.type.name
  }
  return null
}

/**
 * Global block attributes:
 * - `align`: logical text alignment (`start | center | end | justify`)
 * - `blockAlign`: non-text block box alignment (`start | center | end | full`)
 */
export const AlignExtension = Extension.create({
  name: 'mynotaAlign',

  addGlobalAttributes() {
    return [
      {
        types: [...TEXT_ALIGN_NODE_TYPES],
        attributes: {
          align: {
            default: null,
            parseHTML: (el) => {
              const raw = el.getAttribute('data-align')
              if (raw === 'start' || raw === 'center' || raw === 'end' || raw === 'justify') {
                return raw
              }
              return null
            },
            renderHTML: (attrs) => {
              const a = attrs.align as TextAlignValue | null | undefined
              if (!a) return {}
              return { 'data-align': a }
            },
          },
        },
      },
      {
        types: [...BLOCK_ALIGN_NODE_TYPES],
        attributes: {
          blockAlign: {
            default: null,
            parseHTML: (el) => {
              const raw = el.getAttribute('data-block-align')
              if (raw === 'start' || raw === 'center' || raw === 'end' || raw === 'full') {
                return raw
              }
              return null
            },
            renderHTML: (attrs) => {
              const a = attrs.blockAlign as BlockAlignValue | null | undefined
              if (!a) return {}
              return { 'data-block-align': a }
            },
          },
        },
      },
    ]
  },
})

/**
 * Inline `fontSize` mark storing step token (`xs | s | l | xl | xxl`; `m` removes the mark).
 * Line height snaps to whole ruled-line steps (`1 × --ln` up to `l`, `2 × --ln` for `xl`/`xxl`).
 */
export const FontSizeMark = Mark.create({
  name: 'fontSize',
  inclusive: true,

  addAttributes() {
    return {
      size: {
        default: 'm',
        parseHTML: (el) => {
          const raw = el.getAttribute('data-font-size')
          if (raw && FONT_SIZE_STEPS.includes(raw as FontSizeStep)) return raw
          return 'm'
        },
        renderHTML: (attrs) => {
          const s = attrs.size as FontSizeStep | undefined
          if (!s || s === 'm') return {}
          return {
            'data-font-size': s,
            class: `mynota-fs-${s}`,
          }
        },
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-font-size]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0]
  },
})

/**
 * Inline `fontFamily` mark storing font-pair token (`marker | pencil | script | clean | serif | mono`).
 * `page` (default) removes the mark. Arabic text uses the Arabic column of the chosen pair.
 */
export const FontFamilyMark = Mark.create({
  name: 'fontFamily',
  inclusive: true,

  addAttributes() {
    return {
      family: {
        default: 'page',
        parseHTML: (el) => {
          const raw = el.getAttribute('data-font-family')
          if (raw && FONT_FAMILY_TOKENS.includes(raw as FontFamilyToken)) return raw
          return 'page'
        },
        renderHTML: (attrs) => {
          const f = attrs.family as FontFamilyToken | undefined
          if (!f || f === 'page') return {}
          return {
            'data-font-family': f,
            class: `mynota-ff-${f}`,
          }
        },
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-font-family]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0]
  },
})

export function setActiveFontSize(editor: Editor, size: FontSizeStep): boolean {
  if (size === 'm') return editor.chain().focus().unsetMark('fontSize').run()
  return editor.chain().focus().setMark('fontSize', { size }).run()
}

export function getActiveFontSize(editor: Editor): FontSizeStep {
  const raw = editor.getAttributes('fontSize').size as string | undefined
  return raw && FONT_SIZE_STEPS.includes(raw as FontSizeStep) ? (raw as FontSizeStep) : 'm'
}

export function setActiveFontFamily(editor: Editor, family: FontFamilyToken): boolean {
  if (family === 'page') return editor.chain().focus().unsetMark('fontFamily').run()
  return editor.chain().focus().setMark('fontFamily', { family }).run()
}

export function getActiveFontFamily(editor: Editor): FontFamilyToken {
  const raw = editor.getAttributes('fontFamily').family as string | undefined
  return raw && FONT_FAMILY_TOKENS.includes(raw as FontFamilyToken) ? (raw as FontFamilyToken) : 'page'
}
