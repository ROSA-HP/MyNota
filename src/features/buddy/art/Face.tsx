import { useId } from 'react'
import { C, LINE } from './palette'

export const MOUTHS = [
  'smile',
  'grin',
  'laugh',
  'o',
  'whistle',
  'worried',
  'sad',
  'determined',
  'yawn',
  'tongueOut',
  'smirk',
  'talk',
] as const
export type MouthShape = (typeof MOUTHS)[number]

export interface Look {
  mouth: MouthShape
  /** 0 open … 1 closed, from above and from below. */
  lid?: number
  lower?: number
  /** Closed eyes as an arc: happy (up) or asleep (down). */
  closed?: 'happy' | 'sleep'
  /** Brows: up (+) or down (−) in px, and tilt: worried (+) or cross (−) in degrees. */
  brow?: number
  tilt?: number
  /** Where the pupils look, −1 … 1. */
  gaze?: [x: number, y: number]
}

const line = {
  fill: 'none',
  stroke: C.ink,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

/** Mouth with an inside: dark, with teeth and tongue cut to its shape. */
function OpenMouth({ d, teeth, tongue }: { d: string; teeth?: string; tongue?: string }) {
  const id = useId()
  return (
    <>
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
      <path d={d} fill={C.ink} />
      <g clipPath={`url(#${id})`}>
        {tongue && <path data-part="tongue" d={tongue} fill={C.coral} />}
        {teeth && (
          <path data-part="teeth" d={teeth} fill={C.cream} stroke={C.ink} strokeWidth={LINE.fine} />
        )}
      </g>
      <path d={d} {...line} strokeWidth={LINE.outer} />
    </>
  )
}

export function Mouth({ shape }: { shape: MouthShape }) {
  switch (shape) {
    case 'smile':
      return (
        <>
          <path d="M-17-5C-11 9 10 10 18-7" {...line} strokeWidth={LINE.outer} />
          <path
            d="M-20.5-4C-19-7-16-8-13.5-7M14.5-9C17-10.5 20.5-9.5 21.5-7"
            {...line}
            strokeWidth={LINE.inner}
          />
        </>
      )
    case 'grin':
      return (
        <>
          <path d="M-20-8C-8-3 9-4 21-11C21 7 10 14-1 13.5C-12 13-20 5-20-8Z" fill={C.cream} />
          <path
            d="M-18.5 1C-7 6 9 5 19.5-1M-10-5L-9 11M0-4.6L0.5 13.4M10-6L10 10.5"
            {...line}
            strokeWidth={LINE.fine}
          />
          <path
            d="M-20-8C-8-3 9-4 21-11C21 7 10 14-1 13.5C-12 13-20 5-20-8Z"
            {...line}
            strokeWidth={LINE.outer}
          />
        </>
      )
    case 'laugh':
      return (
        <OpenMouth
          d="M-21-11C-8-6 9-7 22-14C25 7 14 23 0 23C-14 23-23 8-21-11Z"
          teeth="M-24-16L25-19L23-6C10-0.5-9 0-22-4Z"
          tongue="M-14 24C-15 13-6 9 0 12.5C6 7.5 16 11 15 24Z"
        />
      )
    case 'o':
      return (
        <OpenMouth
          d="M0-10C7-10 10-4 9.6 2C9 9 5 12 0 12C-6 12-10 8-9.6 1C-9-6-6-10 0-10Z"
          tongue="M-8 13C-7 5 6 5 8 13Z"
        />
      )
    case 'whistle':
      return (
        <>
          <path
            d="M7-9C15-9 18-3 17 2.5C16 8 12 10 7 9.5C1 9-2 5-1.4-0.5C-0.8-6 2-9 7-9Z"
            fill={C.coral}
            stroke={C.ink}
            strokeWidth={LINE.inner}
          />
          <ellipse cx={8.4} cy={0.6} rx={3.8} ry={4.8} fill={C.ink} />
          <path d="M-7-7C-10-3-10 3-7 7M22-7C24-3 24 2 22 6" {...line} strokeWidth={LINE.inner} />
        </>
      )
    case 'worried':
      return (
        <path
          d="M-17 3C-13-6-8-6-4 0C0 6 4 6 8 0C11-5 15-5 18 1"
          {...line}
          strokeWidth={LINE.outer}
        />
      )
    case 'sad':
      return (
        <>
          <path d="M-15 8C-9-7 9-8 16 6" {...line} strokeWidth={LINE.outer} />
          <path d="M-5 11C-1 9 3 9 6 10.5" {...line} strokeWidth={LINE.inner} />
        </>
      )
    case 'determined':
      return (
        <>
          <path d="M-17 3C-8-2 7-3 18-6" {...line} strokeWidth={LINE.outer} />
          <path
            d="M-19-2C-19 2-18 5-15.5 7M16-10C19-9 20-5 19.5-2M-6 8C-2 6.4 4 6 8 6.4"
            {...line}
            strokeWidth={LINE.inner}
          />
        </>
      )
    case 'yawn':
      return (
        <OpenMouth
          d="M0-17C11-17 16-7 15.5 4C15 17 9 24 0 24C-10 24-16 16-15.5 3C-15-8-10-17 0-17Z"
          teeth="M-14-20L14-20L11-9C4-7-4-7-11-9Z"
          tongue="M-13 26C-12 12-5 9 0 12C5 9 13 12 13 26Z"
        />
      )
    case 'tongueOut':
      return (
        <>
          <path
            d="M-1 4C-2 14 0 22 7 22C14 21.5 15 13 13 1Z"
            fill={C.coral}
            stroke={C.ink}
            strokeWidth={LINE.inner}
            strokeLinejoin="round"
          />
          <path d="M6.5 5L7.5 14" {...line} strokeWidth={LINE.fine} />
          <path d="M-18-6C-12 8 10 9 19-8" {...line} strokeWidth={LINE.outer} />
          <path
            d="M-21-5C-19.5-8-17-9-14.5-8M15.5-10C18-11.5 21.5-10.5 22.5-8"
            {...line}
            strokeWidth={LINE.inner}
          />
        </>
      )
    case 'smirk':
      return (
        <>
          <path d="M-11 4C-2 8 11 4 18-7" {...line} strokeWidth={LINE.outer} />
          <path d="M14-9.5C17-11 20.5-9.5 21.5-6.5" {...line} strokeWidth={LINE.inner} />
        </>
      )
    case 'talk':
      return (
        <OpenMouth
          d="M-14-6C-6-9 7-10 15-8C17 2 9 11 0 11C-9 11-16 3-14-6Z"
          teeth="M-16-12L17-14L15-4.5C5-3-5-2.5-14-3Z"
          tongue="M-10 13C-9 4 8 3 10 13Z"
        />
      )
  }
}

export interface EyeSpec {
  x: number
  y: number
  rx: number
  ry: number
}
/** The eye on the spine side is nearer to us, so it is larger. */
export const EYES: [near: EyeSpec, far: EyeSpec] = [
  { x: -19, y: 0, rx: 17.5, ry: 25 },
  { x: 18, y: -2, rx: 15, ry: 23 },
]

/** The upper lid closed by `lid` 0…1; the lower one is pushed up by `lower`. */
export function lidPath({ rx, ry }: EyeSpec, lid: number) {
  const y = -ry + 2 * ry * lid
  return `M${-rx - 3} ${-ry - 4}H${rx + 3}V${y}C${rx * 0.4} ${y + ry * 0.14} ${-rx * 0.4} ${y + ry * 0.14} ${-rx - 3} ${y}Z`
}
export function lowerLidPath({ rx, ry }: EyeSpec, lower: number) {
  const y = ry - 2 * ry * lower
  return `M${-rx - 3} ${ry + 4}H${rx + 3}V${y}C${rx * 0.4} ${y - ry * 0.2} ${-rx * 0.4} ${y - ry * 0.2} ${-rx - 3} ${y}Z`
}
export const pupilAt = ({ rx, ry }: EyeSpec, gx: number, gy: number) =>
  `translate(${gx * rx * 0.42} ${gy * ry * 0.4 + ry * 0.08})`

/** Where the brows sit when they are relaxed, [near, far]. */
export const BROWS = [
  { x: -21, y: -33, flip: -1 },
  { x: 20, y: -34, flip: 1 },
] as const
export const browAt = (i: 0 | 1, up: number, tilt: number) => {
  const { x, y, flip } = BROWS[i]
  return `translate(${x} ${y - up}) rotate(${tilt * flip}) scale(${flip} 1)`
}

export function Eye({ x, y, rx, ry, look, skin }: EyeSpec & { look: Look; skin: string }) {
  const id = useId()
  const [gx, gy] = look.gaze ?? [0.3, 0.1]
  const lid = look.lid ?? 0.06
  const lower = look.lower ?? 0
  const shape = `M0${-ry}C${rx * 0.72} ${-ry} ${rx} ${-ry * 0.45} ${rx} ${ry * 0.1}C${rx} ${ry * 0.65} ${rx * 0.6} ${ry} 0 ${ry}C${-rx * 0.62} ${ry} ${-rx} ${ry * 0.62} ${-rx} ${ry * 0.05}C${-rx} ${-ry * 0.5} ${-rx * 0.7} ${-ry} 0 ${-ry}Z`
  if (look.closed) {
    const up = look.closed === 'happy' ? -1 : 1
    return (
      <g data-part="eye" transform={`translate(${x} ${y + 3})`}>
        <path
          d={`M${-rx * 0.85} ${-5 * up}C${-rx * 0.45} ${9 * up} ${rx * 0.45} ${9 * up} ${rx * 0.85} ${-5 * up}`}
          {...line}
          strokeWidth={LINE.outer + 1}
        />
        {up === 1 && (
          <path
            d={`M${-rx * 0.5} 4L${-rx * 0.62} 9M0 6.5L0 11.5M${rx * 0.5} 4L${rx * 0.62} 9`}
            {...line}
            strokeWidth={LINE.inner}
          />
        )}
      </g>
    )
  }
  const eye = { x, y, rx, ry }
  return (
    <g data-part="eye" transform={`translate(${x} ${y})`}>
      <clipPath id={id}>
        <path d={shape} />
      </clipPath>
      <path data-part="white" d={shape} fill={C.cream} />
      <g clipPath={`url(#${id})`}>
        <path
          d={`M${-rx} ${-ry}H${rx}V${-ry * 0.55}C${rx * 0.4} ${-ry * 0.82} ${-rx * 0.4} ${-ry * 0.82} ${-rx} ${-ry * 0.5}Z`}
          fill={C.mist}
        />
        <g data-part="pupil" transform={pupilAt(eye, gx, gy)}>
          <ellipse rx={rx * 0.56} ry={ry * 0.6} fill={C.ink} />
          <path
            data-part="iris"
            d={`M${-rx * 0.34} ${ry * 0.26}C${-rx * 0.1} ${ry * 0.5} ${rx * 0.2} ${ry * 0.48} ${rx * 0.36} ${ry * 0.2}`}
            {...line}
            stroke={C.cover}
            strokeWidth={2.6}
          />
          <ellipse
            data-part="catchlight"
            cx={rx * 0.16}
            cy={-ry * 0.24}
            rx={rx * 0.2}
            ry={ry * 0.17}
            fill={C.cream}
          />
          <circle cx={-rx * 0.2} cy={ry * 0.1} r={1.9} fill={C.cream} />
        </g>
        {lid > 0 && (
          <path
            data-part="lid"
            d={lidPath(eye, lid)}
            fill={skin}
            stroke={C.ink}
            strokeWidth={LINE.inner}
          />
        )}
        {lower > 0 && (
          <path
            data-part="lower-lid"
            d={lowerLidPath(eye, lower)}
            fill={skin}
            stroke={C.ink}
            strokeWidth={LINE.inner}
          />
        )}
      </g>
      <path d={shape} {...line} strokeWidth={LINE.outer - 0.6} />
    </g>
  )
}

function Brow({ i, look }: { i: 0 | 1; look: Look }) {
  return (
    <path
      data-part="brow"
      transform={browAt(i, look.brow ?? 0, look.tilt ?? 0)}
      d="M-11 3.5C-7-4 4-7 11-2C12.5-0.5 12 2 9.5 1.8C2-1.5-4 0-8.5 5.5C-10.5 7-12 5.5-11 3.5Z"
      fill={C.ink}
    />
  )
}

/** The whole face, centred between the eyes. `skin` is the cover behind it (for the lids). */
export function Face({ look, skin }: { look: Look; skin: string }) {
  const [near, far] = EYES
  const puff = ['smile', 'grin', 'laugh', 'smirk', 'tongueOut'].includes(look.mouth)
  return (
    <g data-part="face">
      <g data-part="cheeks" fill={C.coral} opacity={puff ? 0.75 : 0.5}>
        <ellipse cx={-35} cy={27} rx={8.5} ry={5.5} />
        <ellipse cx={34} cy={24} rx={7} ry={5.2} />
      </g>
      <Eye {...near} look={look} skin={skin} />
      <Eye {...far} look={look} skin={skin} />
      <Brow i={0} look={look} />
      <Brow i={1} look={look} />
      <g data-part="mouth" transform="translate(1 42)">
        <Mouth shape={look.mouth} />
      </g>
    </g>
  )
}

const RIGGED: Look = { mouth: 'smile', lid: 0.06, lower: 0.01 }

/**
 * The same face with every drawing in it at once: eyes open, happy and asleep, and all mouths.
 * The painter shows one of each and moves lids, pupils and brows.
 */
export function RiggedFace({ skin }: { skin: string }) {
  return (
    <>
      <g data-part="cheeks" fill={C.coral} opacity={0.65}>
        <ellipse cx={-35} cy={27} rx={8.5} ry={5.5} />
        <ellipse cx={34} cy={24} rx={7} ry={5.2} />
      </g>
      {EYES.map((eye, i) => (
        <g key={i} data-rig={`eye-${i}`}>
          <g data-rig={`open-${i}`}>
            <Eye {...eye} x={0} y={0} look={RIGGED} skin={skin} />
          </g>
          <g data-rig={`happy-${i}`} display="none">
            <Eye {...eye} x={0} y={0} look={{ mouth: 'smile', closed: 'happy' }} skin={skin} />
          </g>
          <g data-rig={`sleep-${i}`} display="none">
            <Eye {...eye} x={0} y={0} look={{ mouth: 'smile', closed: 'sleep' }} skin={skin} />
          </g>
        </g>
      ))}
      <g data-rig="brow-0">
        <Brow i={0} look={RIGGED} />
      </g>
      <g data-rig="brow-1">
        <Brow i={1} look={RIGGED} />
      </g>
      <g data-part="mouth" data-rig="mouth" transform="translate(1 42)">
        {MOUTHS.map((m) => (
          <g key={m} data-rig={`mouth-${m}`} display="none">
            <Mouth shape={m} />
          </g>
        ))}
      </g>
    </>
  )
}
