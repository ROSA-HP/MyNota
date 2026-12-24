import { C, LINE } from './palette'
import { BUILD, frame, type Phase, type View } from './phases'
import type { Shape } from './shapes'

/** Everything soft that lags behind the body: bookmark, scarf, cape and tassel. */

const NUMBER = /-?\d*\.?\d+/g
type Bend = (x: number, y: number) => [number, number]
const round = (v: number) => Math.round(v * 100) / 100

/** Moves every point of a path (absolute M, L, C and Q only). */
export function bendPath(d: string, bend: Bend): string {
  return d.replace(/([MLCQ])([^MLCQZ]*)/g, (_, cmd: string, rest: string) => {
    const v = (rest.match(NUMBER) ?? []).map(Number)
    let out = cmd
    for (let i = 0; i + 1 < v.length; i += 2) {
      const [x, y] = bend(v[i] ?? 0, v[i + 1] ?? 0)
      out += `${i ? ' ' : ''}${round(x)} ${round(y)}`
    }
    return out
  })
}

const RIBBON = {
  body: 'M-7 6C-10-7-10-21 1-27C12-33 21-22 31-24C37-25 42-29 46-34L45.5-22L55-16C47-10 39-8 30-9.5C20-11 14-17 9-13.5C5-10.5 6-2 7 6Z',
  shade:
    'M-5 5C-8-7-7-18 0-23C1-14 1-5 2 5ZM9-13.5C14-17 20-11 30-9.5C39-8 47-10 53-15.5C46-14 38-14 31-15.5C22-17.5 14-22 9-13.5Z',
  light: 'M8-23.5C15-24 20-19.5 28-19',
}

/**
 * The red bookmark, a cowlick that flutters. It bends more and more towards its end: `swing` in
 * degrees at the tip, `curl` where the bending is strongest.
 */
export function ribbon(swing: number, curl: number): Shape[] {
  const bend: Bend = (x, y) => {
    const s = Math.max(0, Math.min(1.1, (x + 6 - y) / 90))
    const a = ((swing * s + curl * s * s) * Math.PI) / 180
    const [dx, dy] = [x, y - 4]
    return [dx * Math.cos(a) - dy * Math.sin(a), 4 + dx * Math.sin(a) + dy * Math.cos(a)]
  }
  return [
    { d: bendPath(RIBBON.body, bend), fill: C.coral, stroke: C.ink, width: LINE.outer },
    { d: bendPath(RIBBON.shade, bend), fill: C.ink, opacity: 0.2 },
    { d: bendPath(RIBBON.light, bend), stroke: C.cream, width: 2.4 },
  ]
}

/** Phase 4: a long striped scarf around the lower part of the book. `swing` moves its loose end. */
export function scarf(phase: Phase, view: View, swing: number): Shape[] {
  const { l, r, D, W } = frame(BUILD[phase], view.angle)
  const q = Math.min(1, W / BUILD[phase].w)
  const a = l - D - 7
  const z = r + 6
  const loop = `M${a} -31C${a + D * 0.6} -21 ${l + 10 * q} -17 ${l + 40 * q} -17C${z - 40 * q} -17 ${z - 14 * q} -21 ${z} -28C${z + 3} -20 ${z + 2} -11 ${z - 3} -7C${z - 30 * q} 4 ${l + 20 * q} 6 ${a + D * 0.6} -2C${a + 6} -6 ${a - 3} -14 ${a} -31Z`
  // The loose end belongs to the side of the spine, whichever way the book is turned.
  const open = view.panel === 'pages'
  const from = open ? r : l
  const way = open ? 1 : -1
  const bend: Bend = (x, y) => {
    const s = Math.max(0, x / 77)
    const k = (-way * swing * s * Math.PI) / 180
    const [dx, dy] = [x * way, y]
    return [from + dx * Math.cos(k) - dy * Math.sin(k), dx * Math.sin(k) + dy * Math.cos(k)]
  }
  const end = (d: string) => bendPath(d, bend)
  const tail = end(
    'M2 -4C14 6 34 8 52 2C60 -1 66 -2 72 1L77 20C66 22 58 25 44 26C24 27 4 22 -14 6Z',
  )
  const ink = { stroke: C.ink }
  const stripe = { stroke: C.cream, width: 5, cap: 'butt' } as const
  return [
    { d: tail, fill: C.coral, width: LINE.outer, ...ink },
    { d: end('M24 6C27 13 28 19 28 26M36 6C39 13 40 19 40 26M57 1C60 8 62 15 63 21'), ...stripe },
    { d: tail, width: LINE.inner, ...ink },
    {
      d: end('M72 1L80 0M73.5 7L82 7M75 13.5L84 14M77 20L85 21'),
      width: LINE.inner + 0.8,
      ...ink,
    },
    { d: loop, fill: C.coral, width: LINE.outer, ...ink },
    {
      d: `M${a - 1} -17C${a + D * 0.5} -7 ${l + 10 * q} -6 ${l + 40 * q} -6C${z - 34 * q} -6 ${z - 14 * q} -11 ${z + 1} -18C${z + 1} -12 ${z} -9 ${z - 3} -7C${z - 30 * q} 4 ${l + 20 * q} 6 ${a + D * 0.6} -2C${a + 6} -6 ${a} -10 ${a - 1} -17Z`,
      fill: C.ink,
      opacity: 0.2,
    },
    {
      d: `M${l + 28 * q} -17L${l + 26 * q} 1.5M${l + 40 * q} -16.5L${l + 39 * q} 2M${r - 24 * q} -19L${r - 23 * q} -0.5M${l - D * 0.5} -22L${l - D * 0.44} -2.5`,
      ...stripe,
    },
    { d: loop, width: LINE.inner, ...ink },
  ]
}

/**
 * Phase 5: a short cape on the back cover, open like two wings. `flare` −1…1 closes and opens
 * them, `sway` moves the hem sideways.
 */
export function cape(phase: Phase, view: View, flare: number, sway: number): Shape[] {
  const { l, r, D, e } = frame(BUILD[phase], view.angle)
  const { h } = BUILD[phase]
  const back = view.side === 'back'
  // It hangs on the back cover: seen from the side, only the wing on that side is left.
  const near = (back ? 1 - e : 1) * (1 + flare * 0.5)
  const far = (back ? 1 : 1 - e) * (1 + flare * 0.5)
  const a = back ? l - D * (1 - e) : l - D
  const x = (from: number, off: number, wing: number, y: number) =>
    from + off * wing + sway * Math.max(0, 1 + y / h)
  const A = (off: number, y: number) => `${x(a, off, near, y)} ${y}`
  const Z = (off: number, y: number) => `${x(r, off, far, y)} ${y}`
  const hem = (y: number) => y - Math.abs(flare) * 6
  const d = `M${A(6, -h * 0.93)}C${A(-14, -h * 0.7)} ${A(-26, -h * 0.32)} ${A(-42, hem(-4))}C${A(-30, hem(-7))} ${A(-22, -5)} ${A(-15, 3)}C${A(-6, -5)} ${A(8, -5)} ${A(17, 7)}C${A(40, -2)} ${Z(-36, -2)} ${Z(-14, 5)}C${Z(-5, -5)} ${Z(7, -7)} ${Z(16, 0)}C${Z(23, -8)} ${Z(32, hem(-11))} ${Z(43, hem(-9))}C${Z(27, -h * 0.36)} ${Z(15, -h * 0.72)} ${Z(-6, -h * 0.95)}Z`
  return [
    { d, fill: C.coral, stroke: C.ink, width: LINE.outer * 1.5 },
    {
      d: `M${A(6, -h * 0.9)}C${A(-6, -h * 0.6)} ${A(-10, -h * 0.3)} ${A(-15, 3)}C${A(-6, -5)} ${A(8, -5)} ${A(17, 7)}L${A(17, -h * 0.8)}ZM${Z(-6, -h * 0.95)}C${Z(6, -h * 0.6)} ${Z(11, -h * 0.3)} ${Z(16, 0)}C${Z(7, -7)} ${Z(-5, -5)} ${Z(-14, 5)}Z`,
      fill: C.ink,
      opacity: 0.25,
    },
    {
      d: `M${A(-15, 3)}C${A(-12, -h * 0.2)} ${A(-9, -h * 0.35)} ${A(-4, -h * 0.5)}M${Z(16, 0)}C${Z(13, -h * 0.2)} ${Z(10, -h * 0.36)} ${Z(5, -h * 0.52)}`,
      stroke: C.ink,
      width: LINE.inner,
    },
  ]
}

/**
 * Phase 4: cord and tassel of the graduation cap. `yaw` carries it round with the board; `swing`
 * in degrees is how far it hangs from straight down.
 */
export function tassel(yaw: number, swing: number): Shape[] {
  const a = ((yaw - 35) * Math.PI) / 180
  const cx = 47 * Math.cos(a)
  const cy = -13 - 8 * Math.sin(a)
  const s = (swing * Math.PI) / 180
  const hang = (x: number, y: number) =>
    `${round(cx + x * Math.cos(s) - y * Math.sin(s))} ${round(cy + x * Math.sin(s) + y * Math.cos(s))}`
  const cord = `M1 -21C${round(cx * 0.4)} -21 ${round(cx * 0.8)} ${round(cy - 4)} ${round(cx)} ${round(cy)}C${hang(3, 8)} ${hang(3, 17)} ${hang(2, 24)}`
  return [
    { d: cord, stroke: C.ink, width: 6.4 },
    { d: cord, stroke: C.gold, width: 2.6 },
    {
      d: `M${hang(-2, 22)}C${hang(0, 20)} ${hang(4, 20)} ${hang(6, 22)}C${hang(7, 30)} ${hang(9, 37)} ${hang(10, 44)}C${hang(4, 47)} ${hang(-1, 47)} ${hang(-6, 44)}C${hang(-4, 37)} ${hang(-3, 30)} ${hang(-2, 22)}Z`,
      fill: C.gold,
      stroke: C.ink,
      width: LINE.inner,
    },
    {
      d: `M${hang(-2.5, 27)}L${hang(6.7, 27)}M${hang(1, 32)}L${hang(0, 44)}M${hang(4, 32)}L${hang(5, 44)}`,
      stroke: C.ink,
      width: LINE.fine,
    },
  ]
}
