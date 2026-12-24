import { useState } from 'react'
import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import {
  AlignCenter,
  AlignEndHorizontal,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignVerticalJustifyCenter,
  ArrowDown,
  ArrowDownAZ,
  ArrowDownZA,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ChartColumn,
  Check,
  Columns,
  Copy,
  Download,
  Layers,
  Merge,
  Palette,
  Plus,
  Rows,
  Sparkles,
  SlidersHorizontal,
  Split,
  SquareSplitHorizontal,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from '@/components/ui/toast'
import { cn } from '@/lib/cn'
import type { PageJsonContent } from '@/lib/database.types'
import {
  TABLE_STYLES,
  findEnclosingTable,
  moveActiveTableRow,
  tableToCsv,
  tableToMarkdown,
  tableToTsv,
  updateEnclosingTableAttrs,
  type TableCellAlign,
  type TableCellValign,
} from './TableNodes'
import { requestAskAi } from '../ai/askAiBridge'
import { chartFromTable } from '../chart/ChartNode'
import type { TableStyleVariant } from './TablePresets'
import { runTableAction, type TableAction } from './tableTools'
import { HIGHLIGHT_COLORS } from './tokens'

type TableMenu = null | 'style' | 'bg' | 'export' | 'arrange'

const ARRANGE = [
  { action: 'sortAsc', Icon: ArrowDownAZ, flip: false },
  { action: 'sortDesc', Icon: ArrowDownZA, flip: false },
  { action: 'moveColBack', Icon: ArrowLeft, flip: true },
  { action: 'moveColOn', Icon: ArrowRight, flip: true },
  { action: 'swap', Icon: ArrowLeftRight, flip: false },
  { action: 'splitColumn', Icon: SquareSplitHorizontal, flip: false },
  { action: 'deleteRow', Icon: Trash2, flip: false },
  { action: 'deleteCol', Icon: Trash2, flip: false },
] as const

/** Calm floating toolbar shown only while the caret is inside a table. */
export function TableToolbar({ editor }: { editor: Editor }) {
  const { t } = useTranslation()
  const [menu, setMenu] = useState<TableMenu>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const tableState = useEditorState({
    editor,
    selector: (ctx) => {
      const ed = ctx.editor
      if (!ed || !ed.isEditable) return null
      const found = findEnclosingTable(ed)
      if (!found) return null
      const attrs = found.node.attrs
      const cardsOn = attrs.cards === 'rowKey'
      let cardCount = 0
      if (cardsOn && found.node.childCount >= 2) {
        for (let r = 1; r < found.node.childCount; r += 1) {
          const row = found.node.child(r)
          if (!row || row.childCount < 2) continue
          if (!row.child(0).textContent.trim()) continue
          for (let c = 1; c < row.childCount; c += 1) {
            if (row.child(c).textContent.trim()) cardCount += 1
          }
        }
      }
      return {
        pos: found.pos,
        style: String(attrs.style ?? 'grid') as TableStyleVariant,
        zebra: Boolean(attrs.zebra),
        stickyHeader: Boolean(attrs.stickyHeader),
        stickyFirstCol: Boolean(attrs.stickyFirstCol),
        caption: String(attrs.caption ?? ''),
        cards: cardsOn ? ('rowKey' as const) : ('off' as const),
        cardCount,
      }
    },
  })

  if (!tableState || !editor.isEditable) return null

  const getCurrentTableJson = (): PageJsonContent | null => {
    const found = findEnclosingTable(editor)
    return found ? (found.node.toJSON() as PageJsonContent) : null
  }

  const copyText = (kind: string, text: string) => {
    void navigator.clipboard?.writeText(text)
    setCopied(kind)
    window.setTimeout(() => setCopied(null), 1500)
  }

  const downloadCsv = () => {
    const tbl = getCurrentTableJson()
    if (!tbl) return
    const csv = tableToCsv(tbl)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'table.csv'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    setMenu(null)
  }

  const arrange = (action: TableAction | 'deleteRow' | 'deleteCol') => {
    setMenu(null)
    if (action === 'deleteRow') editor.chain().focus().deleteRow().run()
    else if (action === 'deleteCol') editor.chain().focus().deleteColumn().run()
    else if (!runTableAction(editor, action)) toast(t(action === 'splitColumn' ? 'pages.table.noSeparator' : 'pages.table.cannot'), 'info')
  }

  const btn = (active = false) =>
    cn(
      'inline-flex h-8 min-w-8 shrink-0 cursor-pointer items-center justify-center rounded-md px-1.5 text-xs font-bold transition-colors',
      active ? 'bg-selected text-selected-ink' : 'text-ink hover:bg-paper-sunken',
    )

  return (
    <div
      role="toolbar"
      aria-label={t('pages.table.toolbarLabel')}
      className="mynota-print-hide sticky top-2 z-[var(--z-toolbar,30)] mb-2 flex max-w-full flex-wrap items-center gap-1 rounded-neo border-2 border-line bg-surface-overlay p-1.5 text-ink neo-shadow"
    >
      {/* Style picker */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setMenu((m) => (m === 'style' ? null : 'style'))}
          className={cn(btn(menu === 'style'), 'gap-1 px-2')}
        >
          <span>{t(`pages.table.styles.${tableState.style}`)}</span>
        </button>
        {menu === 'style' && (
          <div className="absolute start-0 top-9 z-[var(--z-popover,40)] w-48 space-y-1 rounded-neo border-2 border-line bg-surface-overlay p-1.5 neo-shadow">
            {TABLE_STYLES.map((st) => (
              <button
                key={st}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  updateEnclosingTableAttrs(editor, { style: st })
                  setMenu(null)
                }}
                className={cn(
                  'flex min-h-8 w-full cursor-pointer items-center justify-between rounded px-2 text-start text-xs font-bold',
                  tableState.style === st ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
                )}
              >
                <span>{t(`pages.table.styles.${st}`)}</span>
                {tableState.style === st && <Check size={12} aria-hidden />}
              </button>
            ))}
            <div className="mt-1 space-y-1 border-t border-line-subtle pt-1">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => updateEnclosingTableAttrs(editor, { zebra: !tableState.zebra })}
                className="flex min-h-7 w-full cursor-pointer items-center justify-between rounded px-2 text-xs font-semibold hover:bg-paper-sunken"
              >
                <span>{t('pages.table.zebra')}</span>
                {tableState.zebra && <Check size={12} aria-hidden />}
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  updateEnclosingTableAttrs(editor, { stickyHeader: !tableState.stickyHeader })
                }
                className="flex min-h-7 w-full cursor-pointer items-center justify-between rounded px-2 text-xs font-semibold hover:bg-paper-sunken"
              >
                <span>{t('pages.table.stickyHeader')}</span>
                {tableState.stickyHeader && <Check size={12} aria-hidden />}
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  updateEnclosingTableAttrs(editor, { stickyFirstCol: !tableState.stickyFirstCol })
                }
                className="flex min-h-7 w-full cursor-pointer items-center justify-between rounded px-2 text-xs font-semibold hover:bg-paper-sunken"
              >
                <span>{t('pages.table.stickyCol')}</span>
                {tableState.stickyFirstCol && <Check size={12} aria-hidden />}
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  updateEnclosingTableAttrs(editor, {
                    cards: tableState.cards === 'rowKey' ? 'off' : 'rowKey',
                  })
                }
                className="flex min-h-7 w-full cursor-pointer items-center justify-between rounded px-2 text-xs font-semibold hover:bg-paper-sunken"
              >
                <span>{t('pages.table.cardsMode')}</span>
                {tableState.cards === 'rowKey' && <Check size={12} aria-hidden />}
              </button>
            </div>
          </div>
        )}
      </div>

      <span aria-hidden className="mx-0.5 h-4 w-px bg-line-subtle" />

      {/* Header row/col */}
      <button
        type="button"
        className={btn(false)}
        title={t('pages.table.toggleHeaderRow')}
        aria-label={t('pages.table.toggleHeaderRow')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleHeaderRow().run()}
      >
        <Rows size={14} aria-hidden />
      </button>
      <button
        type="button"
        className={btn(false)}
        title={t('pages.table.toggleHeaderCol')}
        aria-label={t('pages.table.toggleHeaderCol')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleHeaderColumn().run()}
      >
        <Columns size={14} aria-hidden />
      </button>

      {/* Row/col insert & move */}
      <button
        type="button"
        className={btn(false)}
        title={t('pages.table.addRow')}
        aria-label={t('pages.table.addRow')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().addRowAfter().run()}
      >
        <Plus size={12} aria-hidden />
        <span className="ms-0.5 text-[10px]">R</span>
      </button>
      <button
        type="button"
        className={btn(false)}
        title={t('pages.table.addCol')}
        aria-label={t('pages.table.addCol')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().addColumnAfter().run()}
      >
        <Plus size={12} aria-hidden />
        <span className="ms-0.5 text-[10px]">C</span>
      </button>
      <button
        type="button"
        className={btn(false)}
        title={t('pages.table.moveRowUp')}
        aria-label={t('pages.table.moveRowUp')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => moveActiveTableRow(editor, -1)}
      >
        <ArrowUp size={13} aria-hidden />
      </button>
      <button
        type="button"
        className={btn(false)}
        title={t('pages.table.moveRowDown')}
        aria-label={t('pages.table.moveRowDown')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => moveActiveTableRow(editor, 1)}
      >
        <ArrowDown size={13} aria-hidden />
      </button>

      {/* Merge / Split */}
      <button
        type="button"
        className={btn(false)}
        title={t('pages.table.merge')}
        aria-label={t('pages.table.merge')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().mergeCells().run()}
      >
        <Merge size={14} aria-hidden />
      </button>
      <button
        type="button"
        className={btn(false)}
        title={t('pages.table.split')}
        aria-label={t('pages.table.split')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().splitCell().run()}
      >
        <Split size={14} aria-hidden />
      </button>

      {/* Rows and columns as a whole */}
      <div className="relative">
        <button
          type="button"
          className={btn(menu === 'arrange')}
          title={t('pages.table.arrange')}
          aria-label={t('pages.table.arrange')}
          aria-haspopup="menu"
          aria-expanded={menu === 'arrange'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setMenu((m) => (m === 'arrange' ? null : 'arrange'))}
        >
          <SlidersHorizontal size={14} aria-hidden />
        </button>
        {menu === 'arrange' && (
          <div role="menu" className="absolute end-0 top-9 z-[var(--z-popover,40)] w-56 rounded-neo border-2 border-line bg-surface-overlay p-1 neo-shadow">
            {ARRANGE.map(({ action, Icon, flip }) => (
              <button
                key={action}
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => arrange(action)}
                className={cn(
                  'flex min-h-8 w-full cursor-pointer items-center gap-2 rounded px-2 text-start text-xs font-semibold hover:bg-paper-sunken pointer-coarse:min-h-11',
                  action.startsWith('delete') && 'text-danger',
                )}
              >
                <Icon size={13} aria-hidden className={flip ? 'rtl:-scale-x-100' : undefined} />
                <span>{t(`pages.table.${action}`)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <span aria-hidden className="mx-0.5 h-4 w-px bg-line-subtle" />

      {/* Align & valign */}
      {(['start', 'center', 'end', 'justify'] as TableCellAlign[]).map((align) => (
        <button
          key={align}
          type="button"
          className={btn(false)}
          title={t(`pages.table.align.${align}`)}
          aria-label={t(`pages.table.align.${align}`)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().setCellAttribute('align', align).run()}
        >
          {align === 'start' ? (
            <AlignLeft size={13} className="rtl:-scale-x-100" aria-hidden />
          ) : align === 'center' ? (
            <AlignCenter size={13} aria-hidden />
          ) : align === 'justify' ? (
            <AlignJustify size={13} aria-hidden />
          ) : (
            <AlignRight size={13} className="rtl:-scale-x-100" aria-hidden />
          )}
        </button>
      ))}
      {(['top', 'middle', 'bottom'] as TableCellValign[]).map((valign) => (
        <button
          key={valign}
          type="button"
          className={btn(false)}
          title={t(`pages.table.valign.${valign}`)}
          aria-label={t(`pages.table.valign.${valign}`)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().setCellAttribute('valign', valign).run()}
        >
          {valign === 'top' ? (
            <AlignStartHorizontal size={13} aria-hidden />
          ) : valign === 'middle' ? (
            <AlignVerticalJustifyCenter size={13} aria-hidden />
          ) : (
            <AlignEndHorizontal size={13} aria-hidden />
          )}
        </button>
      ))}

      {/* Cell background */}
      <div className="relative">
        <button
          type="button"
          className={btn(menu === 'bg')}
          title={t('pages.table.cellColor')}
          aria-label={t('pages.table.cellColor')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setMenu((m) => (m === 'bg' ? null : 'bg'))}
        >
          <Palette size={14} aria-hidden />
        </button>
        {menu === 'bg' && (
          <div className="absolute end-0 top-9 z-[var(--z-popover,40)] flex items-center gap-1 rounded-neo border-2 border-line bg-surface-overlay p-1.5 neo-shadow">
            <button
              type="button"
              aria-label="none"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().setCellAttribute('bg', 'none').run()
                setMenu(null)
              }}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full border border-line-soft bg-paper text-xs font-bold"
            >
              ×
            </button>
            <button
              type="button"
              aria-label="palette"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().setCellAttribute('bg', 'palette').run()
                setMenu(null)
              }}
              style={{ backgroundColor: 'var(--nb-b, #d8f3eb)' }}
              className="size-6 cursor-pointer rounded-full border border-line-soft"
            />
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.token}
                type="button"
                aria-label={c.token}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editor.chain().focus().setCellAttribute('bg', c.token).run()
                  setMenu(null)
                }}
                style={{ backgroundColor: c.cssVar }}
                className="size-6 cursor-pointer rounded-full border border-line-soft"
              />
            ))}
          </div>
        )}
      </div>

      {/* Caption input */}
      <input
        type="text"
        dir="auto"
        value={tableState.caption}
        placeholder={t('pages.table.captionPlaceholder')}
        aria-label={t('pages.table.captionPlaceholder')}
        onChange={(e) => updateEnclosingTableAttrs(editor, { caption: e.target.value.slice(0, 120) })}
        className="h-7 w-28 rounded border border-line-soft bg-input-bg px-2 text-xs text-ink focus:border-line focus:outline-none sm:w-36"
      />

      {/* Export dropdown */}
      <div className="relative">
        <button
          type="button"
          className={cn(btn(menu === 'export'), 'gap-1 px-2')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setMenu((m) => (m === 'export' ? null : 'export'))}
        >
          {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
          <span className="hidden sm:inline">{t('pages.table.export')}</span>
        </button>
        {menu === 'export' && (
          <div className="absolute end-0 top-9 z-[var(--z-popover,40)] w-44 rounded-neo border-2 border-line bg-surface-overlay p-1 neo-shadow">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const tbl = getCurrentTableJson()
                if (tbl) copyText('md', tableToMarkdown(tbl))
                setMenu(null)
              }}
              className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <Copy size={12} aria-hidden />
              <span>{t('pages.table.copyMarkdown')}</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const tbl = getCurrentTableJson()
                if (tbl) copyText('tsv', tableToTsv(tbl))
                setMenu(null)
              }}
              className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <Copy size={12} aria-hidden />
              <span>{t('pages.table.copyTsv')}</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={downloadCsv}
              className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <Download size={12} aria-hidden />
              <span>{t('pages.table.downloadCsv')}</span>
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        className={cn(btn(tableState.cards === 'rowKey'), 'gap-1 px-2')}
        title={t('pages.cards.tableCards')}
        aria-pressed={tableState.cards === 'rowKey'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() =>
          updateEnclosingTableAttrs(editor, {
            cards: tableState.cards === 'rowKey' ? 'off' : 'rowKey',
          })
        }
      >
        <Layers size={13} aria-hidden />
        <span className="hidden sm:inline">
          {tableState.cards === 'rowKey'
            ? t('pages.cards.tableCardsCount', { count: tableState.cardCount })
            : t('pages.cards.tableCards')}
        </span>
      </button>

      {/* Delete row/col/table */}
      <button
        type="button"
        title={t('pages.chart.fromTable')}
        aria-label={t('pages.chart.fromTable')}
        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md hover:bg-paper-sunken pointer-coarse:size-10"
        onClick={() => {
          const table = findEnclosingTable(editor)
          if (table && !chartFromTable(editor, table)) toast(t('pages.chart.noNumbers'), 'info')
        }}
      >
        <ChartColumn size={16} />
      </button>
      <button
        type="button"
        title={t('pages.askAi.title')}
        aria-label={t('pages.askAi.title')}
        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md hover:bg-paper-sunken pointer-coarse:size-10"
        onClick={() => {
          const uid = findEnclosingTable(editor)?.node.attrs.uid as unknown
          if (typeof uid === 'string') requestAskAi({ kind: 'table', uid })
        }}
      >
        <Sparkles size={16} />
      </button>

      <button
        type="button"
        className={cn(btn(false), 'text-danger hover:bg-danger-soft')}
        title={t('pages.table.deleteTable')}
        aria-label={t('pages.table.deleteTable')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().deleteTable().run()}
      >
        <Trash2 size={14} aria-hidden />
      </button>
    </div>
  )
}
