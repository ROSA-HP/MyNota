import { soft } from './geometry'
import { C, LINE } from './palette'
import { ART, BUILD, frame, type Build, type Frame, type Phase, type View } from './phases'
import { disc, type Part, type Shape } from './shapes'

/** The angle and sides of the approved artwork. */
export const ART_VIEW: View = { angle: ART, side: 'front', panel: 'spine', mirror: 1 }

export const skinOf = (phase: Phase) => (phase === 5 ? C.deep : C.cover)

const line = (d: string, width: number, stroke: string = C.ink, opacity?: number): Shape => ({
  d,
  width,
  stroke,
  opacity,
})
const area = (d: string, fill: string, opacity?: number): Shape => ({ d, fill, opacity })

function coverPath(b: Build, f: Frame) {
  const bow = b.bow * Math.min(1, f.W / b.w)
  return soft(
    [
      [f.nearTop.x, f.nearTop.y, b.r * 0.6],
      [f.farTop.x, f.farTop.y, b.r],
      [f.farBottom.x, f.farBottom.y, b.r],
      [f.nearBottom.x, f.nearBottom.y, b.r * 0.6],
    ],
    [bow * 0.5, bow, bow * 0.7, 0],
  )
}

/** The narrow side. The spine swells outward, the page edges are a little hollow. */
function sidePath(b: Build, f: Frame, swell: number) {
  const { nearTop: t, nearBottom: n, backTop: k, backBottom: a, D } = f
  const out = (D * 0.24 + 2 * Math.min(1, D / b.d)) * (1 - f.e * 0.85) * swell
  const dome = f.e * 5
  return `M${t.x + 3} ${t.y}C${t.x - D * 0.3} ${t.y - 2 - dome} ${k.x + D * 0.24} ${k.y - 1 - dome} ${k.x + 1} ${k.y + 5 * (1 - f.e)}C${k.x - out} ${k.y + b.h * 0.25} ${a.x - out} ${a.y - b.h * 0.25} ${a.x + 1} ${a.y - 4 * (1 - f.e)}C${a.x + D * 0.24} ${a.y + D * 0.2 * (1 - f.e * 0.6)} ${n.x - D * 0.3} ${n.y + 1 + dome * 0.6} ${n.x + 3} ${n.y}Z`
}

/** Raised bands of the spine, at these shares of its height. */
const BANDS = [0.16, 0.33, 0.68, 0.85]
function bandPath(b: Build, f: Frame, share: number) {
  const { nearTop: t, nearBottom: n, backTop: k, backBottom: a, D } = f
  const y0 = t.y + (n.y - t.y) * share
  const y1 = k.y + (a.y - k.y) * share
  const out = (D * 0.24 + 2) * (1 - f.e * 0.85) * 3 * share * (1 - share)
  const dip = f.e * 6
  return `M${t.x - 1} ${y0}C${t.x - D * 0.3} ${y0 + 1 + dip} ${k.x + D * 0.2 - out} ${y1 + b.d * 0.12 + dip * 0.6} ${k.x - out - 1} ${y1}`
}

/** Page block seen from above: a stack of slightly uneven sheets between the covers. */
function pages(b: Build, f: Frame): Shape[] {
  const sheets = Math.max(2, Math.round(b.d / 6))
  const { W, D } = f
  const lines = Array.from({ length: sheets }, (_, i) => {
    const t = (i + 1) / (sheets + 1)
    const x0 = f.nearTop.x + (f.backTop.x - f.nearTop.x) * t
    const y0 = f.nearTop.y + (f.backTop.y - f.nearTop.y) * t
    const uneven = [0, 3, -2, 1.5, -1, 2.5, 0.5][i % 7] ?? 0
    const x1 = f.farTop.x + (f.backFar.x - f.farTop.x) * t - 8 + uneven
    const y1 = f.farTop.y + (f.backFar.y - f.farTop.y) * t + 1
    return `M${x0 + 5} ${y0 + 0.5}C${x0 + W * 0.35} ${y0 - W * 0.05 * f.t + uneven * 0.5} ${x0 + W * 0.7} ${y1 + 2} ${x1} ${y1 + uneven * 0.3}`
  })
  const block = `M${f.nearTop.x} ${f.nearTop.y + 4}L${f.backTop.x + 5} ${f.backTop.y + 2}L${f.backFar.x - 3} ${f.backFar.y + 2}C${f.farTop.x - D * 0.5} ${f.farTop.y - D * 0.2} ${f.farTop.x - 3} ${f.farTop.y - 2} ${f.farTop.x - 3} ${f.farTop.y + 8}Z`
  const headband = `M${f.nearTop.x + 1} ${f.nearTop.y - 1}L${f.backTop.x + 6} ${f.backTop.y + 4}`
  return [
    area(block, C.cream),
    line(lines.join(''), LINE.fine, C.ink, 0.75),
    line(headband, 4, C.mist),
  ]
}

function backBoard(b: Build, f: Frame) {
  return soft(
    [
      [f.backTop.x + 2, f.backTop.y - 3, 4],
      [f.backFar.x, f.backFar.y - 3, Math.min(8, b.r)],
      [f.backFar.x + 3, f.backFar.y + 30, 4],
      [f.backTop.x + 4, f.backTop.y + 30, 4],
    ],
    [1.5, 0, 0, 0],
  )
}

/** Metal corner of a cover: `turn` 0 top right, 1 bottom right, 2 bottom left, 3 top left. */
function metalCorner(
  x: number,
  y: number,
  size: number,
  turn: number,
  narrow: number,
  ornate = false,
): Shape[] {
  const sx = (turn === 2 || turn === 3 ? -1 : 1) * narrow
  const sy = turn === 1 || turn === 2 ? -1 : 1
  const at = `translate(${x} ${y}) scale(${(sx * size) / 20} ${(sy * size) / 20})`
  const d = ornate
    ? 'M6-7C2-4-8-3-24-2C-25 4-20 8-15 7C-16 12-11 16-6 14C-8 20-3 25 2 24C3 9 3 0 6-7Z'
    : 'M-3-3.6C-9-4-15-3.4-20-2.4C-21.4 0-20.6 3-18 4C-8 7-4 11-3 20C-1.6 22 1.4 22 3 21C4 14 4.2 8 3.6 3C3-1.4 0.6-3.4-3-3.6Z'
  return [
    { d, fill: C.gold, stroke: C.ink, width: LINE.inner * (20 / size), at },
    {
      ...line(ornate ? 'M-15 1.5C-10 1.5-5 1-1 0' : 'M-14 0.6C-9 0.4-5 0.4-1.5 1', 2.4, C.cream),
      at,
    },
    { d: disc(-3.4, 4.6, 1.9), fill: C.ink, at },
  ]
}

/** Wire rings of the pocket notebook, instead of a spine. */
function rings(b: Build, x: number, out: 1 | -1, top: number): Shape[] {
  const count = 6
  const rows = Array.from({ length: count }, (_, i) => top + 13 + (i * (b.h - 26)) / (count - 1))
  const wire = (y: number) =>
    `M${x - out * 9} ${y}C${x - out * 4} ${y - 9} ${x + out * 15} ${y - 9} ${x + out * 14} ${y + 1}C${x + out * 13} ${y + 7} ${x + out * 5} ${y + 6} ${x + out} ${y + 4}`
  return rows.flatMap((y) => [
    area(disc(x - out * 9, y + 0.5, 3.4), C.ink),
    line(wire(y), 8),
    line(wire(y), 3.4, C.gold),
  ])
}

/** NOTA, written down the spine with four strokes of the pen; only seen when it faces us. */
const TITLE =
  'M-5 6L-5-6L5 6L5-6M0 13C5 13 6 17 6 20C6 23 5 27 0 27C-5 27-6 23-6 20C-6 17-5 13 0 13ZM-6 33L6 33M0 33L0 45M-6 64L0 51L6 64M-3.6 59L3.6 59'

/** Where loose sheets come out between the covers, from the back cover (1) to the front (0). */
const SHEETS = [0.82, 0.6, 0.38, 0.16]

/** A sheet that rises out of the book, leans over and goes back while the next one comes. */
function looseSheet(b: Build, f: Frame, share: number, fan: number, riffle: number): Shape[] {
  const turn = (riffle + share) * Math.PI * 2
  const up = fan * b.h * (0.12 + 0.13 * (1 + Math.sin(turn)))
  const x = (f.backTop.x - f.nearTop.x) * share
  const y = (f.backTop.y - f.nearTop.y) * share
  const [l, r] = [f.l + 5 + x, f.r - 7 + x * 0.9]
  // Seen from its edge a sheet is a line, and its round corners go with it.
  const q = Math.max(0, Math.min(1, (r - l) / 50))
  const over = fan * 9 * Math.cos(turn) * q
  const top = f.nearTop.y + y - up
  const slope = f.farTop.y - f.nearTop.y
  const d = `M${l} ${f.nearTop.y + 14}L${l + over} ${top + 5}C${l + over + 4 * q} ${top - 2} ${l + over + 10 * q} ${top - 1} ${l + (r - l) * 0.4 + over} ${top + slope * 0.4 - 3}L${r + over - 6 * q} ${top + slope}C${r + over} ${top + slope} ${r + over} ${top + slope + 4} ${r + over} ${top + slope + 8}L${r} ${f.farTop.y + 16}Z`
  const text = (k: number, w: number) =>
    `M${l + over + 12 * q} ${top + 9 + k * 9}L${l + over + 12 + (r - l - 24) * w} ${top + 9 + k * 9 + slope * w}`
  return [
    { ...area(d, C.cream), stroke: C.ink, width: LINE.inner },
    line(text(0, 0.9) + text(1, 0.6) + text(2, 0.8), LINE.fine, C.mist),
  ]
}

/**
 * The book without face and extras, seen from any side. `fan` 0…1 swings loose sheets out of it,
 * `riffle` (any number) makes them run through one after the other.
 */
export function bookParts(phase: Phase, view: View = ART_VIEW, fan = 0, riffle = 0): Part[] {
  const b = BUILD[phase]
  const f = frame(b, view.angle)
  const { W, D, t, e, l, r } = f
  const q = Math.min(1, W / b.w)
  const cover = coverPath(b, f)
  const board = backBoard(b, f)
  const notebook = b.kind === 'notebook'
  const bound = !notebook
  /** Pages in view: what belongs to the open side of the cover is then on the near side. */
  const open = view.panel === 'pages'
  const spine = sidePath(b, f, 1)
  const edge = sidePath(b, f, -0.18)
  const showSide = D > 1.5 && (bound || open || e > 0.02)
  const showEdge = open || notebook
  const showCover = W > 7
  const bands = b.kind === 'paperback' || notebook ? [] : BANDS
  const strong = phase === 5
  // The open side: x at `inset` from it, and where its corners are.
  const openX = (inset: number) => (open ? l + inset * q : r - inset * q)
  const hingeX = (inset: number) => (open ? r - inset * q : l + inset * q)
  const openTop = open ? f.nearTop.y : f.farTop.y
  const openBottom = open ? f.nearBottom.y : f.farBottom.y
  const hingeTop = open ? f.farTop.y : f.nearTop.y
  const m = 9 * q
  const wide = 5 * q
  const s1 = 1 - t

  const shade = `M${r + b.bow * q} ${f.farTop.y + b.r}C${r + (b.bow + 1) * q} ${-b.h * 0.6} ${r + q} ${-b.h * 0.3} ${f.farBottom.x} ${f.farBottom.y - b.r * 0.4}C${f.farBottom.x - 3 * q} ${f.farBottom.y} ${f.farBottom.x - 6 * q} ${f.farBottom.y + 0.5} ${f.farBottom.x - b.r * q} ${f.farBottom.y + 1}L${l + 4 * q} 0.6L${l + 2 * q} -11C${l + W * 0.4} -8 ${r - (22 * t + 4) * q} -14 ${r - 12 * t * q} -24C${r - 7 * t * q} ${-b.h * 0.42} ${r - 7 * t * q} ${-b.h * 0.7} ${r - 9 * t * q} ${f.farTop.y + 6}Z`
  /** The highlight sits near the spine in the artwork and in the middle when the cover faces us. */
  const glint = (art: number, facing: number) => l + W * (art * t + facing * s1)
  const elastic = `M${openX(13)} ${openTop + 0.5}C${openX(11)} ${-b.h * 0.6} ${openX(11)} ${-b.h * 0.4} ${openX(14)} ${openBottom + 1.5}`
  const oy = openBottom
  const along = (share: number) =>
    `M${l - D * share} ${f.nearTop.y + (f.backTop.y - f.nearTop.y) * share + 6}C${l - D * share + 1.2} ${-b.h * 0.7} ${l - D * share - 1.2} ${-b.h * 0.35} ${l - D * share} ${f.backBottom.y * share - 4}`

  const parts: Part[] = [
    {
      name: 'outline',
      shapes: [cover, board, showSide ? (showEdge ? edge : spine) : cover].map((d) => ({
        d,
        fill: C.ink,
        stroke: C.ink,
        width: LINE.outer * 2,
      })),
    },
    {
      name: 'band-outline',
      show: !open && showSide,
      shapes: bands.map((s) => line(bandPath(b, f, s), 13)),
    },
    { name: 'back-cover', shapes: [area(board, C.deep)] },
    { name: 'pages', shapes: pages(b, f) },
    {
      name: 'loose-sheets',
      show: fan > 0.01,
      shapes: SHEETS.flatMap((share) => looseSheet(b, f, share, fan, riffle)),
    },
    {
      name: 'spine',
      show: bound && !open && showSide,
      shapes: [
        area(spine, strong ? C.deep : C.cover),
        area(spine, C.ink, (strong ? 0.35 : 0.28) * (1 - e * 0.7)),
        line(
          `M${l - D * 0.58} ${f.nearTop.y + b.h * 0.2}C${l - D * 0.66} ${-b.h * 0.6} ${l - D * 0.66} ${-b.h * 0.4} ${l - D * 0.58} ${-b.h * 0.2}`,
          b.d * 0.16,
          C.cover,
          1 - e,
        ),
        line(spine, LINE.inner),
        ...bands.flatMap((s) => [
          line(bandPath(b, f, s), 9.5),
          line(bandPath(b, f, s), 4.6, strong || e > 0.5 ? C.gold : C.cover),
        ]),
        // Never mirrored: the letters are turned back on the way round to the back cover.
        {
          ...line(TITLE, 5, C.gold, Math.max(0, Math.min(1, e * 2.6 - 1))),
          at: `translate(${l - D / 2} ${-b.h * 0.63}) scale(${0.54 * view.mirror * Math.min(1, b.d / 20) * (0.4 + 0.6 * e)} ${0.54 * (b.h / 132)})`,
        },
      ],
    },
    {
      name: 'page-edges',
      show: showSide && showEdge,
      shapes: [
        area(edge, C.cream),
        area(edge, C.ink, 0.1 * (1 - e)),
        line([0.24, 0.42, 0.6, 0.78].map(along).join(''), LINE.fine, C.ink, 0.6),
        line(along(0.97), 5 * Math.min(1, D / 14), C.deep),
        line(edge, LINE.inner),
      ],
    },
    {
      name: 'front-cover',
      shapes: [
        area(cover, skinOf(phase)),
        area(shade, C.ink, showCover ? 0.2 : 0),
        line(
          b.kind !== 'paperback' && bound && showCover
            ? soft(
                [
                  [l + m + (open ? 0 : wide), f.nearTop.y + 9, 9 * q],
                  [r - m - (open ? wide : 0), f.farTop.y + 9, 9 * q],
                  [r - m - (open ? wide : 0) - 1, f.farBottom.y - 9, 9 * q],
                  [l + m + (open ? 0 : wide), f.nearBottom.y - 10, 9 * q],
                ],
                [b.bow * 0.5 * q, b.bow * q, b.bow * 0.7 * q, 0],
              )
            : 'M0 0',
          LINE.inner,
          strong ? C.gold : C.deep,
        ),
        line(
          bound && showCover
            ? `M${hingeX(6.5)} ${hingeTop + 5}C${hingeX(5)} ${-b.h * 0.6} ${hingeX(5)} ${-b.h * 0.3} ${hingeX(6.5)} -5`
            : 'M0 0',
          LINE.fine,
          C.ink,
          0.55,
        ),
        line(
          `M${glint(0, 0.36) + 17 * q * t} ${f.nearTop.y + 7.5}C${glint(0.26, 0.46)} ${f.nearTop.y + 5.5} ${glint(0.34, 0.54)} ${f.nearTop.y + 4.8} ${glint(0.44, 0.64)} ${f.nearTop.y + 4.3}`,
          4,
          C.cream,
          0.9 * Math.min(1, W / 40),
        ),
        line(cover, LINE.inner + 0.4),
      ],
    },
  ]
  if (notebook) {
    const side = open ? r : l
    parts.push(
      { name: 'rings', shapes: rings(b, side, open ? 1 : -1, open ? f.farTop.y : f.nearTop.y) },
      {
        name: 'elastic',
        show: showCover,
        shapes: [line(elastic, 9 * q), line(elastic, 4.6 * q, C.gold)],
      },
    )
  }
  if (b.kind === 'paperback')
    parts.push({
      name: 'curled-corner',
      show: showCover,
      shapes: [
        {
          d: `M${openX(27)} ${oy + 5}C${openX(18)} ${oy - 3} ${openX(7)} ${oy - 13} ${openX(-2)} ${oy - 27}C${openX(9)} ${oy - 25} ${openX(17)} ${oy - 24} ${openX(21)} ${oy - 21}C${openX(23)} ${oy - 12} ${openX(24)} ${oy - 4} ${openX(27)} ${oy + 5}Z`,
          fill: C.cream,
          stroke: C.ink,
          width: LINE.inner,
        },
        line(
          `M${openX(24)} ${oy + 1}C${openX(20)} ${oy - 9} ${openX(13)} ${oy - 15} ${openX(4)} ${oy - 19}`,
          3,
          C.mist,
        ),
      ],
    })
  const [topTurn, bottomTurn] = open ? [3, 2] : [0, 1]
  if (b.kind === 'hardcover' || b.kind === 'tome')
    parts.push({
      name: 'metal-corners',
      show: showCover,
      shapes: [
        ...metalCorner(openX(3), openTop + 4, 20, topTurn, q),
        ...metalCorner(openX(4), openBottom - 3, 20, bottomTurn, q),
      ],
    })
  if (b.kind === 'grimoire')
    parts.push({
      name: 'metal-corners',
      show: showCover,
      shapes: [
        ...metalCorner(r - q, f.farTop.y + 1, 27, 0, q, true),
        ...metalCorner(r - 2 * q, f.farBottom.y, 25, 1, q, true),
        ...metalCorner(l + 3 * q, f.nearTop.y + 1, 24, 3, q, true),
        ...metalCorner(l + 3 * q, f.nearBottom.y - 1, 23, 2, q, true),
      ],
    })
  return parts
}
