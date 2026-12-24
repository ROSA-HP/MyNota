import { prefersReducedMotion } from '@/lib/motion'
import type { Phase } from '../art/phases'
import { Actor, type Zone } from '../life/actor'
import type { State } from '../life/machine'
import {
  choose,
  inTheWay,
  keep,
  keptSpot,
  PEEK_SIZE,
  spotBox,
  wayTo,
  type Box,
  type Kept,
  type Scene,
  type Spot,
} from '../place/placement'
import { scan } from '../place/scan'
import type { Painter } from '../rig/painter'

/** Pixels per unit of the drawing for a Nota of one pixel: about 200 units are its full height. */
const UNITS = 200
/** The place is checked this often; it moves away after covering something for `PATIENCE`. */
const CHECK = 0.3
const PATIENCE = 0.6

export interface StageParts {
  /** Clips what is below the edge a peeking Nota looks over. */
  clip: HTMLElement
  svg: SVGSVGElement
  scale: SVGGElement
}
export interface StageOptions {
  parts: StageParts
  phase: Phase
  onPhase: (p: Phase) => void
  onTap: () => void
  /** Nota's box on the screen has changed. */
  onMove: (box: Box) => void
  onKept: (kept: Kept) => void
  kept: () => Kept | undefined
}

/** Long enough to be on the chair with the book open. */
const BACK = 3.4
/** How long into a movement its still picture is taken, when the student wants no motion. */
const STILL: Partial<Record<State, number>> = {
  wait: 2.4,
  read: BACK,
  right: 2,
  streak: 2,
  wrong: 1.3,
  levelUp: 3,
  talk: 0.9,
  pat: 0.5,
  poke: 0.4,
  five: 0.6,
}

/**
 * Nota on the real screen: owns the clock, the ground and the way to the next place. Works on the
 * elements directly, so that no frame goes through React.
 */
export class Stage {
  readonly actor: Actor
  /** Without motion: still poses, changed with a soft fade. */
  readonly still = prefersReducedMotion()
  private o: StageOptions
  private size = 140
  private s = 0.7
  /** Screen position of the world's zero, and of the ground. */
  private ox = 0
  private ground = 0
  private peeking = false
  private clipAt: number | null = null
  private spot: Spot | null = null
  private spotEl: Element | null = null
  private chosen = false
  private ease: {
    t: number
    d: number
    ground: [number, number]
    ox: [number, number]
    s: [number, number]
    done?: () => void
  } | null = null
  private frame = 0
  private last = 0
  private sinceCheck = 0
  private blocked = 0
  private lastBox: Box = { x: 0, y: 0, w: 0, h: 0 }
  private drawn = ''
  private dropped = false
  private timers = new Set<ReturnType<typeof setTimeout>>()
  private seeking: ReturnType<typeof setTimeout> | null = null
  private press: { x: number; y: number; zone: Zone; moved: boolean; id: number } | null = null
  private off: Array<() => void> = []
  private alive = true
  /** What lasts, to be taken up again after a peek. */
  private lasting = { wait: false, read: false }

  constructor(o: StageOptions) {
    this.o = o
    this.actor = new Actor({
      phase: o.phase,
      bounds: [-5000, 5000],
      onPhase: (p) => o.onPhase(p),
    })
    this.ox = window.innerWidth / 2
    this.listen()
    document.addEventListener('visibilitychange', this.wake)
    this.off.push(() => document.removeEventListener('visibilitychange', this.wake))
  }

  // What the app says ------------------------------------------------------------------------

  setPainter(p: Painter | null) {
    this.actor.painter = p
    this.actor.draw()
  }
  setSize(px: number) {
    if (px === this.size) return
    this.size = px
    const x = this.x
    this.s = this.scaleFor(this.peeking)
    this.ox = x - this.actor.x * this.s
    if (this.spot) this.seek(0)
    this.place()
  }
  setHabits(playful: boolean, sleepy: boolean) {
    this.actor.playful = playful && !this.still && !this.peeking
    this.actor.sleepy = sleepy && !this.still
    this.habits = [playful, sleepy]
  }
  private habits: [boolean, boolean] = [true, true]

  /** Another screen, or another size of it: finds its place once the screen has been drawn. */
  seek(delay: number) {
    if (this.seeking) clearTimeout(this.seeking)
    let tries = 0
    let before = ''
    const look = () => {
      this.seeking = null
      if (!this.alive) return
      if (this.busy) return void (this.seeking = setTimeout(look, 250))
      const { scene, perchEls } = scan(this.size, true)
      const kept = this.o.kept()
      // A page that is still loading has no places yet, or not all of them.
      const now = [scene.perches, scene.hard, scene.soft].map((b) => b.length).join()
      const loading = !scene.perches.length || (delay > 0 && now !== before)
      before = now
      if (!kept && loading && tries++ < 8)
        return void (this.seeking = setTimeout(look, 350))
      this.settle(scene, perchEls, true)
    }
    this.seeking = setTimeout(look, delay)
  }

  wait(on: boolean) {
    this.lasting.wait = on
    if (on && this.peeking) return
    this.act('wait', () => this.actor.wait(on), on)
  }
  read(on: boolean) {
    this.lasting.read = on
    if (on && this.peeking) return
    this.act('read', () => this.actor.read(on), on)
  }
  right(inARow: number) {
    this.act('right', () => (this.still ? this.actor.rightAs(0) : this.actor.right(inARow)))
  }
  wrong() {
    this.act('wrong', () => this.actor.wrong())
  }
  levelUp(to: Phase) {
    this.act('levelUp', () => this.actor.levelUp(to))
  }
  /** Moves its mouth for a moment, for new words in the bubble. */
  say(seconds = 1.6) {
    this.act('talk', () => this.actor.talk(true))
    this.later(seconds, () => {
      this.actor.talk(false)
      if (this.still) this.picture(BACK)
    })
  }

  /** Nota as it is on the screen now. */
  get box(): Box {
    return spotBox({ x: this.x, y: this.feet, peek: this.peeking, clip: this.clipAt }, this.size)
  }
  get studying() {
    return this.actor.machine.studying
  }

  destroy() {
    this.alive = false
    cancelAnimationFrame(this.frame)
    if (this.seeking) clearTimeout(this.seeking)
    this.timers.forEach(clearTimeout)
    this.off.forEach((f) => f())
    this.actor.destroy()
  }

  // Places -----------------------------------------------------------------------------------

  private scaleFor(peek: boolean) {
    return ((peek ? PEEK_SIZE : 1) * this.size) / UNITS
  }
  private get x() {
    return this.ox + this.actor.x * this.s
  }
  private get feet() {
    return this.ground + this.actor.shown.lift * this.s
  }
  private world(x: number) {
    return (x - this.ox) / this.s
  }
  private get busy() {
    const { state } = this.actor
    return (
      this.ease !== null ||
      this.press?.moved === true ||
      ['walk', 'hop', 'enter', 'drag', 'drop', 'levelUp', 'right', 'streak', 'wrong'].includes(
        state,
      )
    )
  }

  /** Decides where to be, and sets off. */
  private settle(scene: Scene, els: Element[], fresh: boolean) {
    const kept = this.o.kept()
    let spot = kept && fresh ? keptSpot(kept, { ...scene, size: this.size }) : null
    this.chosen = spot !== null
    if (!spot || inTheWay(spot, scene, true)) {
      this.chosen = false
      spot = choose({
        ...scene,
        perches: scene.perches.length
          ? scene.perches
          : [{ kind: 'corner', box: { x: 0, y: 0, w: scene.w, h: scene.h } }],
      })
    }
    this.blocked = 0
    const first = this.spot === null
    this.spotEl = spot.perch === null ? null : (els[spot.perch] ?? null)
    this.spot = spot
    if (first) this.arrive(spot, scene)
    else this.go(spot, scene)
  }

  /** The first time: in from the nearer side, or up from below the edge. */
  private arrive(spot: Spot, scene: Scene) {
    if (this.still) {
      this.put(spot)
      this.picture(0.6)
      return
    }
    const right = spot.x > scene.w / 2
    this.s = this.scaleFor(false)
    this.ox = scene.w / 2
    if (!spot.peek && spot.perch === null) {
      this.ground = spot.y
      this.actor.enterFrom(this.world(right ? scene.w + 70 : -70), this.world(spot.x))
      this.resume()
      this.start()
      return
    }
    this.ground = spot.peek ? scene.h + this.size : scene.h - 6
    const from = spot.peek ? spot.x - 1 : right ? scene.w + 70 : -70
    this.actor.placeAt(this.world(from), right ? -1 : 1)
    this.go(spot, scene)
    if (!spot.peek) this.resume()
    this.start()
  }

  private go(spot: Spot, scene: Scene) {
    const here: Spot = { ...spot, x: this.x, y: this.ground, peek: this.peeking }
    const way = wayTo(here, spot, scene)
    if (way === 'stay') return this.become(spot)
    if (this.still) {
      this.put(spot)
      this.picture(0.6)
      return
    }
    if (way === 'walk') return this.actor.walkTo(this.world(spot.x))
    const s = this.scaleFor(spot.peek)
    const to = this.actor.x + (spot.x - this.x) / s
    this.actor.hopTo(to, (seconds) => {
      const x = this.x
      if (spot.peek) this.clipAt = spot.clip
      this.ease = {
        t: 0,
        d: seconds,
        ground: [this.ground, spot.y],
        ox: [this.ox, x - this.actor.x * s],
        s: [this.s, s],
        done: () => this.become(spot),
      }
    })
  }
  /** Arrived. */
  private become(spot: Spot) {
    this.clipAt = spot.clip
    if (this.peeking === spot.peek) return
    this.peeking = spot.peek
    this.setHabits(...this.habits)
    // Chair and book do not fit behind the edge.
    if (spot.peek) {
      this.actor.wait(false)
      this.actor.read(false)
    } else {
      this.resume()
    }
  }
  /** Takes up again what lasts: a card on the table, or its own book. */
  private resume() {
    if (this.lasting.wait) this.actor.wait(true)
    if (this.lasting.read) this.actor.read(true)
  }
  private put(spot: Spot) {
    this.s = this.scaleFor(spot.peek)
    this.ground = spot.y
    this.ox = spot.x - this.actor.x * this.s
    this.become(spot)
  }

  private check() {
    const { spot } = this
    if (!spot || this.busy || this.seeking) return
    if (this.dropped) {
      // Where it came to rest is where the student wants it.
      this.dropped = false
      this.chosen = true
      this.spotEl = null
      this.spot = { x: this.x, y: this.ground, peek: false, clip: null, perch: null }
      this.o.onKept(keep(this.x, this.ground, { w: window.innerWidth, h: window.innerHeight }))
      return
    }
    const { scene } = scan(this.size)
    const top = this.spotEl?.getBoundingClientRect().top ?? 0
    // What it stands on has gone, scrolled away or moved.
    const gone =
      this.spotEl !== null &&
      (!this.spotEl.isConnected ||
        top < this.size * 0.9 ||
        top > scene.h ||
        Math.abs(top - spot.y) > 3)
    if (gone || inTheWay(this.spot ?? spot, scene, this.chosen)) {
      this.blocked += CHECK
      if (this.blocked > PATIENCE) {
        const full = scan(this.size, true)
        this.settle(full.scene, full.perchEls, false)
      }
      return
    }
    this.blocked = 0
    // Something came in between on the way here, or a dance led it away.
    if (Math.abs(this.x - spot.x) > 8 || Math.abs(this.ground - spot.y) > 3) this.go(spot, scene)
  }
  /** Sitting on something that scrolls, Nota scrolls along. */
  private ride = () => {
    if (!this.spotEl || !this.spot || this.ease) return
    const top = this.spotEl.getBoundingClientRect().top
    const by = top - this.spot.y
    if (!by) return
    this.spot = { ...this.spot, y: top }
    this.ground += by
    this.place()
  }

  // Every frame ------------------------------------------------------------------------------

  private start() {
    if (this.still || this.frame || document.hidden || !this.alive) return
    this.last = performance.now()
    this.frame = requestAnimationFrame(this.loop)
  }
  /** Nothing runs while the tab is hidden. */
  private wake = () => {
    if (!document.hidden) return this.start()
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }
  private loop = (now: number) => {
    this.frame = requestAnimationFrame(this.loop)
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    this.actor.tick(dt)
    if (this.ease) {
      const e = this.ease
      e.t = Math.min(e.d, e.t + dt)
      const p = e.t / e.d
      const q = p * p * (3 - 2 * p)
      const mix = ([a, b]: [number, number]) => a + (b - a) * q
      this.ground = mix(e.ground)
      this.s = mix(e.s)
      this.ox = mix(e.ox)
      if (e.t >= e.d) {
        this.ease = null
        e.done?.()
      }
    }
    this.place()
    this.sinceCheck += dt
    if (this.sinceCheck > CHECK) {
      this.sinceCheck = 0
      this.check()
    }
  }
  private place() {
    const { svg, scale, clip } = this.o.parts
    const at = `translate3d(${this.ox.toFixed(2)}px,${this.ground.toFixed(2)}px,0)`
    const key = `${at}|${this.s.toFixed(4)}|${this.clipAt}`
    if (key !== this.drawn) {
      this.drawn = key
      svg.style.transform = at
      scale.setAttribute('transform', `scale(${this.s.toFixed(4)})`)
      clip.style.clipPath =
        this.clipAt === null ? '' : `inset(0 0 ${window.innerHeight - this.clipAt}px 0)`
    }
    const { box, lastBox } = this
    if (
      Math.abs(box.x - lastBox.x) > 0.5 ||
      Math.abs(box.y - lastBox.y) > 0.5 ||
      Math.abs(box.h - lastBox.h) > 0.5
    ) {
      this.lastBox = box
      this.o.onMove(box)
    }
  }

  // Without motion ---------------------------------------------------------------------------

  private later(seconds: number, run: () => void) {
    const id = setTimeout(() => {
      this.timers.delete(id)
      if (this.alive) run()
    }, seconds * 1000)
    this.timers.add(id)
  }
  /** Does something; without motion as a picture of it, and after a moment one of what follows. */
  private act(what: State, run: () => void, lasts = false) {
    run()
    if (!this.still) return
    this.picture(STILL[what] ?? 0.6)
    if (!lasts) this.later(1.6, () => this.picture(BACK))
  }
  /** Runs the movement unseen up to this moment and fades to the pose it has then. */
  private picture(seconds: number) {
    const { painter } = this.actor
    this.actor.painter = null
    for (let t = 0; t < seconds; t += 1 / 30) this.actor.tick(1 / 30)
    // Not in the middle of a blink.
    for (let i = 0; i < 20 && this.actor.shown.face.lid > 0.4; i++) this.actor.tick(1 / 30)
    // A level up brings a new drawing with a painter of its own.
    this.actor.painter ??= painter
    this.actor.draw()
    this.place()
    this.o.parts.svg.animate?.([{ opacity: 0.2 }, { opacity: 1 }], { duration: 260 })
  }

  // The student ------------------------------------------------------------------------------

  private listen() {
    const on = <K extends keyof WindowEventMap>(
      type: K,
      run: (e: WindowEventMap[K]) => void,
      options: AddEventListenerOptions = { passive: true },
    ) => {
      window.addEventListener(type, run, options)
      this.off.push(() => window.removeEventListener(type, run, options))
    }
    const input = () => this.actor.input()
    on('pointermove', (e) => {
      input()
      this.actor.lookAt(this.world(e.clientX), (e.clientY - this.ground) / this.s)
      this.drag(e)
    })
    on('pointerdown', input)
    on('keydown', input, { passive: true, capture: true })
    on('wheel', input)
    on('pointerup', (e) => this.up(e))
    on('pointercancel', (e) => this.up(e, true))
    on('scroll', () => this.ride(), { passive: true, capture: true })
    let wait: ReturnType<typeof setTimeout> | null = null
    on('resize', () => {
      if (wait) clearTimeout(wait)
      wait = setTimeout(() => this.alive && this.spot && this.seek(0), 250)
    })
  }

  /** A press on Nota itself; the rest of the page is never touched. */
  down(e: PointerEvent) {
    if (e.button !== 0) return
    const target = e.target as Element
    const hand = target.closest<SVGElement>('[data-zone=hand]')
    const { skeleton } = this.actor
    const y = (e.clientY - this.ground) / this.s
    const head = y < skeleton.at(0, -skeleton.build.h * 0.72).y
    const zone: Zone = hand ? (hand.dataset.rig === 'hand-a' ? 'a' : 'b') : head ? 'head' : 'belly'
    this.press = { x: e.clientX, y: e.clientY, zone, moved: false, id: e.pointerId }
  }
  private drag(e: PointerEvent) {
    const p = this.press
    if (!p || p.id !== e.pointerId) return
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) {
      p.moved = true
      this.lift(p.x, p.y)
    }
    if (!p.moved) return
    if (!this.still)
      return this.actor.dragTo(this.world(e.clientX), (e.clientY - this.ground) / this.s)
    this.ox += e.clientX - p.x
    this.ground += e.clientY - p.y
    Object.assign(p, { x: e.clientX, y: e.clientY })
    this.place()
  }
  /** Picked up: out from behind its edge, to full size. */
  private lift(x: number, y: number) {
    this.ease = null
    this.spotEl = null
    if (this.peeking) {
      const s = this.scaleFor(false)
      const k = s / this.s
      // Grows out of the point where it is held.
      this.ox = x - (x - this.ox) * k
      this.ground = y - (y - this.ground) * k
      this.s = s
      this.clipAt = null
      this.peeking = false
      this.setHabits(...this.habits)
    }
    if (!this.still) this.actor.grab(this.world(x), (y - this.ground) / this.s)
  }
  private up(e: PointerEvent, cancelled = false) {
    const p = this.press
    if (!p || p.id !== e.pointerId) return
    this.press = null
    if (p.moved) {
      const half = this.size * 0.4
      const ground = Math.max(
        this.size,
        Math.min(window.innerHeight - 6, this.feet + (this.still ? 0 : 26)),
      )
      this.dropped = true
      if (this.still) {
        this.ground = ground
        this.ox += Math.max(half, Math.min(window.innerWidth - half, this.x)) - this.x
        this.place()
        this.check()
        return
      }
      const floor = (ground - this.ground) / this.s
      this.ground = ground
      this.actor.release(floor)
      this.place()
      this.resume()
      return
    }
    if (cancelled) return
    const { state } = this.actor
    if (state === 'levelUp') return this.actor.skip()
    if (!this.still) this.actor.touch(p.zone)
    this.o.onTap()
  }
}
