import type { ReactNode } from 'react'
import { C, LINE } from './palette'

export const HAND_POSES = ['open', 'wave', 'point', 'thumbsUp', 'fist', 'hold'] as const
export type HandPose = (typeof HAND_POSES)[number]

/** A finger or the ball of the hand: a fat rounded stroke along a curve. */
type Fat = [d: string, width: number]
interface Glove {
  /** Behind a held thing (or everything, when nothing is held). */
  back: Fat[]
  /** In front of a held thing. */
  front?: Fat[]
  creases: string
}

// Wrist at (0, 0), fingers up, thumb on the left: a right glove seen from its back.
const GLOVES: Record<HandPose, Glove> = {
  open: {
    back: [
      ['M-3-15C-1-18 3-18 5-15', 25],
      ['M-8-20C-11-28-13-34-14-39', 11.5],
      ['M1-23C1-31 2-38 2-44', 12],
      ['M10-20C13-27 16-32 18-37', 11],
      ['M-9-11C-17-12-23-16-27-21', 11.5],
    ],
    creases: 'M-3.5-25L-3.8-29M6-25L7-28.5M-13-15.5L-15.5-16.5M-2-13L-2.6-8.5M4-13L4.2-8.5',
  },
  wave: {
    back: [
      ['M-3-15C-1-18 3-18 5-15', 25],
      ['M-8-20C-14-26-17-31-18-38', 11.5],
      ['M1-23C-1-31 0-38 4-45', 12],
      ['M10-20C15-25 20-28 26-31', 11],
      ['M-9-11C-17-9-24-11-29-17', 11.5],
    ],
    creases: 'M-5-25L-6-28.5M7-25L9.5-27.8M-13-15L-16-15.4M-2-13L-2.6-8.5M4-13L4.2-8.5',
  },
  point: {
    back: [
      ['M-1-14C1-17 5-17 7-14', 26],
      ['M-7-20C-8-30-8-39-7-47', 12],
      ['M3-25C5-28 8-27 8-21', 11],
      ['M12-19C16-21 17-17 16-13', 10],
    ],
    front: [['M-12-6C-9-13-3-15 5-15', 10]],
    creases: 'M-1.6-24L-1.8-28.500M10.5-22L11-26',
  },
  thumbsUp: {
    back: [
      ['M-2-15C0-17 3-17 5-15', 27],
      ['M-9-19C-13-28-11-36-7-43', 13],
      ['M-3-24L11-23', 10.5],
      ['M-3-15.5L13-15', 10.5],
      ['M-3-7.5L10-7', 9.5],
    ],
    creases: 'M-3-19.8L14-19M-3-11.2L14.5-10.8M-4-27C-6.5-23-7-19-6-15',
  },
  fist: {
    back: [
      ['M-2-14C0-17 4-17 6-14', 27],
      ['M-8-24L-8-18', 12.5],
      ['M2.5-27.500L2.5-20', 12.5],
      ['M12.5-23L13-16', 11.5],
    ],
    front: [['M-13-7C-9-14-2-16 7-15', 10.5]],
    creases: 'M-2.8-24.500L-2.6-28.800M7.8-24L8.3-28',
  },
  hold: {
    back: [
      ['M-3-13C-1-15 3-15 5-13', 25],
      ['M-11-13C-17-19-16-26-9-29', 11.5],
    ],
    front: [
      ['M13-25C8-30 1-30-3-27', 10],
      ['M15-17C9-22 1-22-4-19', 10.5],
      ['M12-9C7-13 0-13-4-11', 9.5],
    ],
    creases: 'M13.5-21.5C8-26 1-25.6-3-23M13-13C8-17 1-17-3.5-15',
  },
}

const CUFF: Fat = ['M-9.5-1C-4 2.6 4 2.6 9.5-1', 10]

function Fats({
  parts,
  color,
  grow = 0,
  x = 0,
  y = 0,
}: {
  parts: Fat[]
  color: string
  grow?: number
  x?: number
  y?: number
}) {
  return (
    <g stroke={color} transform={x || y ? `translate(${x} ${y})` : undefined}>
      {parts.map(([d, w]) => (
        <path key={d} d={d} strokeWidth={w + grow} />
      ))}
    </g>
  )
}

/** Outline, shade and light of one bundle of fingers. Drawn together, so they read as one glove. */
function Bundle({ parts }: { parts: Fat[] }) {
  return (
    <>
      <Fats parts={parts} color={C.ink} grow={LINE.outer * 1.6} />
      <Fats parts={parts} color={C.mist} />
      <Fats parts={parts} color={C.cream} grow={-3} x={-0.9} y={-1.1} />
    </>
  )
}

/** A white cartoon glove with a rolled cuff. The wrist is the origin. */
export function Hand({ pose, held }: { pose: HandPose; held?: ReactNode }) {
  const g = GLOVES[pose]
  return (
    <g data-part={`glove-${pose}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g data-part="palm">
        <Bundle parts={g.back} />
      </g>
      {held && <g data-part="held">{held}</g>}
      {g.front && (
        <g data-part="fingers">
          <Bundle parts={g.front} />
        </g>
      )}
      <path data-part="creases" d={g.creases} stroke={C.ink} strokeWidth={LINE.fine} />
      <g data-part="cuff">
        <Bundle parts={[CUFF]} />
        <path d="M-3.5 1.6L-3.8-1.8M4 1.4L4.4-2" stroke={C.ink} strokeWidth={LINE.fine} />
      </g>
    </g>
  )
}
