import type { Phase } from '@/features/buddy/art/phases'
import { Actor } from '@/features/buddy/life/actor'
import type { Limb, Pose, Side } from '@/features/buddy/rig/pose'
import type { Skeleton } from '@/features/buddy/rig/skeleton'

/** The same "random" numbers every time. */
export function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}
export const FRAME = 1 / 60
const LIMBS: Limb[] = ['a', 'b']
type Pt = { x: number; y: number }
const gap = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

/** Everything a viewer would call a mistake, measured frame by frame. */
interface Report {
  broken: number
  slide: number
  slideAt: string
  snap: number
  snapAt: string
  faceTime: number
  time: number
}

/** Where each foot touches the ground: a flat one at its ankle, a rolling one at toe or heel. */
function soles(s: Skeleton, p: Pose) {
  const of = (k: Limb) => {
    const { turn } = p[`f${k}`]
    const how = Math.abs(turn) < 0.5 ? 'flat' : turn > 0 ? 'toe' : 'heel'
    const x = how === 'flat' ? s.legs[k].end.x : s.contact[k].x
    return { x, how, miss: s.legs[k].miss, down: s.contact[k].y > -0.8 }
  }
  return { a: of('a'), b: of('b') }
}

/** How much of an arm lies over eyes and mouth. */
function overFace(s: Skeleton, p: Pose) {
  if (s.view.side !== 'front' || p.face.shut > 0.9) return false
  const f = s.frame
  const b = s.build
  const q = f.W / b.w
  if (q < 0.4) return false
  const c = s.at((f.l + f.r) / 2, -b.h * b.faceY + 4)
  const [rx, ry] = [30 * b.face * q, 30 * b.face]
  return LIMBS.some((k) => {
    const arm = s.arms[k]
    const front = k === s.near || p[k].over > 0.5
    const glove = Math.hypot((arm.end.x - c.x) / (rx + 6), (arm.end.y - 10 - c.y) / (ry + 6)) < 1
    if (glove) return true
    if (!front) return false
    for (let i = 0; i <= 10; i++) {
      const t = i / 10
      const [u, v] = t < 0.5 ? [arm.from, arm.joint] : [arm.joint, arm.end]
      const w = (t % 0.5) * 2
      const x = u.x + (v.x - u.x) * w
      const y = u.y + (v.y - u.y) * w
      if (Math.hypot((x - c.x) / rx, (y - c.y) / ry) < 0.9) return true
    }
    return false
  })
}

export function watch(
  actor: Actor,
  seconds: number,
  act: (t: number) => void = () => undefined,
  sliding = false,
  onSnap?: (jump: number, at: string) => void,
): Report {
  const r: Report = {
    broken: 0,
    slide: 0,
    slideAt: '',
    snap: 0,
    snapAt: '',
    faceTime: 0,
    time: seconds,
  }
  let last = soles(actor.skeleton, actor.shown)
  const track = () => {
    const s = actor.skeleton
    return {
      'hand a': s.arms.a.end,
      'hand b': s.arms.b.end,
      'elbow a': s.arms.a.joint,
      'elbow b': s.arms.b.joint,
      'foot a': s.legs.a.end,
      'foot b': s.legs.b.end,
      'knee a': s.legs.a.joint,
      'knee b': s.legs.b.joint,
      head: s.at((s.frame.l - s.frame.D + s.frame.r) / 2, -s.build.h),
    } as Record<string, Pt>
  }
  const seen = [track()]
  for (let i = 1; i * FRAME <= seconds; i++) {
    const t = i * FRAME
    act(t)
    actor.tick(FRAME)
    const s = actor.skeleton
    const p = actor.shown
    const numbers = [...Object.values(track()).flatMap((c) => [c.x, c.y]), ...s.body]
    if (numbers.some((n) => !Number.isFinite(n))) r.broken++
    for (const k of LIMBS) {
      const { from, joint, end } = s.arms[k]
      // Shorter is an elbow that points at us; longer would be torn off.
      if (Math.max(gap(from, joint), gap(joint, end)) > s.build.arm + 0.01) r.broken++
    }
    const now = soles(s, p)
    for (const k of LIMBS) {
      const [u, v] = [last[k], now[k]]
      if (!u.down || !v.down) continue
      // A foot that is out of reach hangs above its place: as bad as sliding.
      const moved = Math.max(u.how === v.how ? Math.abs(v.x - u.x) : 0, v.miss - 0.7)
      if (!sliding && moved > r.slide)
        [r.slide, r.slideAt] = [moved, `${actor.state} ${t.toFixed(2)}s ${k}`]
    }
    last = now
    if (overFace(s, p)) r.faceTime += FRAME
    seen.push(track())
    // Behind the flash of a level up nothing can be seen. A snap is one frame that moves far more than the frames around it.
    if (seen.length > 3 && p.flash < 0.5) {
      const [w, x, y, z] = seen.slice(-4) as [
        Record<string, Pt>,
        Record<string, Pt>,
        Record<string, Pt>,
        Record<string, Pt>,
      ]
      for (const name of Object.keys(y)) {
        const d = (m: Record<string, Pt>, n: Record<string, Pt>) =>
          gap(m[name] as Pt, n[name] as Pt)
        const jump = d(x, y) - Math.max(d(w, x), d(y, z)) * 1.7
        if (jump > 6) onSnap?.(jump, `${actor.state} ${(t - FRAME).toFixed(2)}s ${name}`)
        if (jump > r.snap)
          [r.snap, r.snapAt] = [jump, `${actor.state} ${(t - FRAME).toFixed(2)}s ${name}`]
      }
      seen.shift()
    }
  }
  return r
}

export const make = (phase: Phase, dir: Side, seed = 7) => {
  const actor = new Actor({ phase, dir, x: 0, bounds: [-400, 400], rng: seeded(seed) })
  actor.playful = false
  actor.sleepy = false
  return actor
}
