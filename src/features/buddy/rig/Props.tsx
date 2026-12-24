import { C, LINE } from '../art/palette'
import { BUILD, frame, type Phase } from '../art/phases'
import { hipHeight } from './pose'

const ink = { stroke: C.ink, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

/** Height of the seat of Nota's chair. */
export const seatHeight = (phase: Phase) => hipHeight(phase) * 0.64

/** A small wooden chair that fits the book. The ground is y = 0. */
export function Chair({ phase }: { phase: Phase }) {
  const f = frame(BUILD[phase])
  const y = -seatHeight(phase)
  // Its back leans out behind the spine, so that it is seen; the knees stick out in front.
  const l = f.l - f.D - 12
  const r = f.r - 8
  const legs = `M${l + 12} ${y + 6}L${l + 4} -3M${r - 10} ${y + 6}L${r - 2} -3M${l + 34} ${y - 4}L${l + 30} -9M${r - 26} ${y - 4}L${r - 22} -9`
  const posts = `M${l + 8} ${y}C${l + 2} ${y - 34} ${l - 4} ${y - 62} ${l - 16} ${y - 96}M${l + 32} ${y - 8}C${l + 26} ${y - 44} ${l + 20} ${y - 72} ${l + 10} ${y - 106}`
  const rails = `M${l - 12} ${y - 82}C${l - 5} ${y - 91} ${l + 3} ${y - 94} ${l + 13} ${y - 93}M${l - 3} ${y - 54}C${l + 4} ${y - 62} ${l + 12} ${y - 65} ${l + 21} ${y - 64}`
  const seat = `M${l} ${y + 2}C${l + 14} ${y - 12} ${r - 30} ${y - 14} ${r - 6} ${y - 9}C${r + 3} ${y - 6} ${r + 3} ${y + 6} ${r - 4} ${y + 8}C${r - 40} ${y + 13} ${l + 20} ${y + 13} ${l + 2} ${y + 9}C${l - 3} ${y + 8} ${l - 3} ${y + 5} ${l} ${y + 2}Z`
  return (
    <g data-part="chair" fill="none" {...ink}>
      <path d={posts} strokeWidth={13} />
      <path d={rails} strokeWidth={13} />
      <path d={rails} stroke={C.gold} strokeWidth={6} />
      <path d={posts} stroke={C.gold} strokeWidth={6} />
      <path d={legs} strokeWidth={13} />
      <path d={legs} stroke={C.gold} strokeWidth={6} />
      <path d={seat} fill={C.gold} strokeWidth={LINE.outer} />
      <path
        d={`M${l} ${y + 4}C${l + 20} ${y + 9} ${r - 40} ${y + 9} ${r - 1} ${y + 2}C${r} ${y + 5} ${r - 1} ${y + 7} ${r - 4} ${y + 8}C${r - 40} ${y + 13} ${l + 20} ${y + 13} ${l + 2} ${y + 9}Z`}
        fill={C.ink}
        stroke="none"
        opacity={0.2}
      />
    </g>
  )
}

/** A tiny wrist watch, on the cuff. */
export function Watch() {
  return (
    <g data-part="watch" {...ink} transform="translate(0 7)">
      <path d="M-9-1C-4 2 4 2 9-1" fill="none" strokeWidth={9} />
      <path d="M-9-1C-4 2 4 2 9-1" fill="none" stroke={C.coral} strokeWidth={4.6} />
      <circle r={8} cy={0.5} fill={C.gold} strokeWidth={LINE.inner} />
      <circle r={5} cy={0.5} fill={C.cream} strokeWidth={1.4} />
      <path d="M0 0.5L0-2.6M0 0.5L2.4 1.6" fill="none" strokeWidth={1.6} />
    </g>
  )
}

/** The little book Nota reads: open, its cover towards us. The middle of the spine is the origin. */
export function TinyBook() {
  return (
    <g data-part="tiny-book" {...ink}>
      <path
        d="M0-18C-9-24-20-25-30-22L-30 14C-20 11-9 12 0 18C9 12 20 11 30 14L30-22C20-25 9-24 0-18Z"
        fill={C.cream}
        strokeWidth={LINE.outer}
      />
      <path
        d="M0-14C-9-20-20-21-32-18L-32 17C-20 14-9 15 0 21C9 15 20 14 32 17L32-18C20-21 9-20 0-14Z"
        fill={C.coral}
        strokeWidth={LINE.outer}
      />
      <path d="M0-14L0 21" fill="none" strokeWidth={LINE.inner} />
      <path
        d="M15-9C17-4 19-3 24-2C20 0 18 2 19 7C15 4 13 4 9 6C11 2 10 0 7-3C12-3 14-5 15-9Z"
        fill={C.gold}
        strokeWidth={LINE.fine}
      />
      <path
        d="M-26-10C-21-11.500-16-11.500-10-9.500M-26-3C-21-4.500-16-4.500-12-3"
        fill="none"
        stroke={C.cream}
        strokeWidth={2.4}
      />
    </g>
  )
}

/** A wand for soap bubbles; the hand holds it at the origin, the ring is on top. */
export function Wand() {
  return (
    <g data-part="wand" fill="none" {...ink}>
      <path d="M0 8L0-20" strokeWidth={8} />
      <circle cy={-30} r={10} strokeWidth={8} />
      <path d="M0 8L0-20" stroke={C.coral} strokeWidth={3.6} />
      <circle cy={-30} r={10} stroke={C.coral} strokeWidth={3.6} />
    </g>
  )
}

/** Rays of light behind Nota while it grows. */
export function Glow() {
  const ray = (n: number, r0: number, r1: number) =>
    `${Array.from({ length: n * 2 }, (_, i) => {
      const a = (i / (n * 2)) * Math.PI * 2
      const r = i % 2 ? r0 : r1
      return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`
    }).join('')}Z`
  return (
    <>
      <path d={ray(14, 96, 160)} fill={C.gold} strokeLinejoin="round" />
      <path d={ray(14, 78, 126)} fill={C.cream} strokeLinejoin="round" />
    </>
  )
}
