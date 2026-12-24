import type { ReactNode } from 'react'
import { Body, Ribbon, skinOf } from './Body'
import {
  Cape,
  Emblem,
  FloatingLetters,
  Glasses,
  GradCap,
  Pencil,
  Scarf,
  Sprout,
  StarClasp,
} from './Extras'
import { Face, type Look } from './Face'
import { hose, place, solveLimb, type Pt } from './geometry'
import { Hand, type HandPose } from './Hand'
import { C, LINE } from './palette'
import { BUILD, frame, type Phase } from './phases'
import { Shoe } from './Shoe'

/** The drawing's box: the ground is y = 0 and the middle of the feet x = 0. */
export const VIEW_BOX = '-150 -266 300 286'

export interface HandTarget extends Pt {
  pose: HandPose
  /** Degrees the glove is turned (fingers up = 0). */
  turn?: number
  bend: 1 | -1
}
export interface FootTarget extends Pt {
  turn?: number
  /** Toe to the left instead of to the right. */
  flip?: boolean
  bend: 1 | -1
}
/** Everything that moves. Hands are placed from their shoulder, feet from the ground's middle. */
export interface Stance {
  /** Body: sideways, up (−) and lean in degrees. */
  body: { x: number; y: number; lean: number }
  near: HandTarget
  far: HandTarget
  nearFoot: FootTarget
  farFoot: FootTarget
  look: Look
}

export const STANDING: Stance = {
  body: { x: 0, y: 0, lean: -3 },
  near: { x: -30, y: 36, pose: 'fist', turn: 188, bend: 1 },
  far: { x: 41, y: -33, pose: 'wave', turn: 14, bend: 1 },
  nearFoot: { x: -24, y: 0, flip: true, turn: 0, bend: 1 },
  farFoot: { x: 26, y: -2, turn: 0, bend: -1 },
  look: { mouth: 'smile', gaze: [0.35, 0.05], brow: 2 },
}

/** Height of the ankle above the ground. */
const ANKLE = 28

/** A hose arm or leg: outline, dark side, lit side. */
export function Limb({
  from,
  to,
  length,
  width,
  bend,
  name,
}: {
  from: Pt
  to: Pt
  length: number
  width: number
  bend: 1 | -1
  name: string
}) {
  const { joint, end } = solveLimb(from, to, length, length, bend)
  const d = hose(from, joint, end, width, width * 0.84)
  const lit = { x: -width * 0.15, y: -width * 0.1 }
  return (
    <g data-part={name} strokeLinejoin="round">
      <path d={d} fill={C.ink} stroke={C.ink} strokeWidth={LINE.outer * 1.7} />
      <path d={d} fill={C.deep} />
      <path
        d={hose(from, joint, end, width * 0.5, width * 0.42)}
        transform={`translate(${lit.x} ${lit.y})`}
        fill={C.cover}
      />
    </g>
  )
}

/**
 * Nota at three-quarter angle, in any phase and stance. From behind (`back`) it is the same book
 * turned round: the spine is on the other side, and the cover shows an emblem and no face.
 */
export function Nota({
  phase,
  stance = STANDING,
  back = false,
}: {
  phase: Phase
  stance?: Stance
  back?: boolean
}) {
  const b = BUILD[phase]
  const f = frame(b)
  const hip = -(ANKLE * b.ends + b.leg * 1.0)
  const { body } = stance
  const at = (x: number, y: number) => place({ x, y }, body.x, hip + body.y, body.lean)

  const nearShoulder = at(f.l - b.d * 0.55, -b.h * 0.42)
  const farShoulder = at(f.r - 3, -b.h * 0.43)
  const nearHip = at(f.l + b.w * 0.24, -8)
  const farHip = at(f.l + b.w * 0.7, -10)
  const hand = (s: Pt, t: HandTarget) => ({
    x: s.x + t.x * (b.arm / 37),
    y: s.y + t.y * (b.arm / 37),
  })
  const nearHand = solveLimb(
    nearShoulder,
    hand(nearShoulder, stance.near),
    b.arm,
    b.arm,
    stance.near.bend,
  )
  const farHand = solveLimb(
    farShoulder,
    hand(farShoulder, stance.far),
    b.arm,
    b.arm,
    stance.far.bend,
  )
  const ankle = (t: FootTarget) => ({ x: t.x, y: t.y - ANKLE * b.ends })
  const legLength = b.leg * 0.62 + 4

  const glove = (end: Pt, t: HandTarget, mirror: boolean, name: string): ReactNode => (
    <g
      data-part={name}
      transform={`translate(${end.x} ${end.y}) rotate(${t.turn ?? 0}) scale(${mirror ? -b.ends : b.ends} ${b.ends})`}
    >
      <Hand pose={t.pose} />
    </g>
  )
  const foot = (t: FootTarget, name: string): ReactNode => {
    const a = ankle(t)
    return (
      <g
        data-part={name}
        transform={`translate(${a.x} ${a.y}) rotate(${t.turn ?? 0}) scale(${t.flip ? -b.ends : b.ends} ${b.ends})`}
      >
        <Shoe />
      </g>
    )
  }

  const cape = (
    <g transform={`translate(${body.x} ${hip + body.y}) rotate(${body.lean})`}>
      <Cape phase={phase} />
    </g>
  )

  return (
    <g data-part="nota" data-phase={phase} transform={back ? 'scale(-1 1)' : undefined}>
      <ellipse
        data-part="contact-shadow"
        cx={body.x}
        cy={1}
        rx={(b.w + b.d) * 0.56}
        ry={8}
        fill={C.ink}
        opacity={0.22}
      />
      <g data-part="legs">
        <Limb
          name="far-leg"
          from={farHip}
          to={ankle(stance.farFoot)}
          length={legLength}
          width={b.limb}
          bend={stance.farFoot.bend}
        />
        <Limb
          name="near-leg"
          from={nearHip}
          to={ankle(stance.nearFoot)}
          length={legLength}
          width={b.limb}
          bend={stance.nearFoot.bend}
        />
        {foot(stance.farFoot, 'far-foot')}
        {foot(stance.nearFoot, 'near-foot')}
      </g>
      {phase === 5 && !back && cape}
      <Limb
        name="far-arm"
        from={farShoulder}
        to={farHand.end}
        length={b.arm}
        width={b.limb}
        bend={stance.far.bend}
      />
      <g data-part="body" transform={`translate(${body.x} ${hip + body.y}) rotate(${body.lean})`}>
        {phase === 1 && <Sprout x={(f.l + f.r) / 2 - 2} y={f.nearTop.y - 4} />}
        <Body phase={phase}>
          {(phase === 2 || phase === 3) && (
            <Ribbon x={f.r - 44} y={f.farTop.y - b.d * 0.24} size={phase === 2 ? 0.95 : 1.05} />
          )}
          {phase === 4 && <Scarf phase={phase} />}
          {back ? (
            <Emblem x={(f.l + f.r) / 2} y={-b.h * 0.52} />
          ) : (
            <g transform={`translate(${(f.l + f.r) / 2 + 1} ${-b.h * b.faceY}) scale(${b.face})`}>
              <Face look={stance.look} skin={skinOf(phase)} />
              {phase === 3 && (
                <>
                  <g transform="translate(-76 -20) rotate(22)">
                    <Pencil />
                  </g>
                  <Glasses />
                </>
              )}
            </g>
          )}
          {phase === 4 && <GradCap x={(f.l + f.r) / 2 - b.d * 0.42} y={f.nearTop.y - b.d * 0.36} />}
          {phase === 5 && !back && <StarClasp x={(f.l + f.r) / 2} y={f.nearTop.y - 2} />}
        </Body>
      </g>
      <Limb
        name="near-arm"
        from={nearShoulder}
        to={nearHand.end}
        length={b.arm}
        width={b.limb}
        bend={stance.near.bend}
      />
      {glove(farHand.end, stance.far, false, 'far-hand')}
      {glove(nearHand.end, stance.near, true, 'near-hand')}
      {phase === 5 && back && cape}
      {phase === 5 && !back && <FloatingLetters />}
    </g>
  )
}
