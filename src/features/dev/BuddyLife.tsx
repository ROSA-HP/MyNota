import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { PHASES, type Phase } from '@/features/buddy/art/phases'
import { Actor, type Zone } from '@/features/buddy/life/actor'
import { PLAYS } from '@/features/buddy/life/clips/play'
import type { Painter } from '@/features/buddy/rig/painter'
import { Puppet } from '@/features/buddy/rig/Puppet'

/** Development only: Nota's playground (gate 2). Every state, slowly if you like. */

const WIDTH = 900
const HEIGHT = 400
const GROUND = 340
const EDGE = 330

/** Order of `waiting` in `life/clips/study.ts`. */
const WAITS = ['Cross legs, tap', 'Chin on hand', 'Tiny watch', 'Flip own pages', 'Just look']
const RIGHTS = ['Full turn', 'Star jump', 'Fist up', 'Three hops', 'Surprise']

/** Buttons are marked, so that pressing one does not count as input that ends a play. */
function Press({
  on,
  children,
  active,
}: {
  on: () => void
  children: ReactNode
  active?: boolean
}) {
  return (
    <button
      type="button"
      data-control
      onClick={on}
      className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-semibold ${active ? 'bg-ink text-paper' : 'bg-surface'}`}
    >
      {children}
    </button>
  )
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-32 text-sm font-semibold opacity-70">{title}</span>
      {children}
    </div>
  )
}

/**
 * For the console: `buddyFilm(a => a.play(1), { every: 0.2, count: 24 })` pauses the page and lays
 * the frames of a movement side by side, the only honest way to look at a fast one.
 */
function film(a: Actor, stage: SVGSVGElement | null) {
  return (
    start: (a: Actor) => void,
    {
      from = 0,
      every = 0.1,
      count = 24,
      columns = 8,
      box = '-150 -290 300 310',
      follow = true,
    } = {},
  ) => {
    if (!stage) return
    document.getElementById('film')?.remove()
    const sheet = document.createElement('div')
    sheet.id = 'film'
    sheet.style.cssText = `position:fixed;inset:0;z-index:99;background:#fdf8ee;display:grid;grid-template-columns:repeat(${columns},1fr);align-content:start;font:11px monospace`
    start(a)
    const run = (seconds: number) => {
      for (let t = 0; t < seconds - 1e-6; t += 1 / 60) a.tick(1 / 60)
    }
    run(from)
    for (let i = 0; i < count; i++) {
      run(i ? every : 1 / 60)
      const copy = stage.cloneNode(true) as SVGSVGElement
      const [x = 0, ...rest] = box.split(' ').map(Number)
      copy.setAttribute('viewBox', [x + (follow ? a.x : 0), ...rest].join(' '))
      copy.setAttribute('class', '')
      const cell = document.createElement('div')
      cell.style.cssText = 'border:1px solid #0002'
      cell.append(copy, `${(from + i * every).toFixed(2)} ${a.state}`)
      sheet.append(cell)
    }
    document.body.append(sheet)
  }
}

export function BuddyLife() {
  const stage = useRef<SVGSVGElement>(null)
  const actor = useRef<Actor | null>(null)
  const big = useRef<Painter | null>(null)
  const small = useRef<Painter | null>(null)
  const pace = useRef({ speed: 1, slow: false, paused: false })
  const drag = useRef<{ x: number; y: number; zone: Zone | null; moved: boolean } | null>(null)
  const inARow = useRef(0)
  const bones = useRef(false)
  const [dark, setDark] = useState(false)
  const [phase, setPhase] = useState<Phase>(3)
  const [speed, setSpeed] = useState(1)
  const [slow, setSlow] = useState(false)
  const [paused, setPaused] = useState(false)
  const [skeleton, setSkeleton] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [talking, setTalking] = useState(false)
  const label = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const a = new Actor({
      phase: 3,
      bounds: [-EDGE, EDGE],
      onPhase: setPhase,
    })
    actor.current = a
    a.painter = big.current
    Object.assign(window, { buddy: a, buddyPace: pace.current, buddyFilm: film(a, stage.current) })
    let last = performance.now()
    let frame = 0
    const loop = (now: number) => {
      const { speed, slow, paused } = pace.current
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (!paused) a.tick(dt * speed * (slow ? 0.2 : 1))
      draw(a)
      frame = requestAnimationFrame(loop)
    }
    const draw = (a: Actor) => {
      small.current?.paint({ ...a.shown }, undefined, a.fx)
      if (label.current)
        label.current.textContent = `State: ${a.state} · ${a.clock.toFixed(2)} s · phase ${a.phase}`
    }
    a.enterFrom(-WIDTH / 2 - 80, 0)
    frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      a.destroy()
      actor.current = null
    }
  }, [])

  // Any input on the device ends play and sleep; the controls of this page do not count.
  useEffect(() => {
    const input = (e: Event) => {
      if ((e.target as Element | null)?.closest?.('[data-control]')) return
      actor.current?.input()
    }
    const types = ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const
    types.forEach((t) => window.addEventListener(t, input, { passive: true }))
    return () => types.forEach((t) => window.removeEventListener(t, input))
  }, [])

  const onPainter = useCallback((p: Painter | null) => {
    big.current = p
    if (p) p.showBones = bones.current
    if (actor.current) {
      actor.current.painter = p
      actor.current.draw()
    }
  }, [])
  const onSmall = useCallback((p: Painter | null) => void (small.current = p), [])

  const place = (e: PointerEvent) => {
    const box = stage.current?.getBoundingClientRect()
    if (!box) return { x: 0, y: 0 }
    const scale = WIDTH / box.width
    return {
      x: (e.clientX - box.left) * scale - WIDTH / 2,
      y: (e.clientY - box.top) * scale - GROUND,
    }
  }
  const zoneAt = (target: Element, y: number): Zone | null => {
    const hand = target.closest<SVGElement>('[data-zone=hand]')
    if (hand) return hand.dataset.rig === 'hand-a' ? 'a' : 'b'
    if (!target.closest('[data-part=nota]')) return null
    const a = actor.current
    return a && y < a.skeleton.at(0, -a.skeleton.build.h * 0.72).y ? 'head' : 'belly'
  }
  const down = (e: PointerEvent<SVGSVGElement>) => {
    const p = place(e)
    const zone = zoneAt(e.target as Element, p.y)
    drag.current = { ...p, zone, moved: false }
    if (zone) e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    const p = place(e)
    const a = actor.current
    a?.lookAt(p.x, p.y)
    const d = drag.current
    if (!d?.zone || !a) return
    if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) > 6) {
      d.moved = true
      a.grab(d.x, d.y)
    }
    if (d.moved) a.dragTo(p.x, p.y)
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    const a = actor.current
    drag.current = null
    if (!d || !a) return
    if (d.moved) a.release()
    else if (d.zone) a.touch(d.zone)
    else a.walkTo(place(e).x)
  }

  /** Picked up by its top, swung about, let go. */
  const carry = (a: Actor) => {
    const { x, y } = a.skeleton.at(0, -a.skeleton.build.h * 0.9)
    a.grab(x, y)
    let t = 0
    let last = performance.now()
    const go = (now: number) => {
      if (actor.current !== a || a.state !== 'drag') return
      const { speed, slow, paused } = pace.current
      if (!paused) t += (Math.min(100, now - last) / 1000) * speed * (slow ? 0.2 : 1)
      last = now
      a.dragTo(x + Math.sin(t * 5) * 110, y - Math.min(110, t * 300))
      if (t > 2.4) a.release()
      else requestAnimationFrame(go)
    }
    requestAnimationFrame(go)
  }

  const act = (run: (a: Actor) => void) => {
    if (actor.current) run(actor.current)
  }
  return (
    <div className="flex flex-col gap-3" dir="ltr">
      <svg
        ref={stage}
        viewBox={`${-WIDTH / 2} ${-GROUND} ${WIDTH} ${HEIGHT}`}
        className={`w-full max-w-5xl touch-none rounded-2xl border-2 border-ink select-none ${dark ? 'bg-[#1a1d25] text-white' : 'bg-white'}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <path
          d={`M${-WIDTH / 2} 1H${WIDTH / 2}`}
          stroke="currentColor"
          strokeWidth={2}
          opacity={0.25}
        />
        <Puppet key={phase} phase={phase} onPainter={onPainter} />
      </svg>
      <div className="flex flex-wrap items-center gap-6">
        <p ref={label} className="w-72 font-mono text-sm" data-testid="buddy-state" />
        <div className="flex items-center gap-2 text-sm">
          80 px tall, as on phones:
          <svg
            viewBox="-450 -266 900 286"
            width={384}
            height={122}
            className={dark ? 'rounded-xl bg-[#1a1d25]' : 'rounded-xl bg-white'}
          >
            <Puppet key={phase} phase={phase} onPainter={onSmall} />
          </svg>
        </div>
      </div>
      <Group title="Speed">
        <input
          data-control
          type="range"
          aria-label="Speed"
          min={0.1}
          max={2}
          step={0.1}
          value={speed}
          onChange={(e) => {
            const v = Number(e.target.value)
            pace.current.speed = v
            setSpeed(v)
          }}
        />
        <span className="w-10 text-sm">{speed.toFixed(1)}×</span>
        <Press active={slow} on={() => setSlow((pace.current.slow = !slow))}>
          Slow motion (⅕)
        </Press>
        <Press active={paused} on={() => setPaused((pace.current.paused = !paused))}>
          {paused ? 'Go on' : 'Pause'}
        </Press>
        <Press on={() => act((a) => a.tick(1 / 60))}>One frame</Press>
        <Press
          active={skeleton}
          on={() => {
            bones.current = !skeleton
            if (actor.current?.painter) actor.current.painter.showBones = !skeleton
            actor.current?.draw()
            setSkeleton(!skeleton)
          }}
        >
          Show skeleton
        </Press>
        <Press active={dark} on={() => setDark(!dark)}>
          Dark ground
        </Press>
      </Group>
      <Group title="Phase">
        {PHASES.map((p) => (
          <Press key={p} active={p === phase} on={() => act((a) => a.setPhase(p))}>
            {p}
          </Press>
        ))}
        <Press on={() => act((a) => a.levelUp(((a.phase % 5) + 1) as Phase))}>Level up</Press>
      </Group>
      <Group title="Moving">
        <Press on={() => act((a) => a.enterFrom(-WIDTH / 2 - 80, 0))}>Enter from the left</Press>
        <Press on={() => act((a) => a.enterFrom(WIDTH / 2 + 80, 0))}>Enter from the right</Press>
        <Press on={() => act((a) => a.walkTo(-300))}>Walk left</Press>
        <Press on={() => act((a) => a.walkTo(300))}>Walk right</Press>
        <Press on={() => act((a) => a.walkTo(a.x + 60 * a.dir))}>A few steps</Press>
      </Group>
      <Group title="Studying">
        <Press
          active={waiting}
          on={() =>
            act((a) => {
              a.wait(!waiting)
              setWaiting(!waiting)
            })
          }
        >
          Wait for an answer
        </Press>
        {WAITS.map((name, i) => (
          <Press
            key={name}
            on={() =>
              act((a) => {
                setWaiting(true)
                a.waitAs(i)
              })
            }
          >
            Waiting: {name}
          </Press>
        ))}
        {RIGHTS.map((name, i) => (
          <Press
            key={name}
            on={() =>
              act((a) => {
                setWaiting(false)
                a.rightAs(i)
              })
            }
          >
            Right: {name}
          </Press>
        ))}
        <Press
          on={() =>
            act((a) => {
              setWaiting(false)
              inARow.current++
              a.right(inARow.current)
            })
          }
        >
          Right (counts the streak)
        </Press>
        {([3, 5, 10] as const).map((n) => (
          <Press key={n} on={() => act((a) => a.right(n))}>
            {n} in a row
          </Press>
        ))}
        <Press
          on={() =>
            act((a) => {
              setWaiting(false)
              inARow.current = 0
              a.wrong()
            })
          }
        >
          Wrong answer
        </Press>
      </Group>
      <Group title="Playing">
        {PLAYS.map((name, i) => (
          <Press key={name} on={() => act((a) => a.play(i))}>
            {name}
          </Press>
        ))}
      </Group>
      <Group title="More">
        <Press
          active={talking}
          on={() =>
            act((a) => {
              a.talk(!talking)
              setTalking(!talking)
            })
          }
        >
          Talk
        </Press>
        <Press on={() => act((a) => a.sleep())}>Sleep</Press>
        <Press on={() => act((a) => a.wake())}>Wake</Press>
        <Press on={() => act(carry)}>Drag and drop</Press>
        <Press on={() => act((a) => a.touch('head'))}>Pat the top</Press>
        <Press on={() => act((a) => a.touch('belly'))}>Poke the belly</Press>
        <Press on={() => act((a) => a.touch(a.dir === 1 ? 'b' : 'a'))}>High five</Press>
      </Group>
      <p className="max-w-3xl text-sm opacity-70">
        On the stage: drag Nota and let go, tap its top, belly or a glove, tap the empty ground to
        send it there. Leave the page alone for 10 seconds and it plays, for 90 and it sleeps.
      </p>
    </div>
  )
}
