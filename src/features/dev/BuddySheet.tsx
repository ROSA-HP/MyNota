import { useState, type CSSProperties, type ReactNode } from 'react'
import { Pencil } from '@/features/buddy/art/Extras'
import { Face, MOUTHS, type Look, type MouthShape } from '@/features/buddy/art/Face'
import { HAND_POSES, Hand } from '@/features/buddy/art/Hand'
import { Nota, STANDING, VIEW_BOX, type Stance } from '@/features/buddy/art/Nota'
import { NotaSide } from '@/features/buddy/art/NotaSide'
import { C, COVERS } from '@/features/buddy/art/palette'
import { PHASES, type Phase } from '@/features/buddy/art/phases'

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

/** A stance of its own for every phase, so the sheet also shows the posture of each age. */
const STANCES: Record<Phase, Stance> = {
  1: {
    ...STANDING,
    body: { x: 0, y: 0, lean: 5 },
    near: { x: -42, y: -26, pose: 'open', turn: -36, bend: -1 },
    far: { x: 43, y: -24, pose: 'open', turn: 34, bend: 1 },
    nearFoot: { x: -20, y: 0, flip: true, bend: 1 },
    farFoot: { x: 24, y: -3, turn: -14, bend: -1 },
    look: { mouth: 'grin', gaze: [0, -0.3], brow: 6, lid: 0 },
  },
  2: { ...STANDING, look: { mouth: 'smile', gaze: [0.5, 0], brow: 3 } },
  3: {
    ...STANDING,
    near: { x: -32, y: 30, pose: 'fist', turn: 150, bend: 1 },
    far: { x: 40, y: -30, pose: 'point', turn: 8, bend: 1 },
    look: { mouth: 'smirk', gaze: [0.5, -0.1], brow: 3, lid: 0.12 },
  },
  4: {
    ...STANDING,
    body: { x: 4, y: 0, lean: -1 },
    near: { x: -34, y: 30, pose: 'fist', turn: 186, bend: 1 },
    far: { x: 38, y: -24, pose: 'thumbsUp', turn: 6, bend: 1 },
    look: { mouth: 'smile', gaze: [0.4, 0.1], brow: 1, lid: 0.3 },
  },
  5: {
    ...STANDING,
    body: { x: 4, y: 0, lean: 0 },
    near: { x: -34, y: 26, pose: 'fist', turn: 160, bend: 1 },
    far: { x: 34, y: -38, pose: 'open', turn: 8, bend: 1 },
    look: { mouth: 'smirk', gaze: [0.4, 0], brow: 0, tilt: -10, lid: 0.16 },
  },
}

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
  const turnaround = (px: number) => (
    <>
      <Figure px={px} label="Front three-quarter">
        <Nota phase={3} />
      </Figure>
      <Figure px={px} label="Side">
        <NotaSide />
      </Figure>
      <Figure px={px} label="Back">
        <Nota phase={3} back />
      </Figure>
    </>
  )
  return (
    <>
      <Section title="Turnaround, 240 px and 80 px">
        {turnaround(240)}
        {turnaround(80)}
      </Section>
      {[240, 80].map((px) => (
        <Section key={px} title={`Five phases, ${px} px`}>
          {PHASES.map((p) => (
            <Figure key={p} px={px} label={`${p} · ${NAMES[p]}`}>
              <Nota phase={p} stance={STANCES[p]} />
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
              <Nota phase={p} stance={STANDING} />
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
  const [cover, setCover] = useState<keyof typeof COVERS>('green')
  const button = (on: boolean): CSSProperties => ({
    background: on ? '#121c1b' : '#ffffff',
    color: on ? '#ffffff' : '#121c1b',
  })
  return (
    <div dir="ltr" lang="en" style={{ ...GROUND.light, ...(COVERS[cover] as CSSProperties) }}>
      <header className="flex flex-wrap items-center gap-4 px-6 pt-6">
        <h1 className="text-2xl font-bold">Nota: model sheet (gate 1)</h1>
        <div role="group" aria-label="Cover colour" className="flex gap-2">
          {(['green', 'orange'] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={cover === c}
              onClick={() => setCover(c)}
              className="cursor-pointer rounded-full border-2 border-[#121c1b] px-3 py-1 text-sm font-semibold"
              style={button(cover === c)}
            >
              {c === 'green' ? 'MyNota green' : 'Orange, like your picture'}
            </button>
          ))}
        </div>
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
