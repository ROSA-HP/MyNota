import { bookParts } from '../art/book'
import { cape, ribbon, scarf, tassel } from '../art/cloth'
import { FLOATING } from '../art/Extras'
import { browAt, EYES, lidPath, lowerLidPath, pupilAt } from '../art/Face'
import { hose } from '../art/geometry'
import { type Phase } from '../art/phases'
import { disc, type Part, type Shape } from '../art/shapes'
import { fxLook, placeParticle, type Fx, type FxKind } from '../life/fx'
import { ITEMS, type Limb, type Pose } from './pose'
import { solve, type Bone, type Skeleton } from './skeleton'
import { clamp } from './springs'

/** What trails behind the body, in degrees or units on screen; all 0 at rest. */
export interface Trail {
  ribbon: number
  curl: number
  sprout: number
  scarf: number
  flare: number
  sway: number
  tassel: number
  floatX: number
  floatY: number
  /** A new mouth or hand pops in from a little smaller, 0 … 1. */
  mouth: number
  a: number
  b: number
  time: number
}
export const STILL: Trail = {
  ribbon: 0,
  curl: 0,
  sprout: 0,
  scarf: 0,
  flare: 0,
  sway: 0,
  tassel: 0,
  floatX: 0,
  floatY: 0,
  mouth: 1,
  a: 1,
  b: 1,
  time: 0,
}

const n = (v: number) => Math.round(v * 100) / 100
const move = (x: number, y: number) => `translate(${n(x)} ${n(y)})`
const turned = (deg: number) => `rotate(${n(deg)})`
const scaled = (x: number, y = x) =>
  `scale(${Math.round(x * 1000) / 1000} ${Math.round(y * 1000) / 1000})`

/** Writes poses into the drawing. It remembers what it wrote and touches only what changed. */
export class Painter {
  private nodes = new Map<string, SVGElement>()
  private written = new WeakMap<Element, Record<string, string>>()
  private order = ''
  private bookKey = ''
  skeleton: Skeleton | null = null
  showBones = false

  constructor(
    readonly root: SVGGElement,
    readonly phase: Phase,
  ) {
    root
      .querySelectorAll<SVGElement>('[data-rig]')
      .forEach((el) => this.nodes.set(el.dataset.rig ?? '', el))
  }

  private get(name: string) {
    return this.nodes.get(name)
  }
  private set(el: Element | undefined | null, attr: string, value: string | number) {
    if (!el) return
    let seen = this.written.get(el)
    if (!seen) this.written.set(el, (seen = {}))
    const v = String(value)
    if (seen[attr] === v) return
    seen[attr] = v
    el.setAttribute(attr, v)
  }
  private show(name: string, on: boolean) {
    this.set(this.get(name), 'display', on ? 'inline' : 'none')
  }
  private place(name: string, transform: string) {
    this.set(this.get(name), 'transform', transform)
  }
  private shapes(group: Element | undefined | null, shapes: Shape[]) {
    if (!group) return
    shapes.forEach((s, i) => {
      const el = group.children[i]
      this.set(el, 'd', s.d)
      if (s.at) this.set(el, 'transform', s.at)
      if (s.opacity !== undefined) this.set(el, 'opacity', n(s.opacity))
      if (s.width !== undefined) this.set(el, 'stroke-width', n(s.width))
      if (s.stroke) this.set(el, 'stroke', s.stroke)
    })
  }
  private parts(group: Element | undefined, parts: Part[]) {
    parts.forEach((p, i) => {
      const el = group?.children[i]
      this.set(el, 'display', p.show === false ? 'none' : 'inline')
      if (p.show !== false) this.shapes(el, p.shapes)
    })
  }

  paint(pose: Pose, trail: Trail = STILL, fx?: Fx) {
    const s = solve(this.phase, pose)
    this.skeleton = s
    this.sort(s, pose)
    this.body(s, pose, trail)
    this.face(s, pose, trail)
    this.limbs(s, pose, trail)
    this.things(s, pose, trail)
    if (fx) this.effects(fx)
    this.bones(s)
  }

  /** The nearer arm, leg and glove are drawn later. Nodes only move when that changes. */
  private sort(s: Skeleton, p: Pose) {
    const { near } = s
    const far: Limb = near === 'a' ? 'b' : 'a'
    const farOver = p[far].over > 0.5
    const caped = s.view.side === 'back'
    const key = `${near}${farOver}${caped}`
    if (key === this.order) return
    this.order = key
    const put = (into: string, ...names: string[]) => {
      const group = this.get(into)
      for (const name of names) {
        const el = this.get(name)
        if (group && el) group.append(el)
      }
    }
    put('legs', `leg-${far}`, `leg-${near}`, `foot-${far}`, `foot-${near}`)
    put('behind', ...(caped ? [] : ['cape']), ...(farOver ? [] : [`arm-${far}`]))
    put('front', ...(caped ? ['cape'] : []), ...(farOver ? [`arm-${far}`] : []), `arm-${near}`)
    put('hands', `hand-${far}`, `hand-${near}`, 'watch')
  }

  private body(s: Skeleton, p: Pose, trail: Trail) {
    const { view, frame: f, build: b } = s
    const { W, D, l, r, t, e } = f
    const q = W / b.w
    const c = f.backTop.y === f.nearTop.y ? 0 : (f.nearTop.y - f.backTop.y) / (b.d * 0.52)
    const open = view.panel === 'pages'
    const middle = (l + r) / 2
    this.place('body', `matrix(${s.body.map((v) => Math.round(v * 1e4) / 1e4).join(' ')})`)
    const key = [view.side, view.panel, n(view.angle), n(p.fan), n(p.riffle % 1)].join()
    if (key !== this.bookKey) {
      this.bookKey = key
      this.parts(this.get('book'), bookParts(this.phase, view, p.fan, p.riffle))
    }
    this.place(
      'sprout',
      `${move(middle - 2 * t, f.nearTop.y - 4)} ${turned(trail.sprout * view.mirror)} ${scaled(Math.max(0.55, Math.min(1, q)), 1)}`,
    )
    // The bookmark keeps its place in the pages and streams away from the side we look at.
    const u = (b.w - 44) / b.w
    const side = clamp(Math.sin((p.yaw * Math.PI) / 180) / 0.32, -1, 1)
    const out = (Math.abs(side) < 0.45 ? (side < 0 ? -0.45 : 0.45) : side) * view.mirror
    const size = (this.phase === 2 ? 0.95 : 1.05) * Math.max(0.001, 1 - p.rope)
    const mark = this.get('bookmark')
    if (mark) {
      const way = out * view.mirror < 0 ? -1 : 1
      this.shapes(mark, ribbon(trail.ribbon * way, trail.curl * way))
      this.set(
        mark,
        'transform',
        `${move(l + W * (open ? 1 - u : u) - D * 0.5 * e, f.farTop.y - b.d * 0.24 * c)} ${scaled(size * out, size)}`,
      )
    }
    const wrap = this.get('scarf')
    if (wrap) this.shapes(wrap, scarf(this.phase, view, trail.scarf))
    const cloak = this.get('cape')
    if (cloak) {
      this.shapes(cloak, cape(this.phase, view, trail.flare, trail.sway * view.mirror))
      this.place('cape', `matrix(${s.body.map((v) => Math.round(v * 1e4) / 1e4).join(' ')})`)
    }
    if (this.get('cap')) {
      this.place(
        'cap',
        `${move(middle - D * (0.42 + 0.08 * e), f.nearTop.y - b.d * 0.36 * c)} ${turned(-6 * t * (1 - e))}`,
      )
      this.place('tassel', scaled(view.mirror, 1))
      this.shapes(this.get('tassel'), tassel(p.yaw, trail.tassel - p.body.lean))
    }
    this.show('star', view.side === 'front')
    this.place('star', `${move(middle, f.nearTop.y - 2)} ${scaled(Math.min(1, q), 1)}`)
    this.show('emblem', view.side === 'back' && W > 7)
    this.place('emblem', `${move(middle, -b.h * 0.52)} ${scaled(q, 1)}`)
    if (this.get('ear-pencil')) {
      // Tucked in on the side of the spine; out of sight when we look at the pages.
      const wide = open ? 1 - e : 1
      const dir = (open ? -1 : 1) * (view.side === 'front' ? 1 : -1)
      this.show('ear-pencil', wide > 0.1 && (view.side === 'front' || (!open && e > 0.35)))
      this.place(
        'ear-pencil',
        `${move((open ? r + 24 * Math.min(1, q) : l - 24 * Math.min(1, q)) - D * 0.55 * e, -b.h * b.faceY - 20)} ${scaled(dir * wide, 1)} ${turned(22 - 10 * e)}`,
      )
    }
  }

  private face(s: Skeleton, p: Pose, trail: Trail) {
    const { view, frame: f, build: b } = s
    const { t, e } = f
    const q = f.W / b.w
    const y = -b.h * b.faceY
    const seen = view.side === 'front'
    this.show('face', seen && q > 0.13)
    // From the side the eye bulges over the edge of the cover.
    const profile = seen || e > 0.8 ? clamp((e - 0.55) / 0.35, 0, 1) : 0
    this.show('profile', profile > 0.02)
    if (profile > 0.02) {
      const back = seen ? 1 : -1
      // The front cover is on the right of the narrow side, or left of it once that has turned.
      const edge = seen ? f.r + 3 : f.l - f.D - 3
      this.place('profile', `${move(edge, y)} ${scaled(b.face * profile * back, b.face)}`)
      this.place('profile-eye', scaled(1, Math.max(0.08, 1 - Math.max(p.face.shut, p.face.lid))))
    }
    if (!seen) return
    this.place('face', `${move((f.l + f.r) / 2 + t, y)} ${scaled(b.face * q, b.face)}`)
    const { face } = p
    const shut = face.shut > 0.9
    const lid = Math.max(face.lid, Math.min(1, face.shut * 1.1))
    const lower = Math.max(face.lower, p.shutAs === 'happy' ? face.shut * 0.4 : 0)
    for (const i of [0, 1] as const) {
      const eye = EYES[i]
      // Both eyes are the same size when the cover faces us; the nearer one grows with the turn.
      const grow = i ? 1 + (1 - t) * 0.083 : 1 - (1 - t) * 0.071
      const x = eye.x + (1 - t) * (i ? 0.5 : 0.5)
      this.place(`eye-${i}`, `${move(x, i ? eye.y * t - (1 - t) : -(1 - t))} ${scaled(grow)}`)
      const open = this.get(`open-${i}`)
      this.show(`open-${i}`, !shut)
      this.show(`happy-${i}`, shut && p.shutAs === 'happy')
      this.show(`sleep-${i}`, shut && p.shutAs === 'sleep')
      if (!shut) {
        this.set(open?.querySelector('[data-part=lid]'), 'd', lidPath(eye, n(lid)))
        this.set(open?.querySelector('[data-part=lower-lid]'), 'd', lowerLidPath(eye, n(lower)))
        this.set(
          open?.querySelector('[data-part=pupil]'),
          'transform',
          pupilAt(eye, n(clamp(face.gx * view.mirror, -1, 1)), n(clamp(face.gy, -1, 1))),
        )
      }
      this.set(
        this.get(`brow-${i}`)?.firstElementChild,
        'transform',
        browAt(i, n(face.brow), n(face.tilt)),
      )
    }
    for (const el of this.get('mouth')?.children ?? [])
      this.set(
        el,
        'display',
        (el as SVGElement).dataset.rig === `mouth-${p.mouth}` ? 'inline' : 'none',
      )
    this.place(
      'mouth',
      `${move(1, 42)} ${scaled(0.75 + 0.25 * trail.mouth, 0.55 + 0.45 * trail.mouth)}`,
    )
  }

  private limb(name: string, { from, joint, end }: Bone, width: number) {
    const [outline, dark, lit] = this.get(name)?.children ?? []
    const d = hose(from, joint, end, width, width * 0.84)
    this.set(outline, 'd', d)
    this.set(dark, 'd', d)
    this.set(lit, 'd', hose(from, joint, end, width * 0.5, width * 0.42))
    this.set(lit, 'transform', move(-width * 0.15, -width * 0.1))
  }

  private limbs(s: Skeleton, p: Pose, trail: Trail) {
    const { limb, ends } = s.build
    const flip = (s.round < 0 ? -1 : 1) * Math.max(0.5, Math.abs(s.round))
    for (const k of ['a', 'b'] as const) {
      this.limb(`arm-${k}`, s.arms[k], limb)
      this.limb(`leg-${k}`, s.legs[k], limb)
      const hand = s.arms[k].end
      const size = ends * (0.82 + 0.18 * trail[k])
      const glove = `${move(hand.x, hand.y)} ${turned(s.gloves[k])} ${scaled((k === 'a' ? -size : size) * flip, size)}`
      this.place(`hand-${k}`, glove)
      if (k === s.near) this.place('watch', `${glove} ${scaled(Math.max(0.001, p.watch))}`)
      const pose = k === 'a' ? p.ha : p.hb
      for (const el of this.get(`hand-${k}`)?.children ?? [])
        this.set(
          el,
          'display',
          (el as SVGElement).dataset.rig === `hand-${k}-${pose}` ? 'inline' : 'none',
        )
      const foot = s.legs[k].end
      const toe = s.toes[k]
      const wide = Math.max(0.42, Math.abs(toe)) * (toe < 0 ? -1 : 1)
      this.place(
        `foot-${k}`,
        `${move(foot.x, foot.y)} ${turned(s.shoes[k])} ${scaled(ends * wide, ends)}`,
      )
    }
    this.show('watch', p.watch > 0.01)
  }

  private things(s: Skeleton, p: Pose, trail: Trail) {
    const b = s.build
    const up = clamp(1 + p.lift / 300, 0.35, 1)
    const x = p.x + p.body.x
    const wide = (s.frame.W + s.frame.D) * 0.56 * up
    this.set(this.get('shadow'), 'transform', `${move(x, 1)} ${scaled(wide, 8 * up)}`)
    this.set(this.get('shadow'), 'rx', 1)
    this.set(this.get('shadow'), 'ry', 1)
    this.show('chair', p.chair > 0.01)
    if (p.chair > 0.01) {
      const way = p.yaw < 0 ? -1 : 1
      this.place('chair', `${move(p.x + p.chairX, 0)} ${scaled(p.chair * way, p.chair)}`)
    }
    const floating = this.phase === 5
    for (const name of ITEMS) {
      const it = p.items[name]
      const drift = floating ? FLOATING.findIndex(([l]) => l === name) : -1
      const home = FLOATING[drift]
      if (home && it.size < 0.02) {
        const [, hx, hy, turn] = home
        const wave = trail.time * 1.1 + drift * 2.1
        this.show(`item-${name}`, true)
        this.place(
          `item-${name}`,
          `${move(x + hx + trail.floatX * (0.8 + drift * 0.2) + Math.sin(wave * 0.7) * 3, hy + p.lift + trail.floatY + Math.sin(wave) * 5)} ${turned(turn + Math.sin(wave * 0.8) * 6)}`,
        )
        continue
      }
      this.show(`item-${name}`, it.size > 0.02)
      if (it.size > 0.02) {
        const from = it.grip ? s.arms[it.grip].end : { x: p.x, y: 0 }
        this.place(
          `item-${name}`,
          `${move(from.x + it.x, from.y + it.y)} ${turned(it.turn)} ${scaled(it.size)}`,
        )
      }
    }
    this.rope(s, p)
    const heart = s.at((s.frame.l + s.frame.r) / 2, -b.h * 0.5)
    this.show('glow', p.glow > 0.01)
    if (p.glow > 0.01)
      this.place('glow', `${move(heart.x, heart.y)} ${turned(trail.time * 40)} ${scaled(p.glow)}`)
    this.show('flash', p.flash > 0.01)
    if (p.flash > 0.01)
      this.place(
        'flash',
        `${move(heart.x, heart.y)} ${turned(-trail.time * 60)} ${scaled(p.flash * 1.15)}`,
      )
  }

  /** The bookmark between both hands, going round over the head and under the feet. */
  private rope(s: Skeleton, p: Pose) {
    const on = p.rope > 0.02
    const front = p.rope > 0.7 && ((p.swing % 1) + 1) % 1 < 0.5
    this.show('rope-front', on && front)
    this.show('rope-behind', on && !front)
    if (!on) return
    const [a, b] = [s.arms.a.end, s.arms.b.end]
    const left = a.x < b.x ? a : b
    const right = a.x < b.x ? b : a
    const mid = (a.y + b.y) / 2
    const turn = Math.cos(p.swing * Math.PI * 2)
    const reach = turn < 0 ? -mid + 6 : s.build.h * 0.95 + 70
    // At 0 the rope is over the head, at 0.5 under the feet.
    const y = mid - turn * reach * 1.33 * p.rope
    const bulge = 34 * p.rope
    const d = `M${n(left.x)} ${n(left.y)}C${n(left.x - bulge)} ${n(y)} ${n(right.x + bulge)} ${n(y)} ${n(right.x)} ${n(right.y)}`
    for (const el of this.get(front ? 'rope-front' : 'rope-behind')?.children ?? [])
      this.set(el, 'd', d)
  }

  private effects(fx: Fx) {
    const front = this.get('fx-front')?.children
    const behind = this.get('fx-behind')?.children
    fx.slots.forEach((p, i) => {
      const at = p && placeParticle(p)
      for (const [nodes, isBehind] of [
        [front, false],
        [behind, true],
      ] as const) {
        const el = nodes?.[i]
        const on = !!at && at.behind === isBehind && at.size > 0.02
        this.set(el, 'display', on ? 'inline' : 'none')
        if (!on || !p) continue
        const look = fxLook(p.kind as FxKind, p.color)
        this.set(el, 'd', look.d)
        this.set(el, 'fill', look.fill)
        this.set(el, 'stroke', look.stroke)
        this.set(el, 'stroke-width', look.width)
        this.set(el, 'transform', `${move(at.x, at.y)} ${turned(at.turn)} ${scaled(at.size)}`)
      }
    })
  }

  private bones(s: Skeleton) {
    this.show('bones', this.showBones)
    if (!this.showBones) return
    const [halo, bones, dots, soles] = this.get('bones')?.children ?? []
    const all = [s.arms.a, s.arms.b, s.legs.a, s.legs.b]
    const f = s.frame
    const box = [f.nearTop, f.farTop, f.farBottom, f.nearBottom].map((c) => s.at(c.x, c.y))
    const line = (pts: Array<{ x: number; y: number }>) =>
      pts.map((c, i) => `${i ? 'L' : 'M'}${n(c.x)} ${n(c.y)}`).join('')
    const d = `${all.map((b) => line([b.from, b.joint, b.end])).join('')}${line(box)}Z`
    this.set(halo, 'd', d)
    this.set(bones, 'd', d)
    this.set(
      dots,
      'd',
      all
        .flatMap((b) => [b.from, b.joint, b.end])
        .map((c) => disc(n(c.x), n(c.y), 4))
        .join(''),
    )
    this.set(soles, 'd', [s.contact.a, s.contact.b].map((c) => disc(n(c.x), n(c.y), 4.5)).join(''))
  }
}
