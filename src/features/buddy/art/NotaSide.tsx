import { Ribbon, skinOf } from './Body'
import { Pencil } from './Extras'
import { place, solveLimb, type Pt } from './geometry'
import { Hand } from './Hand'
import { Limb } from './Nota'
import { C, LINE } from './palette'
import { BUILD } from './phases'
import { Shoe } from './Shoe'

const inner = {
  fill: 'none',
  stroke: C.ink,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const
const ANKLE = 28

/** NOTA, written down the spine with four strokes of the pen. */
const LETTERS =
  'M-5 6L-5-6L5 6L5-6M0 13C5 13 6 17 6 20C6 23 5 27 0 27C-5 27-6 23-6 20C-6 17-5 13 0 13ZM-6 33L6 33M0 33L0 45M-6 64L0 51L6 64M-3.6 59L3.6 59'

/**
 * Nota (phase 3) seen straight from the side, on the move: the spine faces us, the front cover
 * is only an edge, and eye, glasses and mouth stand out in profile.
 */
export function NotaSide() {
  const b = BUILD[3]
  const w = 46
  const h = b.h
  const hip = -(ANKLE * b.ends + b.leg)
  const lean = 5
  const at = (x: number, y: number) => place({ x, y }, 0, hip, lean)
  const skin = skinOf(3)
  const spine = `M${-w / 2 + 2} ${-h - 2}C${-w * 0.2} ${-h - 7} ${w * 0.2} ${-h - 7} ${w / 2 - 2} ${-h - 2}C${w / 2} ${-h * 0.7} ${w / 2} ${-h * 0.3} ${w / 2 - 2} -1C${w * 0.2} 5 ${-w * 0.2} 5 ${-w / 2 + 2} -1C${-w / 2} ${-h * 0.3} ${-w / 2} ${-h * 0.7} ${-w / 2 + 2} ${-h - 2}Z`
  const board = (x: number, bow: number) =>
    `M${x - 4} ${-h - 4}C${x - 3} ${-h - 7} ${x + 3} ${-h - 7} ${x + 4} ${-h - 4}C${x + 4 + bow} ${-h * 0.65} ${x + 4 + bow} ${-h * 0.35} ${x + 4} 0C${x + 3} 3 ${x - 3} 3 ${x - 4} 0C${x - 4 + bow} ${-h * 0.35} ${x - 4 + bow} ${-h * 0.65} ${x - 4} ${-h - 4}Z`
  const front = board(w / 2 + 3, 1.6)
  const rear = board(-w / 2 - 3, -1.6)
  const eyeY = -h * 0.63
  const band = (share: number) =>
    `M${-w / 2 - 1} ${-h * share}C${-w * 0.25} ${-h * share + 5} ${w * 0.25} ${-h * share + 5} ${w / 2 + 1} ${-h * share}`

  const shoulder = at(-9, -h * 0.42)
  const farShoulder = at(8, -h * 0.42)
  const reach = (s: Pt, x: number, y: number, bend: 1 | -1) =>
    solveLimb(s, { x: s.x + x, y: s.y + y }, b.arm, b.arm, bend).end
  const hand = reach(shoulder, -46, 26, -1)
  const farHand = reach(farShoulder, 52, 22, -1)
  const leg = b.leg * 0.72 + 6
  const nearAnkle = { x: 32, y: -ANKLE * b.ends - 4 }
  const farAnkle = { x: -34, y: -ANKLE * b.ends - 9 }

  return (
    <g data-part="nota-side">
      <ellipse
        data-part="contact-shadow"
        cx={0}
        cy={1}
        rx={58}
        ry={7}
        fill={C.ink}
        opacity={0.22}
      />
      <Limb
        name="far-arm"
        from={farShoulder}
        to={farHand}
        length={b.arm}
        width={b.limb}
        bend={-1}
      />
      <g transform={`translate(${farHand.x} ${farHand.y}) rotate(96) scale(${b.ends})`}>
        <Hand pose="fist" />
      </g>
      <Limb name="far-leg" from={at(-4, -6)} to={farAnkle} length={leg} width={b.limb} bend={-1} />
      <g transform={`translate(${farAnkle.x} ${farAnkle.y}) rotate(24) scale(${b.ends})`}>
        <Shoe />
      </g>
      <Limb name="near-leg" from={at(4, -6)} to={nearAnkle} length={leg} width={b.limb} bend={-1} />
      <g transform={`translate(${nearAnkle.x} ${nearAnkle.y}) rotate(-12) scale(${b.ends})`}>
        <Shoe />
      </g>
      <g data-part="body" transform={`translate(0 ${hip}) rotate(${lean})`}>
        <Ribbon x={-3} y={-h - 5} size={1.05} />
        {/* Glasses and eye of the far side peek out first. */}
        <ellipse
          cx={w / 2 + 14}
          cy={eyeY - 2}
          rx={9}
          ry={21}
          fill={C.cream}
          stroke={C.ink}
          strokeWidth={LINE.outer - 0.6}
        />
        <g
          data-part="outline"
          fill={C.ink}
          stroke={C.ink}
          strokeWidth={LINE.outer * 2}
          strokeLinejoin="round"
        >
          <path d={spine} />
          <path d={front} />
          <path d={rear} />
        </g>
        <path data-part="back-cover" d={rear} fill={C.deep} />
        <path data-part="front-cover" d={front} fill={skin} />
        <path d={front} {...inner} strokeWidth={LINE.inner} />
        <path d={rear} {...inner} strokeWidth={LINE.inner} />
        <g data-part="spine">
          <path d={spine} fill={skin} />
          <path
            d={`M${w * 0.2} ${-h - 5}C${w * 0.27} ${-h * 0.7} ${w * 0.27} ${-h * 0.3} ${w * 0.2} 3C${w * 0.35} 2.4 ${w / 2 - 4} 1 ${w / 2 - 2} -1C${w / 2} ${-h * 0.3} ${w / 2} ${-h * 0.7} ${w / 2 - 2} ${-h - 2}ZM${-w / 2 + 2} ${-h - 2}C${-w / 2} ${-h * 0.7} ${-w / 2} ${-h * 0.3} ${-w / 2 + 2} -1C${-w / 2 + 5} 1 ${-w * 0.36} 2 ${-w * 0.34} 2.4C${-w * 0.37} ${-h * 0.3} ${-w * 0.37} ${-h * 0.7} ${-w * 0.34} ${-h - 5}Z`}
            fill={C.ink}
            opacity={0.2}
          />
          <path
            d={`M${-w * 0.2} ${-h * 0.92}L${-w * 0.2} ${-h * 0.88}`}
            {...inner}
            stroke={C.cream}
            strokeWidth={4}
          />
          <path d={spine} {...inner} strokeWidth={LINE.inner} />
          {[0.84, 0.72, 0.2, 0.09].map((s) => (
            <g key={s}>
              <path d={band(s)} {...inner} strokeWidth={9.5} />
              <path d={band(s)} {...inner} stroke={C.gold} strokeWidth={4.4} />
            </g>
          ))}
          <path
            data-part="title"
            d={LETTERS}
            transform={`translate(4 ${-h * 0.575}) scale(0.54)`}
            {...inner}
            stroke={C.gold}
            strokeWidth={5}
          />
        </g>
        <g data-part="face-in-profile">
          <g data-part="eye" transform={`translate(${w / 2 + 11} ${eyeY})`}>
            <path d="M-4-24C8-25 15-14 15 1C15 16 8 25-4 24Z" fill={C.cream} />
            <path d="M5-10C11-12 14-5 14.4 2C14 9 11 14 6 12C0 9 0-7 5-10Z" fill={C.ink} />
            <circle cx={9} cy={-4} r={3} fill={C.cream} />
            <path
              d="M-4-24C8-25 15-14 15 1C15 16 8 25-4 24"
              {...inner}
              strokeWidth={LINE.outer - 0.6}
            />
          </g>
          <path
            data-part="brow"
            d={`M${w / 2 - 2} ${eyeY - 34}C${w / 2 + 6} ${eyeY - 42} ${w / 2 + 18} ${eyeY - 41} ${w / 2 + 24} ${eyeY - 33}`}
            {...inner}
            strokeWidth={6}
          />
          <ellipse cx={w / 2 + 5} cy={eyeY + 33} rx={4} ry={5} fill={C.coral} opacity={0.7} />
          <g data-part="mouth" transform={`translate(${w / 2 + 1} ${eyeY + 50})`}>
            <path
              d="M7-8C5 1-2 4-8-1M-11 0.5C-11-3-9-4.5-6-4"
              {...inner}
              strokeWidth={LINE.outer - 0.6}
            />
          </g>
          <g transform={`translate(${-w * 0.42} ${eyeY - 22}) rotate(12) scale(0.95)`}>
            <Pencil />
          </g>
          <g data-part="glasses" {...inner}>
            <path
              d={`M${w / 2 + 24} ${eyeY - 14}C${w / 2 + 4} ${eyeY - 15} ${w * 0.3} ${eyeY - 14} ${w * 0.1} ${eyeY - 12}C${w * 0.0} ${eyeY - 5} ${-w * 0.2} ${eyeY - 5} ${-w * 0.42} ${eyeY - 3}C${-w * 0.56} ${eyeY - 1} ${-w * 0.58} ${eyeY + 6} ${-w * 0.56} ${eyeY + 11}`}
              strokeWidth={7.6}
            />
            <path
              d={`M${w / 2 + 24} ${eyeY - 14}C${w / 2 + 4} ${eyeY - 15} ${w * 0.3} ${eyeY - 14} ${w * 0.1} ${eyeY - 12}C${w * 0.0} ${eyeY - 5} ${-w * 0.2} ${eyeY - 5} ${-w * 0.42} ${eyeY - 3}C${-w * 0.56} ${eyeY - 1} ${-w * 0.58} ${eyeY + 6} ${-w * 0.56} ${eyeY + 11}`}
              stroke={C.gold}
              strokeWidth={3}
            />
            <ellipse cx={w / 2 + 28} cy={eyeY} rx={6} ry={26} strokeWidth={7.6} />
            <ellipse cx={w / 2 + 28} cy={eyeY} rx={6} ry={26} stroke={C.gold} strokeWidth={3.2} />
          </g>
        </g>
      </g>
      <Limb name="near-arm" from={shoulder} to={hand} length={b.arm} width={b.limb} bend={-1} />
      <g transform={`translate(${hand.x} ${hand.y}) rotate(222) scale(${-b.ends} ${b.ends})`}>
        <Hand pose="fist" />
      </g>
    </g>
  )
}
