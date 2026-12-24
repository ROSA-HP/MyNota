import { parseNumber } from './chartData'

export interface Scale {
  min: number
  max: number
  ticks: number[]
}

/** Round steps (1, 2, 5 × 10ⁿ) around the values. Bars always start at zero. */
export function chartScale(values: readonly number[], count = 5, fromZero = false): Scale {
  let lo = Math.min(...values)
  let hi = Math.max(...values)
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: 0, max: 1, ticks: [0, 1] }
  // Close to zero anyway: show it, so that heights compare honestly.
  if (fromZero || (lo > 0 && lo < hi * 0.4)) lo = Math.min(0, lo)
  if (fromZero || (hi < 0 && hi > lo * 0.4)) hi = Math.max(0, hi)
  if (lo === hi) {
    const pad = Math.abs(lo) || 1
    lo -= fromZero && lo >= 0 ? 0 : pad / 2
    hi += pad / 2
  }
  const raw = (hi - lo) / count
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power
  const min = Math.floor(lo / step + 1e-9) * step
  const max = Math.ceil(hi / step - 1e-9) * step
  const ticks: number[] = []
  for (let i = 0; i <= Math.round((max - min) / step); i += 1) ticks.push(Number((min + i * step).toPrecision(12)))
  return { min, max, ticks }
}

export function formatTick(v: number, lang: string): string {
  const big = Math.abs(v) >= 10_000
  return new Intl.NumberFormat(lang, big ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 6 }).format(v)
}

/** Line and scatter charts place points by value when every category is just a number. */
export function numericCategories(categories: readonly string[]): number[] | null {
  if (categories.length < 2) return null
  const out: number[] = []
  for (const c of categories) {
    const v = /^[\s\d.,٠-٩٫٬+\-−]+$/.test(c) ? parseNumber(c) : null
    if (v === null) return null
    out.push(v)
  }
  return out
}
