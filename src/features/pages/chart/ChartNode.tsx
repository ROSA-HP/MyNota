import { useEffect, useMemo, useRef, useState } from 'react'
import { mergeAttributes, Node, type Editor } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type NodeViewProps } from '@tiptap/react'
import { Check, Copy, CopyPlus, Download, Pencil, Sparkles, Trash2, Unlink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from '@/components/ui/toast'
import type { PageJsonContent } from '@/lib/database.types'
import { extractTableMatrix } from '../editor/TableNodes'
import { requestAskAi } from '../ai/askAiBridge'
import { PictureBar, PictureButton } from '../media/PictureToolbar'
import { clamp } from '../media/pictureDrag'
import { chartFromMatrix, chartRows, readChart, CHART_TYPES, EMPTY_CHART, type ChartData, type ChartType } from './chartData'
import { ChartDialog } from './ChartDialog'
import { ChartSvg } from './ChartSvg'

const readWidth = (raw: unknown) => (typeof raw === 'number' && Number.isFinite(raw) ? clamp(raw, 30, 100) : 80)

/** The cells of the table a chart follows, or null when it is not on the page (any more). */
function tableMatrix(editor: Editor, uid: string | null): string[][] | null {
  if (!uid) return null
  let found: string[][] | null = null
  editor.state.doc.descendants((n) => {
    if (found) return false
    if (n.type.name === 'table' && n.attrs.uid === uid) found = extractTableMatrix(n.toJSON() as PageJsonContent)
    return !n.isTextblock && !found
  })
  return found
}

/** The chart with the table's present numbers; titles, type and colours are the chart's own. */
export function followTable(data: ChartData, matrix: readonly (readonly string[])[] | null): ChartData {
  const fresh = matrix ? chartFromMatrix(matrix, data.type) : null
  if (!fresh) return data
  return {
    ...data,
    categories: fresh.categories,
    series: fresh.series.map((s, i) => ({ ...s, ...(data.series[i]?.color ? { color: data.series[i].color } : {}) })),
    origin: 'table',
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The numbers follow the table by themselves, so this is no step of its own for Undo. */
export function storeFollowed(editor: Editor, pos: number | undefined, data: ChartData): void {
  if (editor.isDestroyed || pos === undefined || editor.state.doc.nodeAt(pos)?.type.name !== 'chart') return
  editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'data', data).setMeta('addToHistory', false))
}

function ChartNodeView({ node, editor, selected, updateAttributes, deleteNode, getPos }: NodeViewProps) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const attrs = node.attrs as Record<string, unknown>
  const stored = useMemo(() => readChart(attrs.data), [attrs.data])
  const w = readWidth(attrs.w)
  const canEdit = editor.isEditable

  const matrix = useEditorState({
    editor,
    selector: ({ editor: ed }) => tableMatrix(ed, stored.table),
    equalityFn: same,
  })
  const data = useMemo(() => followTable(stored, matrix), [stored, matrix])

  // Readers without the live page (print, links, Markdown) see the saved numbers.
  useEffect(() => {
    if (!canEdit || same(data, stored)) return
    const timer = setTimeout(() => storeFollowed(editor, getPos(), data), 600)
    return () => clearTimeout(timer)
  }, [canEdit, data, stored, editor, getPos])

  const save = (next: ChartData) => updateAttributes({ data: next })

  const download = async () => {
    const el = box.current?.querySelector<HTMLElement>('.mynota-chart')
    if (!el) return
    try {
      const { toPng } = await import('html-to-image')
      const url = await toPng(el, { pixelRatio: 2, backgroundColor: getComputedStyle(el).getPropertyValue('--chart-surface') || '#fff' })
      const a = document.createElement('a')
      a.href = url
      a.download = `${(data.title || t('pages.chart.chart')).replace(/[\\/:*?"<>|]+/g, ' ').trim()}.png`
      a.click()
    } catch {
      toast(t('pages.chart.downloadFailed'), 'danger')
    }
  }
  const copy = () =>
    navigator.clipboard
      .writeText(chartRows(data).map((r) => r.join('\t')).join('\n'))
      .then(() => toast(t('pages.chart.copied'), 'success'))
      .catch(() => undefined)

  return (
    <NodeViewWrapper className="mynota-chart-block" contentEditable={false} data-selected={selected || undefined} data-block-align={attrs.blockAlign ?? 'center'} style={{ width: `${w}%` }}>
      <div ref={box} onDoubleClick={() => canEdit && setEditing(true)}>
        <ChartSvg data={data} />
      </div>
      {canEdit && selected ? (
        <div className="mynota-chart-tools">
          <PictureBar label={t('pages.chart.tools')}>
            <label className="sr-only" htmlFor={`chart-type-${String(attrs.uid)}`}>
              {t('pages.chart.typeLabel')}
            </label>
            <select
              id={`chart-type-${String(attrs.uid)}`}
              value={data.type}
              onChange={(e) => save({ ...data, type: e.target.value as ChartType })}
              className="h-8 cursor-pointer rounded-md border border-line-soft bg-paper px-1 text-xs font-bold pointer-coarse:h-10"
            >
              {CHART_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`pages.chart.type.${type}`)}
                </option>
              ))}
            </select>
            <PictureButton icon={Pencil} text label={t('pages.chart.edit')} onClick={() => setEditing(true)} />
            {data.origin === 'estimated' && !data.confirmed ? (
              <PictureButton icon={Check} text label={t('pages.chart.confirm')} onClick={() => save({ ...data, confirmed: true })} />
            ) : null}
            {data.table && matrix ? <PictureButton icon={Unlink} label={t('pages.chart.unlink')} onClick={() => save({ ...data, table: null })} /> : null}
            <PictureButton icon={Sparkles} label={t('pages.askAi.title')} onClick={() => requestAskAi({ kind: 'chart', uid: String(attrs.uid ?? '') })} />
            <label className="flex items-center gap-1 text-xs font-bold">
              <span className="sr-only">{t('pages.chart.width')}</span>
              <input
                type="number"
                min={30}
                max={100}
                step={5}
                value={w}
                onChange={(e) => updateAttributes({ w: clamp(Number(e.target.value) || 80, 30, 100) })}
                className="h-8 w-14 rounded-md border border-line-soft bg-paper px-1 text-xs pointer-coarse:h-10"
              />
              %
            </label>
            <PictureButton icon={Copy} label={t('pages.chart.copy')} onClick={() => void copy()} />
            <PictureButton icon={Download} label={t('pages.chart.download')} onClick={() => void download()} />
            <PictureButton
              icon={CopyPlus}
              label={t('pages.img.duplicate')}
              onClick={() => {
                const pos = getPos()
                if (typeof pos === 'number') editor.commands.insertContentAt(pos + node.nodeSize, { type: 'chart', attrs: { ...attrs, uid: crypto.randomUUID() } })
              }}
            />
            <PictureButton icon={Trash2} danger label={t('common.delete')} onClick={deleteNode} />
          </PictureBar>
        </div>
      ) : null}
      {editing ? (
        <ChartDialog
          data={data}
          onClose={() => setEditing(false)}
          onSave={(next) => {
            save(next)
            setEditing(false)
          }}
        />
      ) : null}
    </NodeViewWrapper>
  )
}

/** A chart: only its data is saved, and it is drawn from that everywhere. */
export const ChartNode = Node.create({
  name: 'chart',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      data: {
        default: null,
        rendered: false,
        parseHTML: (el: HTMLElement): ChartData => {
          try {
            return readChart(JSON.parse(el.getAttribute('data-chart') ?? 'null'))
          } catch {
            return EMPTY_CHART
          }
        },
      },
      w: { default: 80, rendered: false, parseHTML: (el: HTMLElement) => readWidth(Number(el.getAttribute('data-w')) || 80) },
    }
  },

  parseHTML() {
    return [{ tag: 'figure[data-chart]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes, { 'data-chart': JSON.stringify(readChart(node.attrs.data)), 'data-w': String(readWidth(node.attrs.w)) })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ChartNodeView, {
      stopEvent: ({ event }) => event.target instanceof Element && Boolean(event.target.closest('input,select,button,textarea,dialog')),
    })
  },
})

/** Puts a chart below the table the cursor is in; it follows the table's numbers. */
export function chartFromTable(editor: Editor, table: { node: { attrs: Record<string, unknown>; nodeSize: number; toJSON: () => unknown }; pos: number }): boolean {
  const uid = typeof table.node.attrs.uid === 'string' ? table.node.attrs.uid : null
  const data = chartFromMatrix(extractTableMatrix(table.node.toJSON() as PageJsonContent))
  if (!data) return false
  const caption = typeof table.node.attrs.caption === 'string' ? table.node.attrs.caption : ''
  return editor.commands.insertContentAt(table.pos + table.node.nodeSize, {
    type: 'chart',
    attrs: { uid: crypto.randomUUID(), data: { ...data, title: caption, table: uid } },
  })
}
