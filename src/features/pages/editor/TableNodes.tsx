import { Table, TableCell, TableHeader, TableRow, TableView } from '@tiptap/extension-table'
import { mergeAttributes, type Editor } from '@tiptap/core'
import type { Node as PmNode } from '@tiptap/pm/model'
import { NodeSelection } from '@tiptap/pm/state'
import {
  TableMap,
  addColumnAfter,
  addRowAfter,
  moveTableRow,
  selectedRect,
} from '@tiptap/pm/tables'
import type { ChapterColor, PageJsonContent } from '@/lib/database.types'
import { tableNodeToMarkdown } from '../markdown'
import type { TableCardsMode, TableStyleVariant } from './TablePresets'

export type TableCellBg = 'none' | 'palette' | ChapterColor
export type TableCellAlign = 'start' | 'center' | 'end' | 'justify'
export type TableCellValign = 'top' | 'middle' | 'bottom'

export const TABLE_STYLES: readonly TableStyleVariant[] = ['grid', 'bands', 'sketch', 'minimal']
export const TABLE_CELL_ALIGNS: readonly TableCellAlign[] = ['start', 'center', 'end', 'justify']
export const TABLE_CELL_VALIGNS: readonly TableCellValign[] = ['top', 'middle', 'bottom']

/**
 * Schema content expression for table cells: explicitly forbids nested
 * `table`, `callout`, `columns`, and `cornell` blocks at the ProseMirror/Yjs level.
 */
export const TABLE_CELL_CONTENT =
  '(paragraph | heading | bulletList | orderedList | taskList | details | blockquote | codeBlock | horizontalRule | mathBlock)+'

const NUMERIC_OR_MATH_RE = /^[\s\d.,+\-−×÷*/=()%$€£°:;<>[\]{}]+$/

function escapeCsvCell(value: string): string {
  const needsQuotes = /[",\n\r]/.test(value)
  const escaped = value.replace(/"/g, '""')
  return needsQuotes ? `"${escaped}"` : escaped
}

/** Extracts a 2D plain-text matrix from a table ProseMirror JSON node. */
export function extractTableMatrix(table: PageJsonContent): string[][] {
  const rows = Array.isArray(table.content)
    ? table.content.filter((r) => r.type === 'tableRow')
    : []
  return rows.map((row) =>
    (Array.isArray(row.content) ? row.content : []).map((cell) => {
      const textParts: string[] = []
      const walk = (n: PageJsonContent) => {
        if (n.type === 'mathInline' || n.type === 'mathBlock') {
          textParts.push(String(n.attrs?.latex ?? '').trim())
          return
        }
        if (n.type === 'ref') {
          textParts.push(String(n.attrs?.label ?? ''))
          return
        }
        if (n.type === 'tag') {
          textParts.push(`##${String(n.attrs?.name ?? '')}`)
          return
        }
        if (n.type === 'date') {
          textParts.push(String(n.attrs?.iso ?? ''))
          return
        }
        if (typeof n.text === 'string') textParts.push(n.text)
        if (Array.isArray(n.content)) {
          n.content.forEach((c, idx) => {
            if (idx > 0 && (c.type === 'paragraph' || c.type === 'heading')) textParts.push(' ')
            walk(c)
          })
        }
      }
      walk(cell)
      return textParts.join('').replace(/\s+/g, ' ').trim()
    }),
  )
}

export function tableToCsv(table: PageJsonContent): string {
  return extractTableMatrix(table)
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\n')
}

export function tableToTsv(table: PageJsonContent): string {
  return extractTableMatrix(table)
    .map((row) => row.map((c) => c.replace(/\t/g, ' ').replace(/\n/g, ' ')).join('\t'))
    .join('\n')
}

export function tableToMarkdown(table: PageJsonContent): string {
  return tableNodeToMarkdown(table)
}

/** Finds the enclosing table node and its document position from the current selection. */
export function findEnclosingTable(editor: Editor): { node: PmNode; pos: number } | null {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d > 0; d -= 1) {
    const node = $from.node(d)
    if (node.type.name === 'table') {
      return { node, pos: $from.before(d) }
    }
  }
  return null
}

/** Updates a custom attribute on the enclosing table node. */
export function updateEnclosingTableAttrs(
  editor: Editor,
  patch: Partial<{
    style: TableStyleVariant
    zebra: boolean
    stickyHeader: boolean
    stickyFirstCol: boolean
    caption: string
    cards: TableCardsMode
  }>,
): boolean {
  const found = findEnclosingTable(editor)
  if (!found) return false
  const tr = editor.state.tr.setNodeMarkup(found.pos, undefined, {
    ...found.node.attrs,
    ...patch,
  })
  editor.view.dispatch(tr)
  return true
}

/** Moves the active table row up (`-1`) or down (`+1`) using `prosemirror-tables`. */
export function moveActiveTableRow(editor: Editor, delta: -1 | 1): boolean {
  try {
    const rect = selectedRect(editor.state)
    const from = rect.top
    const to = from + delta
    if (to < 0 || to >= rect.map.height) return false
    return moveTableRow({ from, to, select: true })(editor.state, editor.view.dispatch)
  } catch {
    return false
  }
}

/**
 * Custom TableView wrapping the `<table>` inside `.mynota-table-scroll` for mobile
 * horizontal scrolling with scroll-edge shadows, caption bar, and edge `+` add buttons.
 */
class NotebookTableView extends TableView {
  outer: HTMLDivElement
  scrollWrap: HTMLDivElement
  captionEl: HTMLDivElement
  addRowBtn: HTMLButtonElement
  addColBtn: HTMLButtonElement
  nodePos: number | null = null
  editorRef: unknown

  constructor(node: PmNode, cellMinWidth: number) {
    super(node, cellMinWidth)
    this.outer = document.createElement('div')
    this.outer.className = 'mynota-table-outer'

    const innerRow = document.createElement('div')
    innerRow.className = 'mynota-table-row-wrap'

    this.scrollWrap = document.createElement('div')
    this.scrollWrap.className = 'mynota-table-scroll'

    // Move the base TableView's tableWrapper inside our scrollable container.
    this.scrollWrap.appendChild(this.dom)

    this.addColBtn = document.createElement('button')
    this.addColBtn.type = 'button'
    this.addColBtn.className = 'mynota-table-edge-add mynota-table-edge-col mynota-print-hide'
    this.addColBtn.setAttribute('contenteditable', 'false')
    this.addColBtn.setAttribute('aria-label', 'Add column')
    this.addColBtn.title = 'Add column'
    this.addColBtn.textContent = '+'

    this.addRowBtn = document.createElement('button')
    this.addRowBtn.type = 'button'
    this.addRowBtn.className = 'mynota-table-edge-add mynota-table-edge-row mynota-print-hide'
    this.addRowBtn.setAttribute('contenteditable', 'false')
    this.addRowBtn.setAttribute('aria-label', 'Add row')
    this.addRowBtn.title = 'Add row'
    this.addRowBtn.textContent = '+'

    this.captionEl = document.createElement('div')
    this.captionEl.className = 'mynota-table-caption'
    this.captionEl.setAttribute('contenteditable', 'false')

    innerRow.appendChild(this.scrollWrap)
    innerRow.appendChild(this.addColBtn)
    this.outer.appendChild(innerRow)
    this.outer.appendChild(this.addRowBtn)
    this.outer.appendChild(this.captionEl)

    this.syncScrollShadows = this.syncScrollShadows.bind(this)
    this.scrollWrap.addEventListener('scroll', this.syncScrollShadows, { passive: true })

    this.dom = this.outer
    this.applyTableAttrs(node)
    queueMicrotask(this.syncScrollShadows)
  }

  private syncScrollShadows(): void {
    const el = this.scrollWrap
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
    const sl = Math.abs(el.scrollLeft)
    el.dataset.scrollStart = sl > 4 ? 'true' : 'false'
    el.dataset.scrollEnd = maxScroll - sl > 4 ? 'true' : 'false'
  }

  private applyTableAttrs(node: PmNode): void {
    const style = String(node.attrs.style ?? 'grid')
    const zebra = Boolean(node.attrs.zebra)
    const stickyHeader = Boolean(node.attrs.stickyHeader)
    const stickyFirstCol = Boolean(node.attrs.stickyFirstCol)
    const cards = String(node.attrs.cards ?? 'off')
    const caption = String(node.attrs.caption ?? '').trim()

    this.table.setAttribute('data-tbl-style', style)
    this.table.setAttribute('data-tbl-zebra', zebra ? 'true' : 'false')
    this.table.setAttribute('data-tbl-sticky-header', stickyHeader ? 'true' : 'false')
    this.table.setAttribute('data-tbl-sticky-col', stickyFirstCol ? 'true' : 'false')
    this.table.setAttribute('data-tbl-cards', cards)
    this.table.className = 'mynota-table'

    this.outer.setAttribute('data-tbl-style', style)
    this.outer.setAttribute('data-tbl-cards', cards)
    const uid = typeof node.attrs.uid === 'string' ? node.attrs.uid : ''
    if (uid) {
      this.outer.setAttribute('data-uid', uid)
      this.table.setAttribute('data-uid', uid)
    }

    if (caption) {
      this.captionEl.textContent = caption
      this.captionEl.style.display = ''
    } else {
      this.captionEl.textContent = ''
      this.captionEl.style.display = 'none'
    }

    // Apply LTR direction heuristic to numeric/math-only cells so numbers never reorder in RTL.
    const rows = this.table.querySelectorAll('tr')
    const headerTexts: string[] = []
    rows.forEach((tr, rIdx) => {
      const cells = tr.querySelectorAll('th, td')
      cells.forEach((cell, cIdx) => {
        const el = cell as HTMLElement
        const txt = (el.textContent ?? '').trim()
        if (rIdx === 0) headerTexts[cIdx] = txt
        else if (headerTexts[cIdx]) el.setAttribute('data-col-label', headerTexts[cIdx] ?? '')
        const hasMath = Boolean(el.querySelector('[data-math-inline], [data-math-block]'))
        if (hasMath && txt.length === 0) {
          el.setAttribute('data-numeric', 'true')
        } else if (txt.length > 0 && NUMERIC_OR_MATH_RE.test(txt)) {
          el.setAttribute('data-numeric', 'true')
        } else {
          el.removeAttribute('data-numeric')
        }
      })
    })
  }

  override update(node: PmNode): boolean {
    const ok = super.update(node)
    if (!ok) return false
    this.applyTableAttrs(node)
    this.syncScrollShadows()
    return true
  }

  override ignoreMutation(mutation: Parameters<TableView['ignoreMutation']>[0]): boolean {
    if (
      mutation.target === this.addRowBtn ||
      mutation.target === this.addColBtn ||
      mutation.target === this.captionEl ||
      this.captionEl.contains(mutation.target)
    ) {
      return true
    }
    return super.ignoreMutation(mutation)
  }

  destroy(): void {
    this.scrollWrap.removeEventListener('scroll', this.syncScrollShadows)
  }
}

export const NotebookTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      style: {
        default: 'grid',
        parseHTML: (el) => el.getAttribute('data-tbl-style') ?? 'grid',
        renderHTML: (attrs) => ({ 'data-tbl-style': String(attrs.style ?? 'grid') }),
      },
      zebra: {
        default: true,
        parseHTML: (el) => el.getAttribute('data-tbl-zebra') !== 'false',
        renderHTML: (attrs) => ({ 'data-tbl-zebra': attrs.zebra ? 'true' : 'false' }),
      },
      stickyHeader: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-tbl-sticky-header') === 'true',
        renderHTML: (attrs) =>
          attrs.stickyHeader ? { 'data-tbl-sticky-header': 'true' } : {},
      },
      stickyFirstCol: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-tbl-sticky-col') === 'true',
        renderHTML: (attrs) =>
          attrs.stickyFirstCol ? { 'data-tbl-sticky-col': 'true' } : {},
      },
      caption: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-tbl-caption') ?? '',
        renderHTML: (attrs) =>
          attrs.caption ? { 'data-tbl-caption': String(attrs.caption) } : {},
      },
      cards: {
        default: 'off',
        parseHTML: (el) => (el.getAttribute('data-tbl-cards') === 'rowKey' ? 'rowKey' : 'off'),
        renderHTML: (attrs) =>
          attrs.cards === 'rowKey' ? { 'data-tbl-cards': 'rowKey' } : {},
      },
    }
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (!this.editor.isActive('table')) return false
        if (this.editor.commands.goToNextCell()) return true
        // On last cell, add a new row and move caret into its first cell.
        const added = addRowAfter(this.editor.state, this.editor.view.dispatch)
        if (!added) return false
        return this.editor.commands.goToNextCell()
      },
      'Shift-Tab': () => {
        if (!this.editor.isActive('table')) return false
        return this.editor.commands.goToPreviousCell()
      },
      'Alt-Shift-ArrowUp': () => {
        if (!this.editor.isActive('table')) return false
        return moveActiveTableRow(this.editor, -1)
      },
      'Alt-Shift-ArrowDown': () => {
        if (!this.editor.isActive('table')) return false
        return moveActiveTableRow(this.editor, 1)
      },
      Escape: () => {
        const found = findEnclosingTable(this.editor)
        if (!found) return false
        this.editor.view.dispatch(
          this.editor.state.tr.setSelection(
            NodeSelection.create(this.editor.state.doc, found.pos),
          ),
        )
        return true
      },
    }
  },

  addProseMirrorPlugins() {
    const parentPlugins = this.parent?.() ?? []
    return parentPlugins
  },

  addNodeView() {
    return ({ node, view, getPos }) => {
      const tv = new NotebookTableView(node, 96)
      const bindEdgeButtons = () => {
        tv.addRowBtn.onclick = (e) => {
          e.preventDefault()
          e.stopPropagation()
          const pos = typeof getPos === 'function' ? getPos() : undefined
          if (typeof pos !== 'number') return
          const tableNode = view.state.doc.nodeAt(pos)
          if (!tableNode || tableNode.type.name !== 'table') return
          const map = TableMap.get(tableNode)
          const lastRowPos = pos + 1 + map.positionAt(map.height - 1, 0, tableNode) + 1
          const tr = view.state.tr
          tr.setSelection(NodeSelection.near(tr.doc.resolve(lastRowPos)))
          view.dispatch(tr)
          addRowAfter(view.state, view.dispatch)
        }
        tv.addColBtn.onclick = (e) => {
          e.preventDefault()
          e.stopPropagation()
          const pos = typeof getPos === 'function' ? getPos() : undefined
          if (typeof pos !== 'number') return
          const tableNode = view.state.doc.nodeAt(pos)
          if (!tableNode || tableNode.type.name !== 'table') return
          const map = TableMap.get(tableNode)
          const lastColPos = pos + 1 + map.positionAt(0, map.width - 1, tableNode) + 1
          const tr = view.state.tr
          tr.setSelection(NodeSelection.near(tr.doc.resolve(lastColPos)))
          view.dispatch(tr)
          addColumnAfter(view.state, view.dispatch)
        }
      }
      bindEdgeButtons()
      return tv
    }
  },
}).configure({
  resizable: true,
  allowTableNodeSelection: true,
  cellMinWidth: 96,
  handleWidth: 6,
  HTMLAttributes: { class: 'mynota-table' },
})

export const NotebookTableRow = TableRow.extend({
  allowGapCursor: false,
})

function cellCustomAttributes() {
  return {
    bg: {
      default: 'none',
      parseHTML: (el: HTMLElement) => el.getAttribute('data-cell-bg') ?? 'none',
      renderHTML: (attrs: Record<string, unknown>) =>
        attrs.bg && attrs.bg !== 'none' ? { 'data-cell-bg': String(attrs.bg) } : {},
    },
    align: {
      default: 'start',
      parseHTML: (el: HTMLElement) => {
        const attr = el.getAttribute('data-cell-align') ?? el.style.textAlign
        if (attr === 'center' || attr === 'end' || attr === 'justify') return attr
        if (attr === 'right') return 'end'
        return 'start'
      },
      renderHTML: (attrs: Record<string, unknown>) =>
        attrs.align && attrs.align !== 'start' ? { 'data-cell-align': String(attrs.align) } : {},
    },
    valign: {
      default: 'top',
      parseHTML: (el: HTMLElement) => {
        const attr = el.getAttribute('data-cell-valign') ?? el.style.verticalAlign
        return attr === 'middle' || attr === 'bottom' ? attr : 'top'
      },
      renderHTML: (attrs: Record<string, unknown>) =>
        attrs.valign && attrs.valign !== 'top' ? { 'data-cell-valign': String(attrs.valign) } : {},
    },
  }
}

export const NotebookTableCell = TableCell.extend({
  content: TABLE_CELL_CONTENT,
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellCustomAttributes(),
    }
  },
  renderHTML({ HTMLAttributes }) {
    return ['td', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0]
  },
})

export const NotebookTableHeader = TableHeader.extend({
  content: TABLE_CELL_CONTENT,
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellCustomAttributes(),
    }
  },
  renderHTML({ HTMLAttributes }) {
    return ['th', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0]
  },
})
