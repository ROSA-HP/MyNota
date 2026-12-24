import { useLayoutEffect, useRef } from 'react'
import { bookParts, skinOf } from '../art/book'
import { cape, ribbon, scarf, tassel } from '../art/cloth'
import { ART_VIEW } from '../art/book'
import {
  Emblem,
  FLOATING,
  Glasses,
  GradCap,
  Letter,
  Pencil,
  Sprout,
  StarClasp,
} from '../art/Extras'
import { RiggedFace } from '../art/Face'
import { HAND_POSES, Hand } from '../art/Hand'
import { C, LINE } from '../art/palette'
import type { Phase } from '../art/phases'
import { attributes, Parts, type Shape } from '../art/shapes'
import { Shoe } from '../art/Shoe'
import { FX_SLOTS } from '../life/fx'
import { Painter } from './painter'
import type { Limb, Pose } from './pose'
import { Chair, Glow, TinyBook, Wand, Watch } from './Props'

const Shapes = ({ name, shapes }: { name: string; shapes: Shape[] }) => (
  <g data-rig={name} data-part={name}>
    {shapes.map((s, i) => (
      <path key={i} {...attributes(s)} />
    ))}
  </g>
)

const LimbPaths = ({ name }: { name: string }) => (
  <g data-rig={name} data-part={name} strokeLinejoin="round">
    <path fill={C.ink} stroke={C.ink} strokeWidth={LINE.outer * 1.7} />
    <path fill={C.deep} />
    <path fill={C.cover} />
  </g>
)

const Glove = ({ limb }: { limb: Limb }) => (
  <g data-rig={`hand-${limb}`} data-part={`hand-${limb}`} data-zone="hand">
    {HAND_POSES.map((p) => (
      <g key={p} data-rig={`hand-${limb}-${p}`} display="none">
        <Hand pose={p} />
      </g>
    ))}
  </g>
)

const Fx = ({ name }: { name: string }) => (
  <g data-rig={name} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
    {Array.from({ length: FX_SLOTS }, (_, i) => (
      <path key={i} display="none" />
    ))}
  </g>
)

/** Half the face from the side: eye, brow and mouth stand out over the edge of the cover. */
function Profile({ phase }: { phase: Phase }) {
  const line = {
    fill: 'none',
    stroke: C.ink,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const
  const rim = 'M21-14C1-15-15-14-24-12C-32-5-40-5-46-3'
  return (
    <g data-rig="profile" data-part="face-in-profile" display="none">
      <ellipse cx={11} cy={-2} rx={9} ry={21} {...line} fill={C.cream} strokeWidth={3.6} />
      <g data-rig="profile-eye">
        <path d="M4-24C16-25 23-14 23 1C23 16 16 25 4 24Z" fill={C.cream} />
        <path d="M13-10C19-12 22-5 22.4 2C22 9 19 14 14 12C8 9 8-7 13-10Z" fill={C.ink} />
        <circle cx={17} cy={-4} r={3} fill={C.cream} />
        <path d="M4-24C16-25 23-14 23 1C23 16 16 25 4 24" {...line} strokeWidth={3.6} />
      </g>
      <path d="M-5-34C3-42 15-41 21-33" {...line} strokeWidth={6} />
      <ellipse cx={2} cy={33} rx={4} ry={5} fill={C.coral} opacity={0.7} />
      <path d="M5 42C3 51-4 54-10 49" {...line} strokeWidth={3.6} />
      {phase === 3 && (
        <g data-part="glasses" {...line}>
          <path d={rim} strokeWidth={7.6} />
          <path d={rim} stroke={C.gold} strokeWidth={3} />
          <ellipse cx={25} rx={6} ry={26} strokeWidth={7.6} />
          <ellipse cx={25} rx={6} ry={26} stroke={C.gold} strokeWidth={3.2} />
        </g>
      )}
    </g>
  )
}

/**
 * Nota with every part it can show. React draws this once per phase; after that a `Painter`
 * moves it, so no frame ever goes through React.
 */
export function Puppet({
  phase,
  pose,
  onPainter,
}: {
  phase: Phase
  /** A still pose; leave it out when an actor paints. */
  pose?: Pose
  onPainter?: (p: Painter | null) => void
}) {
  const root = useRef<SVGGElement>(null)
  useLayoutEffect(() => {
    if (!root.current) return
    const painter = new Painter(root.current, phase)
    if (pose) painter.paint(pose)
    onPainter?.(painter)
    return () => onPainter?.(null)
  }, [phase, pose, onPainter])

  return (
    <g ref={root} data-part="nota" data-phase={phase}>
      <ellipse data-rig="shadow" data-part="contact-shadow" fill={C.ink} opacity={0.22} />
      <g data-rig="glow" display="none">
        <Glow />
      </g>
      <Fx name="fx-behind" />
      <g
        data-rig="rope-behind"
        display="none"
        fill="none"
        strokeLinecap="round"
        pointerEvents="none"
      >
        <path stroke={C.ink} strokeWidth={9} />
        <path stroke={C.coral} strokeWidth={4.4} />
      </g>
      <g data-rig="chair" display="none">
        <Chair phase={phase} />
      </g>
      <g data-rig="legs">
        {(['b', 'a'] as const).map((k) => (
          <LimbPaths key={k} name={`leg-${k}`} />
        ))}
        {(['b', 'a'] as const).map((k) => (
          <g key={k} data-rig={`foot-${k}`} data-part={`foot-${k}`}>
            <Shoe />
          </g>
        ))}
      </g>
      <g data-rig="behind">
        {phase === 5 && <Shapes name="cape" shapes={cape(phase, ART_VIEW, 0, 0)} />}
        <LimbPaths name="arm-b" />
      </g>
      <g data-rig="body" data-part="body" data-zone="body">
        {phase === 1 && (
          <g data-rig="sprout">
            <Sprout />
          </g>
        )}
        <g data-rig="book">
          <Parts parts={bookParts(phase)} />
        </g>
        {(phase === 2 || phase === 3) && <Shapes name="bookmark" shapes={ribbon(0, 0)} />}
        {phase === 4 && <Shapes name="scarf" shapes={scarf(phase, ART_VIEW, 0)} />}
        <g data-rig="emblem" display="none">
          <Emblem />
        </g>
        <g data-rig="face" data-part="face">
          <RiggedFace skin={skinOf(phase)} />
          {phase === 3 && <Glasses />}
        </g>
        <Profile phase={phase} />
        {phase === 3 && (
          <g data-rig="ear-pencil">
            <Pencil />
          </g>
        )}
        {phase === 4 && (
          <g data-rig="cap">
            <GradCap />
            <Shapes name="tassel" shapes={tassel(35, 0)} />
          </g>
        )}
        {phase === 5 && (
          <g data-rig="star">
            <StarClasp />
          </g>
        )}
      </g>
      <g data-rig="front">
        <LimbPaths name="arm-a" />
      </g>
      <g data-rig="items">
        <g data-rig="item-book" display="none">
          <TinyBook />
        </g>
        <g data-rig="item-wand" display="none">
          <Wand />
        </g>
        <g data-rig="item-pencil" display="none">
          <Pencil />
        </g>
        {FLOATING.map(([name]) => (
          <g key={name} data-rig={`item-${name}`} display="none">
            <Letter name={name} />
          </g>
        ))}
      </g>
      <g data-rig="hands">
        <Glove limb="b" />
        <Glove limb="a" />
        <g data-rig="watch" display="none">
          <Watch />
        </g>
      </g>
      <g
        data-rig="rope-front"
        display="none"
        fill="none"
        strokeLinecap="round"
        pointerEvents="none"
      >
        <path stroke={C.ink} strokeWidth={9} />
        <path stroke={C.coral} strokeWidth={4.4} />
      </g>
      <Fx name="fx-front" />
      <g data-rig="flash" display="none">
        <Glow />
      </g>
      <g data-rig="bones" display="none" fill="none" pointerEvents="none">
        <path stroke="#ffffff" strokeWidth={6} strokeLinecap="round" />
        <path stroke="#d6336c" strokeWidth={3} strokeLinecap="round" />
        <path fill="#ffffff" stroke="#d6336c" strokeWidth={2} />
        <path fill="#1c7ed6" stroke="#ffffff" strokeWidth={1.5} />
      </g>
    </g>
  )
}
