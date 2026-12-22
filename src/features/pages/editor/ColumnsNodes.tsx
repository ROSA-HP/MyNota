import { useRef, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react'
import { Columns2, Columns3, SeparatorVertical, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

/** Validates and normalizes column ratio arrays to always sum to 100 within `[15, 75]` bounds. */
export function normalizeColumnRatios(raw: unknown, count: 2 | 3): number[] {
  const fallback = count === 3 ? [33, 34, 33] : [50, 50]
  if (!Array.isArray(raw) || raw.length !== count) return fallback
  const nums = raw.map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(15, Math.min(75, v)) : 0))
  const sum = nums.reduce((a, b) => a + b, 0)
  if (sum <= 0) return fallback
  const normalized = nums.map((n) => Math.round((n / sum) * 100))
  const diff = 100 - normalized.reduce((a, b) => a + b, 0)
  normalized[normalized.length - 1] = (normalized[normalized.length - 1] ?? 0) + diff
  return normalized
}

export const ColumnNode = Node.create({
  name: 'column',
  content:
    '(paragraph | heading | bulletList | orderedList | taskList | details | blockquote | codeBlock | horizontalRule | callout | mathBlock | table)+',
  isolating: true,
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-nb-column]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-nb-column': '', class: 'mynota-column' }),
      0,
    ]
  },
})

function ColumnsNodeView({ node, editor, getPos, updateAttributes }: NodeViewProps) {
  const { t } = useTranslation()
  const count: 2 | 3 = node.childCount === 3 || node.attrs.count === 3 ? 3 : 2
  const ratios = normalizeColumnRatios(node.attrs.ratio, count)
  const divider = Boolean(node.attrs.divider ?? true)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)

  const template = ratios.map((r) => `minmax(0, ${r}fr)`).join(' ')

  const startResize = (dividerIdx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (!editor.isEditable || !wrapRef.current) return
    e.preventDefault()
    e.stopPropagation()
    const rect = wrapRef.current.getBoundingClientRect()
    const isRtl = getComputedStyle(wrapRef.current).direction === 'rtl'
    const startX = e.clientX
    const startRatios = [...ratios]
    setDragging(true)

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) * (isRtl ? -1 : 1)
      const deltaPct = (dx / Math.max(200, rect.width)) * 100
      const next = [...startRatios]
      const left = (startRatios[dividerIdx] ?? 50) + deltaPct
      const right = (startRatios[dividerIdx + 1] ?? 50) - deltaPct
      if (left < 18 || right < 18) return
      next[dividerIdx] = left
      next[dividerIdx + 1] = right
      updateAttributes({ ratio: normalizeColumnRatios(next, count) })
    }

    const onUp = () => {
      setDragging(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const switchCount = (nextCount: 2 | 3) => {
    if (nextCount === count) return
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    const { state, view } = editor
    const colType = state.schema.nodes.column
    const paraType = state.schema.nodes.paragraph
    if (!colType || !paraType) return

    const children: Array<typeof node> = []
    node.forEach((child) => children.push(child))

    if (nextCount === 3) {
      children.push(colType.create(null, paraType.create()))
    } else if (children.length > 2) {
      const dropped = children.pop()
      const targetCol = children[1]
      if (dropped && targetCol && dropped.textContent.trim().length > 0) {
        children[1] = colType.create(null, targetCol.content.append(dropped.content))
      }
    }

    const nextNode = node.type.create(
      {
        ...node.attrs,
        count: nextCount,
        ratio: normalizeColumnRatios(null, nextCount),
      },
      children,
    )
    view.dispatch(state.tr.replaceWith(pos, pos + node.nodeSize, nextNode))
  }

  const deleteColumns = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize))
  }

  return (
    <NodeViewWrapper
      ref={wrapRef}
      data-nb-columns=""
      data-col-count={count}
      data-col-divider={divider ? 'true' : 'false'}
      style={{ '--col-template': template } as React.CSSProperties}
      className={cn('mynota-columns group/cols relative', dragging && 'select-none')}
    >
      {editor.isEditable && (
        <div
          contentEditable={false}
          className="mynota-columns-bar mynota-print-hide absolute -top-7 end-0 z-[var(--z-panel,20)] flex items-center gap-0.5 rounded-neo border border-line-soft bg-surface-overlay p-0.5 opacity-0 transition-opacity group-hover/cols:opacity-100 group-focus-within/cols:opacity-100 max-sm:opacity-90"
        >
          <button
            type="button"
            onClick={() => switchCount(2)}
            aria-label={t('pages.columns.two')}
            title={t('pages.columns.two')}
            className={cn(
              'inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink',
              count === 2 ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
            )}
          >
            <Columns2 size={13} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => switchCount(3)}
            aria-label={t('pages.columns.three')}
            title={t('pages.columns.three')}
            className={cn(
              'inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink',
              count === 3 ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
            )}
          >
            <Columns3 size={13} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => updateAttributes({ divider: !divider })}
            aria-pressed={divider}
            aria-label={t('pages.columns.toggleDivider')}
            title={t('pages.columns.toggleDivider')}
            className={cn(
              'inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink',
              divider ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
            )}
          >
            <SeparatorVertical size={13} aria-hidden />
          </button>
          <button
            type="button"
            onClick={deleteColumns}
            aria-label={t('common.delete')}
            title={t('common.delete')}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-danger hover:bg-danger-soft"
          >
            <Trash2 size={12} aria-hidden />
          </button>
        </div>
      )}

      <NodeViewContent className="mynota-columns-grid" />

      {editor.isEditable &&
        ratios.slice(0, -1).map((_, idx) => {
          const leftPct = ratios.slice(0, idx + 1).reduce((a, b) => a + b, 0)
          return (
            <button
              key={idx}
              type="button"
              contentEditable={false}
              aria-label={t('pages.columns.resize')}
              onPointerDown={(e) => startResize(idx, e)}
              style={{ insetInlineStart: `${leftPct}%` }}
              className="mynota-column-resizer mynota-print-hide hidden sm:block"
            />
          )
        })}
    </NodeViewWrapper>
  )
}

export const ColumnsNode = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column{2,3}',
  isolating: true,
  defining: true,

  addAttributes() {
    return {
      count: {
        default: 2,
        parseHTML: (el) => (el.getAttribute('data-col-count') === '3' ? 3 : 2),
        renderHTML: (attrs) => ({ 'data-col-count': attrs.count === 3 ? '3' : '2' }),
      },
      ratio: {
        default: [50, 50],
        parseHTML: (el) => {
          const raw = el.getAttribute('data-col-ratio')
          const count = el.getAttribute('data-col-count') === '3' ? 3 : 2
          try {
            return normalizeColumnRatios(raw ? JSON.parse(raw) : null, count)
          } catch {
            return normalizeColumnRatios(null, count)
          }
        },
        renderHTML: (attrs) => ({
          'data-col-ratio': JSON.stringify(
            normalizeColumnRatios(attrs.ratio, attrs.count === 3 ? 3 : 2),
          ),
        }),
      },
      divider: {
        default: true,
        parseHTML: (el) => el.getAttribute('data-col-divider') !== 'false',
        renderHTML: (attrs) => ({ 'data-col-divider': attrs.divider === false ? 'false' : 'true' }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-nb-columns]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-nb-columns': '', class: 'mynota-columns' }),
      0,
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ColumnsNodeView)
  },
})
