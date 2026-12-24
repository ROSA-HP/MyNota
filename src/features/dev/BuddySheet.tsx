import type { ReactNode } from 'react'
import { Pencil } from '@/features/buddy/art/Extras'
import { Face, MOUTHS, type Look, type MouthShape } from '@/features/buddy/art/Face'
import { HAND_POSES, Hand } from '@/features/buddy/art/Hand'
import { C } from '@/features/buddy/art/palette'
import { PHASES, type Phase } from '@/features/buddy/art/phases'
import { restPose, type Pose } from '@/features/buddy/rig/pose'
import { Puppet } from '@/features/buddy/rig/Puppet'

/**
 * Development only: Nota's model sheet (gate 1). The artwork alone, nothing moves yet.
 * Written left to right in English whatever the app's language, like the other dev pages.
 */

const NAMES: Record<Phase, string> = {
  1: 'Pocket notebook',
  2: 'Paperback',
  3: 'Hardcover',
  4: 'Thick tome',
  5: 'Grimoire',
}

/** The face that goes with each mouth. */
const LOOKS: Record<MouthShape, Omit<Look, 'mouth'>> = {
  smile: { brow: 2, gaze: [0.3, 0] },
  grin: { brow: 4, lower: 0.12, gaze: [0.2, 0] },
  laugh: { closed: 'happy', brow: 7 },
  o: { brow: 9, lid: 0, gaze: [0, 0] },
  whistle: { brow: 5, lid: 0.22, gaze: [0.9, -0.5] },
  worried: { brow: 3, tilt: 18, gaze: [-0.6, 0.5] },
  sad: { brow: 0, tilt: 22, lid: 0.26, gaze: [0, 0.8] },
  determined: { brow: -4, tilt: -20, lid: 0.18, lower: 0.12, gaze: [0.3, 0] },
  yawn: { closed: 'sleep', brow: 5, tilt: 8 },
  tongueOut: { brow: 4, lid: 0.12, gaze: [0.5, 0.3] },
  smirk: { brow: 3, tilt: -8, lid: 0.34, gaze: [0.8, 0] },
  talk: { brow: 4, gaze: [0.2, 0.1] },
}

/** The drawing's box: the ground is y = 0 and the middle of the feet x = 0. */
const VIEW_BOX = '-150 -266 300 286'

const posed = (phase: Phase, change: (p: Pose) => void): Pose => {
  const p = restPose(phase)
  change(p)
  return p
}
const waving = (p: Pose) => {
  Object.assign(p.b, { x: 41, y: -33, turn: 14, bend: 1 })
  p.hb = 'wave'
}
/** A stance of its own for every phase, so the sheet also shows the posture of each age. */
const STANCES: Record<Phase, Pose> = {
  1: posed(1, (p) => {
    p.body.lean = 5
    Object.assign(p.a, { x: -42, y: -26, turn: -36, bend: -1 })
    Object.assign(p.b, { x: 43, y: -24, turn: 34, bend: 1 })
    p.ha = p.hb = 'open'
    Object.assign(p.fb, { y: -3, turn: -14 })
    p.mouth = 'grin'
    Object.assign(p.face, { gx: 0, gy: -0.3, brow: 6, lid: 0 })
  }),
  2: posed(2, (p) => {
    waving(p)
    Object.assign(p.face, { gx: 0.5, gy: 0, brow: 3 })
  }),
  3: posed(3, (p) => {
    Object.assign(p.a, { x: -32, y: 30, turn: 150 })
    Object.assign(p.b, { x: 40, y: -30, turn: 8, bend: 1 })
    p.hb = 'point'
    p.mouth = 'smirk'
    Object.assign(p.face, { gx: 0.5, gy: -0.1, brow: 3, lid: 0.12 })
  }),
  4: posed(4, (p) => {
    Object.assign(p.body, { x: 4, lean: -1 })
    Object.assign(p.a, { x: -34, y: 30, turn: 186 })
    Object.assign(p.b, { x: 38, y: -24, turn: 6, bend: 1 })
    p.hb = 'thumbsUp'
    Object.assign(p.face, { gx: 0.4, gy: 0.1, brow: 1, lid: 0.3 })
  }),
  5: posed(5, (p) => {
    Object.assign(p.body, { x: 4, lean: 0 })
    Object.assign(p.a, { x: -34, y: 26, turn: 160 })
    Object.assign(p.b, { x: 34, y: -38, turn: 8, bend: 1 })
    p.hb = 'open'
    p.mouth = 'smirk'
    Object.assign(p.face, { gx: 0.4, gy: 0, brow: 0, tilt: -10, lid: 0.16 })
  }),
}
/** Turned round step by step: the same drawing, seen from every side. */
const TURNS: Array<[yaw: number, label: string]> = [
  [35, 'Front three-quarter'],
  [0, 'Front'],
  [62, 'Turning'],
  [90, 'Side'],
  [145, 'Back'],
  [180, 'Straight back'],
  [270, 'Open side'],
  [-35, 'Facing left'],
]
const TURNED = Object.fromEntries(
  PHASES.map((phase) => [
    phase,
    TURNS.map(([yaw]) =>
      posed(phase, (p) => {
        if (yaw === 35) waving(p)
        p.yaw = yaw
        p.orbit = 1
        p.body.lean = yaw < 0 ? 3 : -3
      }),
    ),
  ]),
) as Record<Phase, Pose[]>

function Figure({
  px,
  label,
  box = VIEW_BOX,
  children,
}: {
  px: number
  label: string
  box?: string
  children: ReactNode
}) {
  const [, , w = 1, h = 1] = box.split(' ').map(Number)
  return (
    <figure className="m-0 flex flex-col items-center gap-1">
      <svg viewBox={box} height={px} width={(px * w) / h} role="img" aria-label={label}>
        {children}
      </svg>
      <figcaption className="text-xs font-semibold opacity-70">{label}</figcaption>
    </figure>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-5">{children}</div>
    </section>
  )
}

const FACE_BOX = '-52 -52 104 128'
const HAND_BOX = '-42 -58 84 70'

function Sheet() {
  const turnaround = (px: number, phase: Phase) =>
    TURNS.map(([yaw, label], i) => (
      <Figure key={yaw} px={px} label={label}>
        <Puppet phase={phase} pose={TURNED[phase][i]} />
      </Figure>
    ))
  return (
    <>
      <Section title="Turnaround, 240 px">{turnaround(240, 3)}</Section>
      {PHASES.map((p) => (
        <Section key={p} title={`Turnaround of phase ${p}, 120 px`}>
          {turnaround(120, p)}
        </Section>
      ))}
      {[240, 80].map((px) => (
        <Section key={px} title={`Five phases, ${px} px`}>
          {PHASES.map((p) => (
            <Figure key={p} px={px} label={`${p} · ${NAMES[p]}`}>
              <Puppet phase={p} pose={STANCES[p]} />
            </Figure>
          ))}
        </Section>
      ))}
      <Section title={`Mouths (${MOUTHS.length}), each with the eyes and brows that go with it`}>
        {MOUTHS.map((m) => (
          <Figure key={m} px={130} label={m} box={FACE_BOX}>
            <rect
              x={-50}
              y={-50}
              width={100}
              height={124}
              rx={14}
              fill={C.cover}
              stroke={C.ink}
              strokeWidth={4}
            />
            <Face look={{ mouth: m, ...LOOKS[m] }} skin={C.cover} />
          </Figure>
        ))}
      </Section>
      <Section title={`Hands (${HAND_POSES.length})`}>
        {HAND_POSES.map((p) => (
          <Figure key={p} px={120} label={p} box={HAND_BOX}>
            <Hand
              pose={p}
              held={
                p === 'hold' ? (
                  <g transform="translate(2 -20) rotate(-34) scale(0.95)">
                    <Pencil />
                  </g>
                ) : undefined
              }
            />
          </Figure>
        ))}
      </Section>
      <Section title="Outline only: every phase has its own shape">
        <div style={{ filter: 'brightness(0) opacity(0.8)' }} className="flex flex-wrap gap-6">
          {PHASES.map((p) => (
            <svg key={p} viewBox={VIEW_BOX} height={110} width={108} aria-hidden>
              <Puppet phase={p} pose={TURNED[p][0]} />
            </svg>
          ))}
        </div>
      </Section>
    </>
  )
}

const GROUND = {
  light: { background: '#fbf7ee', color: '#121c1b' },
  dark: { background: '#1a1d25', color: '#f3f1ec' },
} as const

export function BuddySheet() {
  return (
    <div dir="ltr" lang="en" style={GROUND.light}>
      <header className="flex flex-wrap items-center gap-4 px-6 pt-6">
        <h1 className="text-2xl font-bold">Nota: model sheet</h1>
        <ul className="m-0 flex list-none gap-1.5 p-0" aria-label="The seven colours">
          {Object.entries(C).map(([name, color]) => (
            <li
              key={name}
              title={name}
              className="size-6 rounded-full border-2 border-[#121c1b]"
              style={{ background: color }}
            />
          ))}
        </ul>
      </header>
      {(['light', 'dark'] as const).map((g) => (
        <div key={g} id={g} className="px-6 pb-10" style={GROUND[g]}>
          <Sheet />
        </div>
      ))}
    </div>
  )
}
