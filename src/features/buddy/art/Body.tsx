import type { ReactNode } from 'react'
import { soft } from './geometry'
import { C, LINE } from './palette'
import { BUILD, frame, type Build, type Phase } from './phases'

const inner = {
  fill: 'none',
  stroke: C.ink,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

/** Heavy outline around everything given, drawn once behind it. */
function Outline({ shapes }: { shapes: string[] }) {
  return (
    <g
      data-part="outline"
      fill={C.ink}
      stroke={C.ink}
      strokeWidth={LINE.outer * 2}
      strokeLinejoin="round"
    >
      {shapes.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
  )
}

function coverPath(b: Build) {
  const f = frame(b)
  return soft(
    [
      [f.nearTop.x, f.nearTop.y, b.r * 0.6],
      [f.farTop.x, f.farTop.y, b.r],
      [f.farBottom.x, f.farBottom.y, b.r],
      [f.nearBottom.x, f.nearBottom.y, b.r * 0.6],
    ],
    [b.bow * 0.5, b.bow, b.bow * 0.7, 0],
  )
}

function spinePath(b: Build) {
  const { nearTop: t, nearBottom: n, backTop: k, backBottom: a } = frame(b)
  const out = b.d * 0.24 + 2
  return `M${t.x + 3} ${t.y}C${t.x - b.d * 0.3} ${t.y - 2} ${k.x + b.d * 0.24} ${k.y - 1} ${k.x + 1} ${k.y + 5}C${k.x - out} ${k.y + b.h * 0.25} ${a.x - out} ${a.y - b.h * 0.25} ${a.x + 1} ${a.y - 4}C${a.x + b.d * 0.24} ${a.y + b.d * 0.2} ${n.x - b.d * 0.3} ${n.y + 1} ${n.x + 3} ${n.y}Z`
}

/** Raised bands of the spine, at these shares of its height. */
function bandPath(b: Build, share: number) {
  const { nearTop: t, nearBottom: n, backTop: k, backBottom: a } = frame(b)
  const y0 = t.y + (n.y - t.y) * share
  const y1 = k.y + (a.y - k.y) * share
  const out = (b.d * 0.24 + 2) * 3 * share * (1 - share)
  return `M${t.x - 1} ${y0}C${t.x - b.d * 0.3} ${y0 + 1} ${k.x + b.d * 0.2 - out} ${y1 + b.d * 0.12} ${k.x - out - 1} ${y1}`
}

/** Page block seen from above: a stack of slightly uneven sheets between the covers. */
function Pages({ b }: { b: Build }) {
  const f = frame(b)
  const sheets = Math.max(2, Math.round(b.d / 6))
  const lines = Array.from({ length: sheets }, (_, i) => {
    const t = (i + 1) / (sheets + 1)
    const x0 = f.nearTop.x + (f.backTop.x - f.nearTop.x) * t
    const y0 = f.nearTop.y + (f.backTop.y - f.nearTop.y) * t
    const uneven = [0, 3, -2, 1.5, -1, 2.5, 0.5][i % 7] ?? 0
    const x1 = f.farTop.x + (f.backFar.x - f.farTop.x) * t - 8 + uneven
    const y1 = f.farTop.y + (f.backFar.y - f.farTop.y) * t + 1
    return `M${x0 + 5} ${y0 + 0.5}C${x0 + b.w * 0.35} ${y0 - b.w * 0.05 + uneven * 0.5} ${x0 + b.w * 0.7} ${y1 + 2} ${x1} ${y1 + uneven * 0.3}`
  })
  return (
    <g data-part="pages">
      <path
        d={`M${f.nearTop.x} ${f.nearTop.y + 4}L${f.backTop.x + 5} ${f.backTop.y + 2}L${f.backFar.x - 3} ${f.backFar.y + 2}C${f.farTop.x - b.d * 0.5} ${f.farTop.y - b.d * 0.2} ${f.farTop.x - 3} ${f.farTop.y - 2} ${f.farTop.x - 3} ${f.farTop.y + 8}Z`}
        fill={C.cream}
      />
      <path d={lines.join('')} {...inner} strokeWidth={LINE.fine} opacity={0.75} />
      <path
        data-part="headband"
        d={`M${f.nearTop.x + 1} ${f.nearTop.y - 1}L${f.backTop.x + 6} ${f.backTop.y + 4}`}
        {...inner}
        stroke={C.mist}
        strokeWidth={4}
      />
    </g>
  )
}

function backBoard(b: Build) {
  const f = frame(b)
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
function MetalCorner({
  x,
  y,
  size,
  turn,
  ornate,
}: {
  x: number
  y: number
  size: number
  turn: 0 | 1 | 2 | 3
  ornate?: boolean
}) {
  const sx = turn === 2 || turn === 3 ? -1 : 1
  const sy = turn === 1 || turn === 2 ? -1 : 1
  return (
    <g
      data-part="metal-corner"
      transform={`translate(${x} ${y}) scale(${(sx * size) / 20} ${(sy * size) / 20})`}
    >
      <path
        d={
          ornate
            ? 'M6-7C2-4-8-3-24-2C-25 4-20 8-15 7C-16 12-11 16-6 14C-8 20-3 25 2 24C3 9 3 0 6-7Z'
            : 'M-3-3.6C-9-4-15-3.4-20-2.4C-21.4 0-20.6 3-18 4C-8 7-4 11-3 20C-1.6 22 1.4 22 3 21C4 14 4.2 8 3.6 3C3-1.4 0.6-3.4-3-3.6Z'
        }
        fill={C.gold}
        stroke={C.ink}
        strokeWidth={LINE.inner * (20 / size)}
        strokeLinejoin="round"
      />
      <path
        d={ornate ? 'M-15 1.5C-10 1.5-5 1-1 0' : 'M-14 0.6C-9 0.4-5 0.4-1.5 1'}
        {...inner}
        stroke={C.cream}
        strokeWidth={2.4}
      />
      <circle cx={-3.4} cy={4.6} r={1.9} fill={C.ink} />
    </g>
  )
}

/** The red bookmark: it stands out of the pages like a cowlick and flutters behind the book. */
export function Ribbon({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g
      data-part="bookmark"
      transform={`translate(${x} ${y}) scale(${size})`}
      strokeLinejoin="round"
    >
      <path
        d="M-7 6C-10-7-10-21 1-27C12-33 21-22 31-24C37-25 42-29 46-34L45.5-22L55-16C47-10 39-8 30-9.500C20-11 14-17 9-13.500C5-10.5 6-2 7 6Z"
        fill={C.coral}
        stroke={C.ink}
        strokeWidth={LINE.outer}
      />
      <path
        d="M-5 5C-8-7-7-18 0-23C1-14 1-5 2 5ZM9-13.500C14-17 20-11 30-9.500C39-8 47-10 53-15.500C46-14 38-14 31-15.500C22-17.5 14-22 9-13.500Z"
        fill={C.ink}
        opacity={0.2}
      />
      <path d="M8-23.500C15-24 20-19.5 28-19" {...inner} stroke={C.cream} strokeWidth={2.4} />
    </g>
  )
}

/** Wire rings of the pocket notebook, instead of a spine. */
function Rings({ b }: { b: Build }) {
  const f = frame(b)
  const count = 6
  return (
    <g data-part="rings" fill="none" strokeLinecap="round">
      {Array.from({ length: count }, (_, i) => {
        const y = f.nearTop.y + 13 + (i * (b.h - 26)) / (count - 1)
        const d = `M${f.l + 9} ${y}C${f.l + 4} ${y - 9} ${f.l - 15} ${y - 9} ${f.l - 14} ${y + 1}C${f.l - 13} ${y + 7} ${f.l - 5} ${y + 6} ${f.l - 1} ${y + 4}`
        return (
          <g key={y}>
            <circle cx={f.l + 9} cy={y + 0.5} r={3.4} fill={C.ink} />
            <path d={d} stroke={C.ink} strokeWidth={8} />
            <path d={d} stroke={C.gold} strokeWidth={3.4} />
          </g>
        )
      })}
    </g>
  )
}

/** The book itself, without face and extras. `skin` is the colour of its cover. */
export function Body({ phase, children }: { phase: Phase; children?: ReactNode }) {
  const b = BUILD[phase]
  const f = frame(b)
  const cover = coverPath(b)
  const spine = spinePath(b)
  const board = backBoard(b)
  const skin = skinOf(phase)
  const notebook = b.kind === 'notebook'
  const metal = b.kind === 'hardcover' || b.kind === 'tome'
  const bands = b.kind === 'paperback' || notebook ? [] : [0.16, 0.33, 0.68, 0.85]
  const m = 9
  return (
    <g data-part="book">
      <Outline shapes={notebook ? [cover, board] : [cover, spine, board]} />
      {bands.map((s) => (
        <path key={s} d={bandPath(b, s)} {...inner} strokeWidth={13} />
      ))}
      <path data-part="back-cover" d={board} fill={C.deep} />
      <Pages b={b} />
      {!notebook && (
        <g data-part="spine">
          <path d={spine} fill={phase === 5 ? C.deep : C.cover} />
          <path d={spine} fill={C.ink} opacity={phase === 5 ? 0.35 : 0.28} />
          <path
            d={`M${f.l - b.d * 0.58} ${f.nearTop.y + b.h * 0.2}C${f.l - b.d * 0.66} ${-b.h * 0.6} ${f.l - b.d * 0.66} ${-b.h * 0.4} ${f.l - b.d * 0.58} ${-b.h * 0.2}`}
            {...inner}
            stroke={phase === 5 ? C.cover : C.cover}
            strokeWidth={b.d * 0.16}
          />
          <path d={spine} {...inner} strokeWidth={LINE.inner} />
          {bands.map((s) => (
            <g key={s}>
              <path d={bandPath(b, s)} {...inner} strokeWidth={9.5} />
              <path
                d={bandPath(b, s)}
                {...inner}
                stroke={phase === 5 ? C.gold : C.cover}
                strokeWidth={4.6}
              />
            </g>
          ))}
        </g>
      )}
      <g data-part="front-cover">
        <path d={cover} fill={skin} />
        {/* Second tone: along the bottom and the far side. */}
        <path
          d={`M${f.r + b.bow} ${f.farTop.y + b.r}C${f.r + b.bow + 1} ${-b.h * 0.6} ${f.r + 1} ${-b.h * 0.3} ${f.farBottom.x} ${f.farBottom.y - b.r * 0.4}C${f.farBottom.x - 3} ${f.farBottom.y} ${f.farBottom.x - 6} ${f.farBottom.y + 0.5} ${f.farBottom.x - b.r} ${f.farBottom.y + 1}L${f.l + 4} ${0.6}L${f.l + 2} -11C${f.l + b.w * 0.4} -8 ${f.r - 22} -14 ${f.r - 12} -24C${f.r - 7} -${b.h * 0.42} ${f.r - 7} -${b.h * 0.7} ${f.r - 9} ${f.farTop.y + 6}Z`}
          fill={C.ink}
          opacity={0.2}
        />
        {b.kind !== 'paperback' && !notebook && (
          <path
            data-part="frame"
            d={soft(
              [
                [f.l + m + 5, f.nearTop.y + m, 9],
                [f.r - m, f.farTop.y + m, 9],
                [f.r - m - 1, f.farBottom.y - m, 9],
                [f.l + m + 5, f.nearBottom.y - m - 1, 9],
              ],
              [b.bow * 0.5, b.bow, b.bow * 0.7, 0],
            )}
            {...inner}
            stroke={phase === 5 ? C.gold : C.deep}
            strokeWidth={LINE.inner}
          />
        )}
        {!notebook && (
          <path
            data-part="hinge"
            d={`M${f.l + 6.5} ${f.nearTop.y + 5}C${f.l + 5} ${-b.h * 0.6} ${f.l + 5} ${-b.h * 0.3} ${f.l + 6.5} -5`}
            {...inner}
            strokeWidth={LINE.fine}
            opacity={0.55}
          />
        )}
        <path
          data-part="highlight"
          d={`M${f.l + 17} ${f.nearTop.y + 7.5}C${f.l + b.w * 0.26} ${f.nearTop.y + 5.5} ${f.l + b.w * 0.34} ${f.nearTop.y + 4.8} ${f.l + b.w * 0.44} ${f.nearTop.y + 4.3}`}
          {...inner}
          stroke={C.cream}
          strokeWidth={4}
          opacity={0.9}
        />
        <path d={cover} {...inner} strokeWidth={LINE.inner + 0.4} />
      </g>
      {notebook && <Rings b={b} />}
      {notebook && (
        <g data-part="elastic">
          <path
            d={`M${f.r - 13} ${f.farTop.y + 0.5}C${f.r - 11} ${-b.h * 0.6} ${f.r - 11} ${-b.h * 0.4} ${f.r - 14} ${f.farBottom.y + 1.5}`}
            {...inner}
            strokeWidth={9}
          />
          <path
            d={`M${f.r - 13} ${f.farTop.y + 0.5}C${f.r - 11} ${-b.h * 0.6} ${f.r - 11} ${-b.h * 0.4} ${f.r - 14} ${f.farBottom.y + 1.5}`}
            {...inner}
            stroke={C.gold}
            strokeWidth={4.6}
          />
        </g>
      )}
      {b.kind === 'paperback' && (
        <g data-part="curled-corner" strokeLinejoin="round">
          <path
            d={`M${f.r - 27} ${f.farBottom.y + 5}C${f.r - 18} ${f.farBottom.y - 3} ${f.r - 7} ${f.farBottom.y - 13} ${f.r + 2} ${f.farBottom.y - 27}C${f.r - 9} ${f.farBottom.y - 25} ${f.r - 17} ${f.farBottom.y - 24} ${f.r - 21} ${f.farBottom.y - 21}C${f.r - 23} ${f.farBottom.y - 12} ${f.r - 24} ${f.farBottom.y - 4} ${f.r - 27} ${f.farBottom.y + 5}Z`}
            fill={C.cream}
            stroke={C.ink}
            strokeWidth={LINE.inner}
          />
          <path
            d={`M${f.r - 24} ${f.farBottom.y + 1}C${f.r - 20} ${f.farBottom.y - 9} ${f.r - 13} ${f.farBottom.y - 15} ${f.r - 4} ${f.farBottom.y - 19}`}
            {...inner}
            stroke={C.mist}
            strokeWidth={3}
          />
        </g>
      )}
      {metal && (
        <>
          <MetalCorner x={f.r - 3} y={f.farTop.y + 4} size={20} turn={0} />
          <MetalCorner x={f.r - 4} y={f.farBottom.y - 3} size={20} turn={1} />
        </>
      )}
      {b.kind === 'grimoire' && (
        <>
          <MetalCorner x={f.r - 1} y={f.farTop.y + 1} size={27} turn={0} ornate />
          <MetalCorner x={f.r - 2} y={f.farBottom.y} size={25} turn={1} ornate />
          <MetalCorner x={f.l + 3} y={f.nearTop.y + 1} size={24} turn={3} ornate />
          <MetalCorner x={f.l + 3} y={f.nearBottom.y - 1} size={23} turn={2} ornate />
        </>
      )}
      {children}
    </g>
  )
}

export const skinOf = (phase: Phase) => (phase === 5 ? C.deep : C.cover)
