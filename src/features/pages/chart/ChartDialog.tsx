import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { IconButton } from '@/components/ui/IconButton'
import { CHART_TYPES, MAX_CHART_ROWS, MAX_CHART_SERIES, parseNumber, readChart, type ChartData, type ChartType } from './chartData'
import { ChartSvg, seriesColor } from './ChartSvg'

/** Cells as they are typed: "3," on the way to "3,5" must not jump. */
interface Grid {
  names: string[]
  rows: Array<{ category: string; cells: string[] }>
}

const toGrid = (d: ChartData): Grid => ({
  names: d.series.map((s) => s.name),
  rows: d.categories.map((category, i) => ({ category, cells: d.series.map((s) => (s.values[i] == null ? '' : String(s.values[i]))) })),
})

const cell = 'h-9 w-full min-w-20 rounded-md border border-line-soft bg-paper px-2 text-sm pointer-coarse:h-11'

/** Title, axes and an editable grid of the numbers, with the chart redrawn beside them. */
export function ChartDialog({ data, onSave, onClose }: { data: ChartData; onSave: (next: ChartData) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const [meta, setMeta] = useState(data)
  const [grid, setGrid] = useState(() => toGrid(data))
  const linked = Boolean(data.table)

  const next = useMemo<ChartData>(() => {
    const chart = readChart({
      ...meta,
      categories: grid.rows.map((r) => r.category),
      series: grid.names.map((name, k) => ({ name, values: grid.rows.map((r) => parseNumber(r.cells[k] ?? '')), color: meta.series[k]?.color })),
    })
    const changed = JSON.stringify([chart.categories, chart.series.map((s) => s.values)]) !== JSON.stringify([data.categories, data.series.map((s) => s.values)])
    return changed ? { ...chart, origin: 'manual' } : chart
  }, [meta, grid, data])

  const setCell = (row: number, col: number, value: string) =>
    setGrid((g) => ({ ...g, rows: g.rows.map((r, i) => (i === row ? { ...r, cells: g.names.map((_, k) => (k === col ? value : (r.cells[k] ?? ''))) } : r)) }))
  const bad = grid.rows.some((r) => r.cells.some((c) => c.trim() && parseNumber(c) === null))
  const field = (key: 'title' | 'xLabel' | 'yLabel') => (
    <label className="flex flex-col gap-1 text-sm font-bold">
      {t(`pages.chart.${key}`)}
      <input dir="auto" value={meta[key]} maxLength={120} onChange={(e) => setMeta({ ...meta, [key]: e.target.value })} className={cell} />
    </label>
  )

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('pages.chart.edit')}
      className="w-[min(96vw,64rem)]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => onSave(next)}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-bold">
            {t('pages.chart.typeLabel')}
            <select value={meta.type} onChange={(e) => setMeta({ ...meta, type: e.target.value as ChartType })} className={cell}>
              {CHART_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`pages.chart.type.${type}`)}
                </option>
              ))}
            </select>
          </label>
          {field('title')}
          <div className="grid grid-cols-2 gap-3">
            {field('xLabel')}
            {field('yLabel')}
          </div>
          {linked ? <p className="text-sm text-ink-muted">{t('pages.chart.linkedHint')}</p> : null}
          <div className="max-h-72 overflow-auto rounded-neo border border-line-soft p-2">
            <table className="w-full border-separate border-spacing-1">
              <thead>
                <tr>
                  <th className="text-start text-xs">{t('pages.chart.category')}</th>
                  {grid.names.map((name, k) => (
                    <th key={k} className="min-w-24">
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={t('pages.chart.color', { n: k + 1 })}
                          title={t('pages.chart.color', { n: k + 1 })}
                          onClick={() =>
                            setMeta((m) => {
                              const now = Number(m.series[k]?.color ?? k + 1)
                              const series = grid.names.map((nm, i) => ({ name: nm, values: [], ...(m.series[i]?.color ? { color: m.series[i].color } : {}) }))
                              series[k] = { name: name, values: [], color: String((now % 8) + 1) }
                              return { ...m, series }
                            })
                          }
                          className="size-6 shrink-0 cursor-pointer rounded-md border-2 border-line"
                          style={{ background: seriesColor(next, k) }}
                        />
                        <input
                          dir="auto"
                          aria-label={t('pages.chart.seriesName', { n: k + 1 })}
                          placeholder={t('pages.chart.seriesName', { n: k + 1 })}
                          value={name}
                          disabled={linked}
                          onChange={(e) => setGrid((g) => ({ ...g, names: g.names.map((x, i) => (i === k ? e.target.value : x)) }))}
                          className={cell}
                        />
                        {grid.names.length > 1 && !linked ? (
                          <IconButton
                            bordered={false}
                            label={t('pages.chart.removeSeries', { n: k + 1 })}
                            onClick={() => {
                              setGrid((g) => ({ names: g.names.filter((_, i) => i !== k), rows: g.rows.map((r) => ({ ...r, cells: r.cells.filter((_, i) => i !== k) })) }))
                              setMeta((m) => ({ ...m, series: m.series.filter((_, i) => i !== k) }))
                            }}
                          >
                            <Trash2 size={15} />
                          </IconButton>
                        ) : null}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((r, i) => (
                  <tr key={i}>
                    <td>
                      <input
                        dir="auto"
                        aria-label={t('pages.chart.categoryOf', { n: i + 1 })}
                        value={r.category}
                        disabled={linked}
                        onChange={(e) => setGrid((g) => ({ ...g, rows: g.rows.map((x, k) => (k === i ? { ...x, category: e.target.value } : x)) }))}
                        className={cell}
                      />
                    </td>
                    {grid.names.map((name, k) => (
                      <td key={k}>
                        <input
                          inputMode="decimal"
                          dir="ltr"
                          aria-label={`${r.category || i + 1}, ${name || k + 1}`}
                          aria-invalid={Boolean(r.cells[k]?.trim()) && parseNumber(r.cells[k] ?? '') === null}
                          value={r.cells[k] ?? ''}
                          disabled={linked}
                          onChange={(e) => setCell(i, k, e.target.value)}
                          className={`${cell} aria-invalid:border-danger`}
                        />
                      </td>
                    ))}
                    <td>
                      {linked ? null : (
                        <IconButton bordered={false} label={t('pages.chart.removeRow', { n: i + 1 })} onClick={() => setGrid((g) => ({ ...g, rows: g.rows.filter((_, k) => k !== i) }))}>
                          <Trash2 size={15} />
                        </IconButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {bad ? <p className="text-sm font-bold text-danger">{t('pages.chart.notNumber')}</p> : null}
          {linked ? null : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={grid.rows.length >= MAX_CHART_ROWS} onClick={() => setGrid((g) => ({ ...g, rows: [...g.rows, { category: '', cells: g.names.map(() => '') }] }))}>
                <Plus size={16} /> {t('pages.chart.addRow')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={grid.names.length >= MAX_CHART_SERIES || meta.type === 'pie'}
                onClick={() => setGrid((g) => ({ names: [...g.names, ''], rows: g.rows.map((r) => ({ ...r, cells: [...r.cells, ''] })) }))}
              >
                <Plus size={16} /> {t('pages.chart.addSeries')}
              </Button>
            </div>
          )}
        </div>
        <ChartSvg data={next} />
      </div>
    </Dialog>
  )
}
