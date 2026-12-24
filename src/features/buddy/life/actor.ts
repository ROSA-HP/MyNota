import type { Phase } from '../art/phases'
import { BUILD } from '../art/phases'
import type { Painter, Trail } from '../rig/painter'
import { copyPose, hipHeight, type Pose, type Side } from '../rig/pose'
import { roundOf, solve, type Skeleton } from '../rig/skeleton'
import { clamp, Spring } from '../rig/springs'
import type { Clip, Options } from './clips'
import { dangle, drop, enter, hop, walk } from './clips/moves'
import { asleep, fallAsleep, five, levelUp, pat, play, poke, proud, wake } from './clips/play'
import { reading, right, sit, streak, talk, waiting, wrong } from './clips/study'
import { Fx } from './fx'
import { Idle } from './idle'
import { another, Machine, streakParty, type State } from './machine'
import { posture, type Posture } from './postures'
import { CHANNELS, holder, read, Score, type Me } from './score'

/** Seconds without any input until Nota plays, and until it falls asleep. */
export const PLAY_AFTER = 10
export const SLEEP_AFTER = 90

export interface ActorOptions {
  phase: Phase
  x?: number
  dir?: Side
  /** Ends of the ground it can use. */
  bounds?: [min: number, max: number]
  rng?: () => number
  onState?: (state: State, detail: string) => void
  onPhase?: (phase: Phase) => void
}
export type Zone = 'head' | 'belly' | 'a' | 'b'
type Timeline = ReturnType<Score['compile']>

const idle: Clip = (s) => void s.hold(3600)
/** What has weight: cut off in the middle, it does not stop dead but runs out in this time. */
const HEAVY = CHANNELS.filter((c) =>
  /^(x|lift|yaw|body\.\w+|[ab]\.(x|y|turn)|f[ab]\.(x|y|turn))$/.test(c),
)
const RUN_OUT = 0.06
/** How much of the idle life is added on top of a state. */
const CALM: Partial<Record<State, number>> = {
  idle: 1,
  wait: 0.7,
  read: 0.5,
  talk: 0.7,
  sleep: 1,
  play: 0.25,
  wrong: 0.3,
  pat: 0.3,
}

/**
 * Nota, alive: the state machine decides, a timeline moves the pose, springs and idle life are
 * added, a painter draws. It has no clock of its own: whoever owns it calls `tick`.
 */
export class Actor {
  readonly machine = new Machine()
  readonly fx: Fx
  phase: Phase
  /** The pose the timelines write; `shown` is what is drawn, with idle life and lag. */
  readonly pose: Pose
  shown: Pose
  skeleton: Skeleton
  painter: Painter | null = null
  bounds: [number, number]
  /** Play and sleep can be switched off. */
  playful = true
  sleepy = true

  private timeline: Timeline | null = null
  private over = false
  private rng: () => number
  private idle: Idle
  private options: ActorOptions
  private doing: State = 'idle'
  private settled: Posture = 'stand'
  private sitting = false
  /** The way of waiting that was asked for, once it sits. */
  private wanted: number | undefined
  private slept = false
  private quiet = 0
  private playAt = PLAY_AFTER
  private last = new Map<string, number>()
  private time = 0
  private goal: number | null = null
  private leap: { to: number; air?: (seconds: number) => void } | null = null
  private pointer = { x: 0, y: 0, age: 99 }
  private toPhase: Phase | null = null

  private held: {
    x: number
    y: number
    /** The grabbed spot in the drawing of the book, unturned. */
    gx: number
    gy: number
    v: number
    px: number
    py: number
    vx: number
    swing: number
  } | null = null

  private before = { x: 0, y: 0, yaw: 0, mouth: '', a: '', b: '' }
  /** The pose of this and of the last frame, to know how fast everything moves. */
  private moved: { now: Pose; last: Pose; dt: number } | null = null
  private momentum: { age: number; of: Array<[path: string, speed: number]> } = { age: 0, of: [] }
  private lag = {
    ribbon: new Spring(0, 1.9, 0.28),
    curl: new Spring(0, 2.6, 0.24),
    sprout: new Spring(0, 2.8, 0.22),
    scarf: new Spring(0, 1.5, 0.34),
    flare: new Spring(0, 1.3, 0.4),
    sway: new Spring(0, 1.3, 0.35),
    tassel: new Spring(0, 1.7, 0.2),
    floatX: new Spring(0, 0.9, 0.5),
    floatY: new Spring(0, 0.8, 0.45),
    armX: new Spring(0, 3.6, 0.5),
    armY: new Spring(0, 3.6, 0.45),
    mouth: new Spring(1, 5, 0.5),
    a: new Spring(1, 5, 0.5),
    b: new Spring(1, 5, 0.5),
  }

  constructor(options: ActorOptions) {
    this.options = options
    this.phase = options.phase
    this.rng = options.rng ?? Math.random
    this.bounds = options.bounds ?? [-200, 200]
    this.fx = new Fx(this.rng)
    this.idle = new Idle(this.rng)
    this.pose = posture('stand', this.phase, options.x ?? 0, options.dir ?? 1)
    this.shown = copyPose(this.pose)
    this.skeleton = solve(this.phase, this.shown)
    this.begin('idle')
  }

  get state(): State {
    return this.machine.current
  }
  get x() {
    return this.pose.x
  }
  get dir(): Side {
    const yaw = (((this.pose.yaw % 360) + 540) % 360) - 180
    return yaw < 0 ? -1 : 1
  }
  /** Seconds into the current choreography. */
  get clock() {
    return this.timeline?.totalTime() ?? 0
  }

  // What the app tells Nota ------------------------------------------------------------------

  /** Any input on the device: play ends, sleep ends. */
  input() {
    this.quiet = 0
    this.playAt = PLAY_AFTER
    if (this.state === 'sleep') this.request('wake')
    else if (this.state === 'play') this.begin(this.machine.next())
  }
  /** The pointer or the last touch, in Nota's world. */
  lookAt(x: number, y: number) {
    this.pointer = { x, y, age: 0 }
  }
  enterFrom(x: number, to: number) {
    this.placeAt(x, to < x ? -1 : 1)
    if (this.machine.request('enter')) this.begin('enter', { to })
  }
  /** Stands there at once, for where nobody sees it. */
  placeAt(x: number, dir: Side) {
    this.machine.reset()
    this.stop()
    this.fx.clear()
    Object.assign(this.pose, posture('stand', this.phase, x, dir))
    this.settled = 'stand'
    this.sitting = false
    this.forget()
    this.begin('idle')
  }
  walkTo(x: number) {
    this.goal = clamp(x, ...this.bounds)
    this.request('walk')
  }
  /** Leaps there; `air` is called when it takes off, for whoever moves the ground. */
  hopTo(x: number, air?: (seconds: number) => void) {
    this.leap = { to: x, air }
    this.request('hop')
  }
  /** Reads its own book until told otherwise. */
  read(on: boolean) {
    if (on) this.request('read')
    else this.released(this.machine.release('read'))
  }
  wait(on: boolean) {
    if (on) this.request('wait')
    else this.released(this.machine.release('wait'))
  }
  talk(on: boolean) {
    if (on) this.request('talk')
    else this.released(this.machine.release('talk'))
  }
  /** Right; `inARow` counts this one. */
  right(inARow = 1) {
    const party = streakParty(inARow)
    if (party) this.request('streak', { streak: party })
    else this.request('right')
  }
  /** One certain celebration, for the playground. */
  rightAs(variant: number) {
    this.request('right', { variant })
  }
  wrong() {
    this.request('wrong')
  }
  /** One certain way of waiting, for the playground. */
  waitAs(variant: number) {
    this.wanted = variant
    if (this.machine.request('wait') || (this.state === 'wait' && this.sitting)) this.begin('wait')
  }
  play(variant?: number) {
    this.request('play', variant === undefined ? {} : { variant })
  }
  sleep() {
    this.request('sleep')
  }
  wake() {
    if (this.state === 'sleep') this.request('wake')
  }
  touch(zone: Zone) {
    if (this.state === 'levelUp') return this.skip()
    if (this.state === 'sleep') return this.wake()
    if (zone === 'head') this.request('pat')
    else if (zone === 'belly') this.request('poke')
    else this.request('five', { variant: (zone === 'a') === (this.dir === 1) ? 1 : 0 })
  }
  levelUp(to: Phase) {
    this.toPhase = to
    this.request('levelUp')
  }
  /** A tap during a level up goes straight to the new form. */
  skip() {
    if (this.state !== 'levelUp') return
    // If the old form still shows, the flash covers the change and fades from there.
    if (this.toPhase !== null) this.pose.flash = 1
    this.grow()
    this.run(proud, 'stand', { variant: 0 })
  }
  setPhase(phase: Phase) {
    this.toPhase = phase
    this.grow()
    this.begin(this.state === 'drag' ? 'drag' : this.machine.current)
  }

  grab(x: number, y: number) {
    if (!this.machine.request('drag')) return
    const { shown: p } = this
    const lean = (p.body.lean * Math.PI) / 180
    const root = { x: p.x + p.body.x, y: this.skeleton.body[5] }
    const [dx, dy] = [x - root.x, y - root.y]
    this.held = {
      x,
      y,
      gx: dx * Math.cos(lean) + dy * Math.sin(lean),
      gy: -dx * Math.sin(lean) + dy * Math.cos(lean),
      v: 0,
      px: x,
      py: y,
      vx: 0,
      swing: p.body.lean,
    }
    this.begin('drag')
  }
  dragTo(x: number, y: number) {
    if (this.held) Object.assign(this.held, { px: x, py: y })
  }
  /** Lets go. `floor`: where the ground is from now on, seen from the old one (− is higher). */
  release(floor = 0) {
    if (!this.held) return
    const { vx } = this.held
    // The pose takes over exactly what was on the screen.
    const s = this.shown
    Object.assign(this.pose, { x: s.x, lift: Math.min(0, s.lift - floor) })
    this.before.y -= floor
    Object.assign(this.pose.body, s.body)
    Object.assign(this.pose.fa, s.fa)
    Object.assign(this.pose.fb, s.fb)
    this.held = null
    this.moved = null
    this.machine.request('drop')
    this.begin('drop', { vx })
  }

  // Choreographies ---------------------------------------------------------------------------

  private request(state: State, o: Partial<Options> = {}) {
    if (this.machine.request(state)) this.begin(state, o)
  }
  private released(next: State | null) {
    if (next) this.begin(next)
  }
  private pick(name: string, count: number, wanted?: number) {
    const i = wanted ?? another(count, this.last.get(name), this.rng)
    this.last.set(name, i)
    return i
  }

  private begin(state: State, o: Partial<Options> = {}) {
    // An answer cuts a level up short, but the new form has been earned.
    if (this.doing === 'levelUp' && state !== 'levelUp' && this.toPhase !== null) {
      this.pose.flash = 1
      this.grow()
    }
    this.doing = state
    if (state !== 'wait' && state !== 'read') this.sitting = false
    if (state !== 'sleep') this.slept = false
    const v = (name: string, list: Clip[]) => {
      const variant = this.pick(name, list.length, o.variant)
      return [list[variant] ?? idle, { ...o, variant }] as const
    }
    const run = (clip: Clip, rest: Posture = 'stand', options: Partial<Options> = o) =>
      this.run(clip, rest, { variant: 0, ...options })
    switch (state) {
      case 'idle':
        // Plays again after a little rest, not at once.
        this.playAt = Math.max(PLAY_AFTER, this.quiet + 3 + this.rng() * 5)
        return run(idle)
      case 'enter':
        return run(enter)
      case 'walk':
        return run(walk, 'stand', { to: this.goal ?? this.pose.x })
      case 'wait':
        if (!this.sitting) {
          this.sitting = true
          return run(sit, 'sit')
        }
        o.variant = this.wanted
        this.wanted = undefined
        return run(v('wait', waiting)[0], 'sit')
      case 'read':
        if (!this.sitting) {
          this.sitting = true
          return run(sit, 'sit')
        }
        return run(reading, 'sit')
      case 'hop':
        return run(hop, 'stand', { to: this.leap?.to ?? this.pose.x, air: this.leap?.air })
      case 'talk':
        return run(talk)
      case 'right': {
        const [clip, options] = v('right', right)
        return run(clip, 'stand', options)
      }
      case 'streak':
        return run(streak)
      case 'wrong':
        return run(v('wrong', wrong)[0])
      case 'play': {
        const [clip, options] = v('play', play)
        return run(clip, 'stand', options)
      }
      case 'sleep':
        if (!this.slept) {
          this.slept = true
          return run(fallAsleep, 'floor')
        }
        return run(asleep, 'floor')
      case 'wake':
        return run(wake)
      case 'drag':
        return run(dangle, 'dangle')
      case 'drop':
        return run(drop)
      case 'pat':
        return run(pat)
      case 'poke':
        return run(poke)
      case 'five':
        return run(five)
      case 'levelUp':
        return run(levelUp, 'stand', { grow: () => this.grow() })
    }
  }

  private run(clip: Clip, rest: Posture, o: Options) {
    this.stop()
    this.takeOver()
    const { pose, phase, rng } = this
    let dir = this.dir
    if (o.to !== undefined && Math.abs(o.to - pose.x) > 1) dir = o.to < pose.x ? -1 : 1
    // Room for a moonwalk: away from the nearer edge.
    if (clip === play[6]) dir = pose.x > (this.bounds[0] + this.bounds[1]) / 2 ? 1 : -1
    const end = o.to ?? pose.x
    const score = new Score({
      phase,
      dir,
      x: pose.x,
      rest: posture(rest, phase, end, dir),
      now: copyPose(pose),
      rng,
      fx: (draw) => draw(this.fx, this.me(dir)),
    })
    clip(score, o)
    this.settled = rest
    this.timeline = score.compile(pose, () => (this.over = true))
    this.options.onState?.(this.state, `${o.variant}`)
  }
  /** The next choreography starts from what is seen, and with the speed it has. */
  private takeOver() {
    const m = this.moved
    if (!m || this.held) return
    this.moved = null
    this.momentum = { age: 0, of: [] }
    for (const path of HEAVY) {
      const [o, name] = holder(this.pose, path)
      const now = read(m.now, path)
      const speed = (now - read(m.last, path)) / m.dt
      o[name] = now
      if (Math.abs(speed) > 1) this.momentum.of.push([path, speed])
    }
  }
  private coast(p: Pose, dt: number) {
    const m = this.momentum
    if (!m.of.length) return
    m.age += dt
    if (m.age > RUN_OUT * 9) return void (m.of = [])
    const along = m.age * Math.exp(-m.age / RUN_OUT)
    for (const [path, speed] of m.of) {
      const [o, name] = holder(p, path)
      o[name] = (o[name] ?? 0) + speed * along
    }
    // Neither feet nor book go through the floor.
    p.lift = Math.min(0, p.lift)
    p.fa.y = Math.min(0, p.fa.y)
    p.fb.y = Math.min(0, p.fb.y)
  }
  private stop() {
    this.timeline?.kill()
    this.timeline = null
    this.over = false
  }
  private me(dir: Side): Me {
    const { x, lift } = this.shown
    const { near } = this.skeleton
    return {
      x,
      lift,
      dir,
      h: BUILD[this.phase].h + hipHeight(this.phase),
      w: BUILD[this.phase].w,
      hand: (which) => this.skeleton.arms[which === 'near' ? near : near === 'a' ? 'b' : 'a'].end,
    }
  }
  private grow() {
    const to = this.toPhase
    this.toPhase = null
    if (to === null || to === this.phase) return
    this.phase = to
    this.painter = null
    this.options.onPhase?.(this.phase)
  }

  // Every frame ------------------------------------------------------------------------------

  tick(seconds: number) {
    // After a pause of the page nothing should leap.
    const dt = Math.min(seconds, 0.1)
    if (dt <= 0) return
    this.time += dt
    this.quiet += dt
    this.pointer.age += dt
    if (this.playful && this.state === 'idle' && this.quiet > this.playAt && !this.machine.studying)
      this.request('play')
    if (this.sleepy && this.quiet > SLEEP_AFTER && this.state !== 'sleep' && !this.machine.studying)
      this.request('sleep')

    if (this.timeline) {
      this.timeline.totalTime(this.timeline.totalTime() + dt, false)
      if (this.over) this.finish()
    }
    // Feet stop going round once the front shows again.
    if (
      this.pose.orbit &&
      this.pose.lift === 0 &&
      roundOf(this.pose.yaw, 1) > 0.999 &&
      this.calm() > 0.9
    )
      this.pose.orbit = 0

    const shown = copyPose(this.pose)
    this.coast(shown, dt)
    this.moved = { last: this.moved?.now ?? shown, now: copyPose(shown), dt }
    if (this.held) this.hang(shown, dt)
    const trail = this.follow(shown, dt)
    this.idle.apply(
      shown,
      dt,
      this.held ? 0 : this.calm(),
      this.settled,
      this.state === 'sleep' && this.slept,
      this.look(),
    )
    this.fx.step(dt)
    this.shown = shown
    this.skeleton = solve(this.phase, shown)
    this.trail = trail
    this.draw()
  }
  private trail: Trail | null = null
  draw() {
    if (this.painter && this.trail) this.painter.paint(this.shown, this.trail, this.fx)
  }

  private finish() {
    this.over = false
    if (this.state === 'drag') return this.begin('drag')
    if (this.state === 'sleep') return this.begin('sleep')
    this.goal = this.state === 'walk' ? null : this.goal
    this.begin(this.machine.next())
  }
  private calm() {
    return CALM[this.state] ?? 0
  }
  private look() {
    const { h, faceY } = BUILD[this.phase]
    const dx = this.pointer.x - this.pose.x
    const dy = this.pointer.y - (this.pose.lift - hipHeight(this.phase) - h * faceY)
    const far = Math.hypot(dx, dy) || 1
    const reach = Math.min(1, far / 110)
    const listening = this.state === 'idle' || this.state === 'talk' || this.state === 'wait'
    const weight = listening
      ? clamp(1.4 - this.pointer.age / 3, 0, 1) * (this.state === 'wait' ? 0.5 : 1)
      : 0
    return { x: (dx / far) * reach, y: (dy / far) * reach, weight }
  }

  /** Hanging from the pointer like a pendulum. */
  private hang(p: Pose, dt: number) {
    const h = this.held
    if (!h) return
    const pull = 1 - Math.exp(-dt * 26)
    const [ox, vx] = [h.x, h.vx]
    h.x += (h.px - h.x) * pull
    h.y += (h.py - h.y) * pull
    h.vx = (h.x - ox) / dt
    const length = 95
    const push = clamp((h.vx - vx) / dt, -9000, 9000)
    const steps = Math.max(1, Math.ceil(dt * 120))
    for (let i = 0; i < steps; i++) {
      const a = (h.swing * Math.PI) / 180
      const acc = (-1500 * Math.sin(a) + push * Math.cos(a) * 0.55) / length
      h.v = (h.v + ((acc * 180) / Math.PI) * (dt / steps)) * Math.exp((-2.4 * dt) / steps)
      h.swing = clamp(h.swing + h.v * (dt / steps), -62, 62)
    }
    const a = (h.swing * Math.PI) / 180
    const start = p.x
    p.body.lean = h.swing
    p.body.x = 0
    p.x = h.x - (h.gx * Math.cos(a) - h.gy * Math.sin(a))
    p.lift = h.y - (h.gx * Math.sin(a) + h.gy * Math.cos(a)) - p.body.y + hipHeight(this.phase)
    // Not through the floor.
    p.lift = Math.min(0, p.lift)
    // Legs hang on: they swing a little further than the body.
    const legs = (clamp(h.swing + h.v * 0.03, -70, 70) * Math.PI) / 180
    for (const f of [p.fa, p.fb]) {
      f.x = p.x + (f.x - start) - Math.sin(legs) * hipHeight(this.phase)
      f.y -= (1 - Math.cos(legs)) * hipHeight(this.phase)
    }
  }

  /** Bookmark, scarf, cape, tassel, letters and gloves follow the body with their springs. */
  private follow(p: Pose, dt: number): Trail {
    const { lag, before: b } = this
    const top = BUILD[this.phase].h * 0.9
    const lean = (p.body.lean * Math.PI) / 180
    const x = p.x + p.body.x + Math.sin(lean) * top
    const y = p.lift + p.body.y - top * p.body.sq
    const turned = ((((p.yaw - b.yaw) % 360) + 540) % 360) - 180
    const vx = clamp((x - b.x) / dt, -900, 900)
    const vy = clamp((y - b.y) / dt, -900, 900)
    const vr = clamp(turned / dt, -900, 900)
    const wind = Math.sin(this.time * 1.7) * 2.2 + Math.sin(this.time * 2.9 + 1) * 1.2
    if (p.mouth !== b.mouth) lag.mouth.x = 0
    if (p.ha !== b.a) lag.a.x = 0
    if (p.hb !== b.b) lag.b.x = 0
    this.before = { x, y, yaw: p.yaw, mouth: p.mouth, a: p.ha, b: p.hb }
    const loose = p.loose * (this.held ? 0.4 : 1)
    const ax = clamp(lag.armX.step(-vx * 0.028, dt), -9, 9) * loose
    const ay = clamp(lag.armY.step(-vy * 0.026, dt), -10, 10) * loose
    for (const arm of [p.a, p.b]) {
      arm.x += ax
      arm.y += ay
      arm.turn += ax * 1.2
    }
    p.body.skew = clamp(p.body.skew - vx * 0.006, -7, 7)
    return {
      ribbon: clamp(lag.ribbon.step(-vx * 0.07 - vy * 0.035 - vr * 0.04 + wind, dt), -48, 48),
      curl: clamp(lag.curl.step(-vx * 0.04 - vy * 0.045 - vr * 0.03 + wind * 1.4, dt), -38, 38),
      sprout: clamp(lag.sprout.step(-vx * 0.07 + vr * 0.02 + wind * 0.6, dt), -38, 38),
      scarf: clamp(lag.scarf.step(-vx * 0.05 + vy * 0.09 - vr * 0.05 + wind, dt), -60, 60),
      flare: clamp(
        lag.flare.step(
          vy * 0.0022 + Math.abs(vr) * 0.0011 + Math.abs(vx) * 0.0009 + wind * 0.01,
          dt,
        ),
        -0.5,
        0.9,
      ),
      sway: clamp(lag.sway.step(-vx * 0.07 + wind, dt), -32, 32),
      tassel: clamp(lag.tassel.step(vx * 0.12 - vr * 0.06, dt), -75, 75),
      floatX: clamp(lag.floatX.step(-vx * 0.2, dt), -60, 60),
      floatY: clamp(lag.floatY.step(-vy * 0.12, dt), -40, 40),
      mouth: lag.mouth.step(1, dt),
      a: lag.a.step(1, dt),
      b: lag.b.step(1, dt),
      time: this.time,
    }
  }
  private forget() {
    for (const s of Object.values(this.lag)) s.set(0)
    this.lag.mouth.set(1)
    this.lag.a.set(1)
    this.lag.b.set(1)
    this.moved = null
    this.momentum.of = []
    const { x, yaw, mouth, ha, hb } = this.pose
    this.before = { x, y: 0, yaw, mouth, a: ha, b: hb }
  }

  destroy() {
    this.stop()
    this.painter = null
  }
}
