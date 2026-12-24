import type { AiProvider } from '@/lib/database.types'
import type { Box } from './types'

/**
 * How a model gives positions. Claude points in pixels of the picture it was sent; Gemini and
 * most others in thousandths of its sides. Inside the app every position is a fraction.
 */
export interface Coords {
  /** Fills `{{coords}}` in the prompts. */
  text: string
  toFraction: (value: number, side: number) => number
}

const clamp = (n: number) => Math.min(1, Math.max(0, n))

export function coordsFor(provider: AiProvider): Coords {
  if (provider === 'anthropic')
    return {
      text: 'pixels of the image, as [x0, y0, x1, y1] from the top left corner',
      toFraction: (v, side) => clamp(v / Math.max(1, side)),
    }
  return {
    text: 'numbers from 0 to 1000 of the image width and height, as [x0, y0, x1, y1] from the top left corner',
    toFraction: (v) => clamp(v / 1000),
  }
}

export function toBox(raw: readonly number[], size: { width: number; height: number }, coords: Coords): Box | null {
  if (raw.length < 4 || raw.some((n) => !Number.isFinite(n))) return null
  const [a = 0, b = 0, c = 0, d = 0] = raw
  // Models that answer in fractions although asked otherwise.
  const f = raw.every((n) => n >= 0 && n <= 1) ? (v: number) => v : null
  const x = (v: number) => (f ? f(v) : coords.toFraction(v, size.width))
  const y = (v: number) => (f ? f(v) : coords.toFraction(v, size.height))
  const box = { x0: Math.min(x(a), x(c)), y0: Math.min(y(b), y(d)), x1: Math.max(x(a), x(c)), y1: Math.max(y(b), y(d)) }
  return box.x1 - box.x0 < 0.004 || box.y1 - box.y0 < 0.004 ? null : box
}
