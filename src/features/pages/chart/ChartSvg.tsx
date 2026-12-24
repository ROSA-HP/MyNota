import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { chartScale, formatTick, numericCategories } from './chartScale'
import { chartRows, type ChartData } from './chartData'

/** Slots are fixed: a series keeps its colour when others come or go. Checked for colour blindness. */
const slot = (i: number) => `var(--chart-${(i % 8) + 1})`
export const seriesColor = (data: ChartData, i: number): string => {
  const own = data.series[i]?.color
  return own && /^[1-8]$/.test(own) ? slot(Number(own) - 1) : slot(i)
}

const W = 640
const H = 380
const TICKS = 5

interface Tip {
  x: number
  y: number
  title: string
  rows: Array<{ name: string; value: string; color: string }>
}

const fmt = (v: number | null | undefined, lang: string) =>
  v == null ? '–' : new Intl.NumberFormat(lang, { maximumFractionDigits: 6 }).format(v)

/** Marker shapes are a second sign beside the colour. */
function Marker({ i, x, y, color }: { i: number; x: number; y: number; color: string }) {
  const p = { fill: color, stroke: 'var(--chart-surface)', strokeWidth: 2 }
  if (i % 4 === 1) return <rect x={x - 5} y={y - 5} width={10} height={10} {...p} />
  if (i % 4 === 2) return <path d={`M${x} ${y - 7}L${x + 7} ${y + 5}H${x - 7}Z`} {...p} />
  if (i % 4 === 3) return <path d={`M${x} ${y - 7}L${x + 7} ${y}L${x} ${y + 7}L${x - 7} ${y}Z`} {...p} />
  return <circle cx={x} cy={y} r={5.5} {...p} />
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s)

/** A bar with rounded corners at its end and a square base. */
function barPath(x: number, w: number, base: number, end: number): string {
  const r = Math.min(4, w / 2, Math.abs(base - end))
  const d = end <= base ? 1 : -1
  return `M${x} ${base}V${end + d * r}Q${x} ${end} ${x + r} ${end}H${x + w - r}Q${x + w} ${end} ${x + w} ${end + d * r}V${base}Z`
}

function CartesianPlot({ data, rtl, lang, onTip }: { data: ChartData; rtl: boolean; lang: string; onTip: (tip: Tip | null) => void }) {
  const n = data.categories.length
  const bars = data.type === 'bar' || data.type === 'histogram'
  const xs = bars ? null : numericCategories(data.categories)
  // A coordinate system of numbers is read left to right in every language.
  const flip = rtl && !xs
  const values = data.series.flatMap((s) => s.values.filter((v): v is number => v !== null))
  const yScale = chartScale(values, TICKS, bars)
  const xScale = xs ? chartScale(xs, 6, false) : null
  const longest = Math.max(...yScale.ticks.map((v) => formatTick(v, lang).length))
  const left = 20 + longest * 8 + (data.yLabel ? 20 : 0)
  const right = 18
  const top = 16
  const slotW = (W - left - right) / Math.max(1, n)
  const slanted = !xs && Math.max(...data.categories.map((c) => c.length), 0) * 7.2 > slotW
  const bottom = 30 + (slanted ? 44 : 0) + (data.xLabel ? 22 : 0)
  const plotW = W - left - right
  const plotH = H - top - bottom
  const mx = (x: number) => (flip ? W - x : x)
  const y = (v: number) => top + plotH - ((v - yScale.min) / (yScale.max - yScale.min)) * plotH
  const x = (i: number) =>
    mx(xs && xScale ? left + (((xs[i] ?? 0) - xScale.min) / (xScale.max - xScale.min)) * plotW : left + slotW * (i + 0.5))
  const base = y(Math.min(Math.max(0, yScale.min), yScale.max))
  const every = xs ? 1 : Math.ceil(n / 24)
  const barGap = 2
  const group = data.type === 'histogram' ? slotW - barGap : Math.min(slotW * 0.76, data.series.length * 26)
  const barW = Math.max(1.5, Math.min(data.type === 'histogram' ? 1e3 : 24, group / Math.max(1, data.series.length) - (data.series.length > 1 ? barGap : 0)))
  const step = data.series.length > 1 ? barW + barGap : barW
  const showValues = bars && data.series.length === 1 && n <= 12
  const tip = (i: number, at: number) =>
    onTip({
      x: at,
      y: top + 4,
      title: data.categories[i] ?? '',
      rows: data.series.map((s, k) => ({ name: s.name, value: fmt(s.values[i], lang), color: seriesColor(data, k) })),
    })

  const order = xs ? data.categories.map((_, i) => i).sort((a, b) => (xs[a] ?? 0) - (xs[b] ?? 0)) : data.categories.map((_, i) => i)

  return (
    <g>
      {yScale.ticks.map((v) => (
        <g key={v}>
          <line x1={mx(left)} x2={mx(W - right)} y1={y(v)} y2={y(v)} stroke="var(--chart-grid)" strokeWidth={v === 0 ? 1.5 : 1} />
          <text x={mx(left - 8)} y={y(v) + 4} textAnchor={flip ? 'start' : 'end'}>
            {formatTick(v, lang)}
          </text>
        </g>
      ))}
      {xs && xScale
        ? xScale.ticks.map((v) => (
            <text key={v} x={left + ((v - xScale.min) / (xScale.max - xScale.min)) * plotW} y={top + plotH + 20} textAnchor="middle">
              {formatTick(v, lang)}
            </text>
          ))
        : data.categories.map((c, i) =>
            i % every ? null : slanted ? (
              <text key={i} textAnchor="end" transform={`translate(${x(i) + 4} ${top + plotH + 16}) rotate(-35)`}>
                {clip(c, 14)}
              </text>
            ) : (
              <text key={i} x={x(i)} y={top + plotH + 20} textAnchor="middle">
                {c}
              </text>
            ),
          )}
      {data.xLabel ? (
        <text className="mynota-chart-axis" x={mx(left + plotW / 2)} y={H - 6} textAnchor="middle">
          {clip(data.xLabel, 70)}
        </text>
      ) : null}
      {data.yLabel ? (
        <text className="mynota-chart-axis" textAnchor="middle" transform={`translate(${mx(14)} ${top + plotH / 2}) rotate(${flip ? 90 : -90})`}>
          {clip(data.yLabel, 40)}
        </text>
      ) : null}

      {bars
        ? data.series.map((s, k) =>
            s.values.map((v, i) => {
              if (v === null) return null
              const from = x(i) - (step * data.series.length - (data.series.length > 1 ? barGap : 0)) / 2 + step * (flip ? data.series.length - 1 - k : k)
              return (
                <g key={`${k}:${i}`}>
                  <path d={barPath(from, barW, base, y(v))} fill={seriesColor(data, k)} />
                  {showValues ? (
                    <text className="mynota-chart-value" x={from + barW / 2} y={v < 0 ? y(v) + 15 : y(v) - 5} textAnchor="middle">
                      {fmt(v, lang)}
                    </text>
                  ) : null}
                </g>
              )
            }),
          )
        : data.series.map((s, k) => {
            const points = order.flatMap((i) => (s.values[i] == null ? [] : [{ i, x: x(i), y: y(s.values[i] ?? 0) }]))
            return (
              <g key={k}>
                {data.type === 'line' ? (
                  <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={seriesColor(data, k)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                ) : null}
                {data.type === 'scatter' || points.length <= 30
                  ? points.map((p) => <Marker key={p.i} i={k} x={p.x} y={p.y} color={seriesColor(data, k)} />)
                  : null}
              </g>
            )
          })}

      {/* Generous targets for the pointer, one per category. */}
      {data.categories.map((_, i) => {
        const width = xs ? 22 : slotW
        return (
          <rect
            key={i}
            x={x(i) - width / 2}
            y={top}
            width={width}
            height={plotH}
            fill="transparent"
            onPointerEnter={() => tip(i, x(i))}
            onPointerLeave={() => onTip(null)}
          />
        )
      })}
    </g>
  )
}

function PiePlot({ data, lang, onTip }: { data: ChartData; lang: string; onTip: (tip: Tip | null) => void }) {
  const values = data.categories.map((_, i) => Math.max(0, data.series[0]?.values[i] ?? 0))
  const total = values.reduce((a, b) => a + b, 0)
  if (!total) return null
  const cx = W / 2
  const cy = H / 2
  const r = H / 2 - 24
  const starts = values.map((_, i) => values.slice(0, i).reduce((a, b) => a + b, 0) / total)
  const at = (f: number, radius: number) => [cx + radius * Math.sin(f * 2 * Math.PI), cy - radius * Math.cos(f * 2 * Math.PI)] as const
  return (
    <g>
      {values.map((v, i) => {
        if (!v) return null
        const from = starts[i] ?? 0
        const part = v / total
        const [x0, y0] = at(from, r)
        const [x1, y1] = at(from + part, r)
        const [tx, ty] = at(from + part / 2, r * 0.68)
        const share = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 }).format(part)
        const color = slot(i)
        return (
          <g
            key={i}
            onPointerEnter={() => onTip({ x: tx, y: ty, title: data.categories[i] ?? '', rows: [{ name: share, value: fmt(v, lang), color }] })}
            onPointerLeave={() => onTip(null)}
          >
            {part > 0.9999 ? (
              <circle cx={cx} cy={cy} r={r} fill={color} />
            ) : (
              <path d={`M${cx} ${cy}L${x0} ${y0}A${r} ${r} 0 ${part > 0.5 ? 1 : 0} 1 ${x1} ${y1}Z`} fill={color} stroke="var(--chart-surface)" strokeWidth={2} />
            )}
            {part >= 0.07 ? (
              <text className="mynota-chart-inside" x={tx} y={ty + 5} textAnchor="middle">
                {share}
              </text>
            ) : null}
          </g>
        )
      })}
    </g>
  )
}

function LegendItem({ color, shape, children }: { color: string; shape: number | null; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden>
        {shape === null ? <rect x={1} y={1} width={12} height={12} rx={3} fill={color} /> : <Marker i={shape} x={7} y={7} color={color} />}
      </svg>
      <span dir="auto">{children}</span>
    </li>
  )
}

/** A chart drawn from its data as SVG: no library, sharp in print, readable in light and dark. */
export function ChartSvg({ data, className }: { data: ChartData; className?: string }) {
  const { t, i18n } = useTranslation()
  const [tip, setTip] = useState<Tip | null>(null)
  const titleId = useId()
  const lang = i18n.language
  const rtl = i18n.dir() === 'rtl'
  const pie = data.type === 'pie'
  const drawable = data.categories.length > 0 && data.series.some((s) => s.values.some((v) => v !== null && (!pie || v > 0)))
  const rows = chartRows(data)
  const name = data.title || t(`pages.chart.type.${data.type}`)
  const legend = pie
    ? data.categories.map((c, i) => ({ name: c, color: slot(i), shape: null }))
    : data.series.length > 1
      ? data.series.map((s, i) => ({ name: s.name || `${i + 1}`, color: seriesColor(data, i), shape: data.type === 'bar' || data.type === 'histogram' ? null : i }))
      : []

  return (
    <div className={cn('mynota-chart', className)}>
      {data.title ? (
        <p id={titleId} dir="auto" className="mynota-chart-title">
          {data.title}
        </p>
      ) : null}
      {legend.length ? (
        <ul className="mynota-chart-legend">
          {legend.map((l, i) => (
            <LegendItem key={i} color={l.color} shape={l.shape}>
              {l.name}
            </LegendItem>
          ))}
        </ul>
      ) : null}
      {drawable ? (
        <div className="relative" dir="ltr">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('pages.chart.alt', { name })}>
            {pie ? <PiePlot data={data} lang={lang} onTip={setTip} /> : <CartesianPlot data={data} rtl={rtl} lang={lang} onTip={setTip} />}
          </svg>
          {tip ? (
            <div className="mynota-chart-tip" style={{ insetInlineStart: `${(tip.x / W) * 100}%`, top: `${(tip.y / H) * 100}%` }} data-side={tip.x > W * 0.6 ? 'before' : 'after'}>
              <strong dir="auto">{tip.title}</strong>
              {tip.rows.map((r, i) => (
                <span key={i} className="flex items-center gap-1.5">
                  <i style={{ background: r.color }} aria-hidden />
                  <b>{r.value}</b>
                  <span dir="auto">{r.name}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="py-8 text-center text-sm text-ink-muted">{t('pages.chart.empty')}</p>
      )}
      {data.origin === 'estimated' && !data.confirmed ? <p className="mynota-chart-note">≈ {t('pages.chart.approximate')}</p> : null}
      {drawable ? (
        <table className="sr-only">
          <caption>{name}</caption>
          <thead>
            <tr>
              {rows[0]?.map((c, i) => (
                <th key={i} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(1).map((r, i) => (
              <tr key={i}>
                {r.map((c, k) => (k ? <td key={k}>{c}</td> : <th key={k} scope="row">{c}</th>))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  )
}
