import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { dueToday, useOverview } from '@/features/study/overviewStore'
import { useSession } from '@/features/study/sessionStore'
import type { Phase } from '../art/phases'
import { advanceFocus, clock, leftOf } from '../help/focus'
import { mayNudge } from '../help/nag'
import { neglected } from '../help/neglect'
import { keptPhase } from '../help/xp'
import { placeBubble, type Box } from '../place/placement'
import type { Painter } from '../rig/painter'
import { Puppet } from '../rig/Puppet'
import { Bubble, type Say } from './Bubble'
import { mapOf, screenOf, useBuddy, type BuddySize, type Screen } from './buddyStore'
import { countAnswers, useLevel } from './levelStore'
import { playTune } from './sounds'
import { Stage } from './stage'
import { compareNow } from './subjects'
import { useNow } from './useNow'

const SCALE: Record<BuddySize, number> = { small: 0.75, normal: 1, large: 1.25 }
/** About 140 px tall on a desktop, 80 px on a phone. */
const pixels = (size: BuddySize) => Math.round((window.innerWidth < 768 ? 80 : 140) * SCALE[size])

/** What Nota says by itself goes away again after this. */
const NUDGE_MS = 14_000
const today = () => new Date().toDateString()

/** Waits for the points of a new device, so that Nota does not grow in front of an old friend. */
export function Buddy({ userId }: { userId: string }) {
  const reached = useBuddy((s) => s.reached[userId])
  const { xp, settled } = useLevel()
  const [late, setLate] = useState(false)
  const overviewAt = useOverview((s) => s.loadedAt)

  useEffect(() => {
    void useLevel.getState().load(userId)
  }, [userId, overviewAt])
  useEffect(() => countAnswers(), [])
  useEffect(() => {
    const id = setTimeout(() => setLate(true), 6000)
    return () => clearTimeout(id)
  }, [])

  if (reached === undefined && !settled && !late) return null
  return <Nota userId={userId} first={keptPhase(reached === undefined ? (xp ?? 0) : 0, reached)} />
}

function Nota({ userId, first }: { userId: string; first: Phase }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const screen = screenOf(pathname) as Screen
  const openMap = mapOf(pathname)
  const { size, play, sleep, focus, kept } = useBuddy()
  const xp = useLevel((s) => s.xp)
  // Later ages come through the stage, which plays the change.
  const [start] = useState(first)
  const [phase, setPhase] = useState(start)
  const [say, setSay] = useState<Say | null>(null)
  const [byKey, setByKey] = useState(false)

  const clip = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const scale = useRef<SVGGElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const badge = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const painter = useRef<Painter | null>(null)
  const stage = useRef<Stage | null>(null)
  const box = useRef<Box>({ x: -200, y: -200, w: 0, h: 0 })
  const live = useRef({ screen, say, typed: 0 })
  useLayoutEffect(() => {
    live.current.screen = screen
    live.current.say = say
  })

  /** Button, badge and bubble go where Nota goes, without a render. */
  const layout = useCallback(() => {
    const b = box.current
    const put = (el: HTMLElement | null, x: number, y: number) => {
      if (el) el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`
    }
    put(button.current, b.x, b.y)
    if (button.current) {
      button.current.style.width = `${b.w}px`
      button.current.style.height = `${b.h}px`
    }
    if (badge.current) {
      const w = badge.current.offsetWidth
      const x = Math.max(6, Math.min(window.innerWidth - w - 6, b.x + b.w / 2 - w / 2))
      put(badge.current, x, Math.max(6, b.y - 32))
    }
    const el = bubble.current
    if (!el) return
    const v = window.visualViewport
    const view = {
      x: v?.offsetLeft ?? 0,
      y: v?.offsetTop ?? 0,
      w: v?.width ?? window.innerWidth,
      h: v?.height ?? window.innerHeight,
    }
    // With enough space above Nota the bubble stays there, however long its content gets.
    const above = b.y - view.y - 22
    el.style.setProperty('--room', `${Math.floor(above > 300 ? above : view.h - 16)}px`)
    const p = placeBubble(b, { w: el.offsetWidth, h: el.offsetHeight }, view)
    put(el, p.x, p.y)
    el.dataset.side = p.side
    const beside = Math.max(20, Math.min(el.offsetHeight - 20, b.y + b.h * 0.35 - p.y))
    el.style.setProperty('--tail', `${p.side === 'above' ? p.tail : beside}px`)
  }, [])

  const close = useCallback(() => {
    const inside = bubble.current?.contains(document.activeElement)
    setSay(null)
    if (inside) button.current?.focus({ preventScroll: true })
  }, [])
  /** Opens the bubble with new words, and moves its mouth to them. */
  const speak = useCallback((next: Say, viaKey = false) => {
    setByKey(viaKey)
    setSay(next)
    stage.current?.say()
  }, [])

  const onPainter = useCallback((p: Painter | null) => {
    painter.current = p
    stage.current?.setPainter(p)
  }, [])

  // The stage lives as long as Nota is shown.
  useEffect(() => {
    if (!clip.current || !svg.current || !scale.current) return
    const s = new Stage({
      parts: { clip: clip.current, svg: svg.current, scale: scale.current },
      phase: start,
      onPhase: setPhase,
      onMove: (b) => {
        box.current = b
        layout()
      },
      onTap: () => {
        playTune('tap')
        if (live.current.say) setSay(null)
        else speak({ kind: 'menu' })
      },
      kept: () => useBuddy.getState().kept[live.current.screen],
      onKept: (place) => {
        const { kept, set } = useBuddy.getState()
        set({ kept: { ...kept, [live.current.screen]: place } })
      },
    })
    stage.current = s
    s.setPainter(painter.current)
    if (import.meta.env.DEV) Object.assign(window, { nota: s })
    return () => {
      s.destroy()
      stage.current = null
    }
  }, [start, layout, speak])

  // Size, habits, place ------------------------------------------------------------------------
  const running = focus?.part === 'focus' && focus.endsAt !== null
  useEffect(() => {
    const fit = () => stage.current?.setSize(pixels(size))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [size])
  useEffect(
    () => stage.current?.setHabits(play && !running, sleep && !running),
    [play, sleep, running],
  )
  useEffect(() => stage.current?.read(running), [running])
  const placed = kept[screen] !== undefined
  // The page rises in first; a dragged Nota is where it should be already.
  useEffect(() => stage.current?.seek(500), [screen, openMap])
  useEffect(() => {
    if (!placed) stage.current?.seek(0)
  }, [placed])

  // A new screen, a new conversation.
  const [shownOn, setShownOn] = useState(pathname)
  if (shownOn !== pathname) {
    setShownOn(pathname)
    if (say && say.kind !== 'breakDone' && say.kind !== 'focusDone') setSay(null)
  }

  // Growing up ---------------------------------------------------------------------------------
  useEffect(() => {
    if (xp === null) return
    const { reached, reach } = useBuddy.getState()
    const before = reached[userId]
    const now = keptPhase(xp, before)
    if (before === now) return
    reach(userId, now)
    if (before === undefined) return stage.current?.actor.setPhase(now)
    stage.current?.levelUp(now)
    playTune('levelUp')
    const id = setTimeout(() => {
      // Not over a card the student is thinking about.
      if (live.current.screen !== 'study') speak({ kind: 'grew', phase: now })
    }, 4200)
    return () => clearTimeout(id)
  }, [xp, userId, speak])

  // Study sessions -----------------------------------------------------------------------------
  useEffect(() => {
    let inARow = 0
    const asking = (s: ReturnType<typeof useSession.getState>) => !!s.current && !s.finished
    const from = useSession.getState()
    if (asking(from)) stage.current?.wait(true)
    const stop = useSession.subscribe((s, p) => {
      if (s.history.length === p.history.length + 1 && s.mapId === p.mapId) {
        const rating = s.history.at(-1)?.rating
        if (rating === 1) {
          inARow = 0
          stage.current?.wrong()
          playTune('wrong')
        } else if (rating !== 2) {
          stage.current?.right(++inARow)
          playTune('right')
        }
      } else if (s.history.length < p.history.length) inARow = 0
      // An answer ends the waiting; the next card begins it again after the reaction.
      if (asking(s) !== asking(p) || (asking(s) && s.history !== p.history))
        stage.current?.wait(asking(s))
    })
    const s = stage.current
    return () => {
      stop()
      s?.wait(false)
    }
  }, [])

  // The focus timer ----------------------------------------------------------------------------
  useEffect(() => {
    if (!focus || focus.endsAt === null) return
    const tick = () => {
      const next = advanceFocus(focus, Date.now())
      if (next.focus === focus) return
      useBuddy.getState().set({ focus: next.focus })
      if (!next.event) return
      playTune('timer')
      speak({ kind: next.event })
    }
    const id = setInterval(tick, 500)
    return () => clearInterval(id)
  }, [focus, speak])

  // Speaking up, rarely ------------------------------------------------------------------------
  useEffect(() => {
    if (screen !== 'home' && screen !== 'library') return
    const typed = () => void (live.current.typed = Date.now())
    window.addEventListener('keydown', typed, { passive: true, capture: true })
    let alive = true
    const look = async () => {
      const b = useBuddy.getState()
      const may = () =>
        mayNudge({
          now: Date.now(),
          lastNudge: useBuddy.getState().lastNudge,
          focusing: useBuddy.getState().focus !== null,
          studying: false,
          bubbleOpen: live.current.say !== null,
          sinceTyping: (Date.now() - live.current.typed) / 1000,
        }) &&
        !document.hidden &&
        !document.querySelector('dialog[open], [role=menu], [role=dialog]')
      if (!may()) return
      const groups = await compareNow(userId)
      const { data } = useOverview.getState()
      if (!alive || !data || !may()) return
      const fresh = (key: string) => b.told[key] !== today()
      const left = groups && neglected(groups, Date.now(), b.snoozed)
      const due = dueToday(data).reviews
      const next: [string, Say] | null =
        left && fresh(left.key)
          ? [left.key, { kind: 'neglected', group: left, nudge: true }]
          : due >= 5 && fresh('due')
            ? ['due', { kind: 'due', count: due, nudge: true }]
            : null
      if (!next) return
      const told = Object.fromEntries(Object.entries(b.told).filter(([, day]) => day === today()))
      b.set({ lastNudge: Date.now(), told: { ...told, [next[0]]: today() } })
      speak(next[1])
    }
    const soon = setTimeout(() => void look(), 9000)
    const id = setInterval(() => void look(), 45_000)
    return () => {
      alive = false
      clearTimeout(soon)
      clearInterval(id)
      window.removeEventListener('keydown', typed, { capture: true })
    }
  }, [screen, userId, speak])

  // What nobody asked for goes away by itself, unless it is being read.
  const unasked = say !== null && 'nudge' in say
  useEffect(() => {
    if (!unasked) return
    let id: ReturnType<typeof setTimeout>
    const later = () => {
      id = setTimeout(() => {
        if (bubble.current?.matches(':hover, :focus-within')) later()
        else setSay(null)
      }, NUDGE_MS)
    }
    later()
    return () => clearTimeout(id)
  }, [unasked])

  // The bubble ---------------------------------------------------------------------------------
  const open = say !== null
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      // A dialog on top is closed first.
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      e.stopPropagation()
      e.preventDefault()
      close()
    }
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('[data-buddy]')) setSay(null)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onDown, true)
    }
  }, [open, close])
  useLayoutEffect(() => {
    layout()
    const el = bubble.current
    if (!el) return
    const watch = new ResizeObserver(layout)
    watch.observe(el)
    const v = window.visualViewport
    v?.addEventListener('resize', layout)
    v?.addEventListener('scroll', layout)
    return () => {
      watch.disconnect()
      v?.removeEventListener('resize', layout)
      v?.removeEventListener('scroll', layout)
    }
  }, [open, focus, layout])

  return (
    <div
      data-buddy
      // Shortcuts of the page (space, digits, delete …) are not meant while the bubble is used.
      onKeyDown={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
      }}
    >
      <div ref={clip} className="pointer-events-none fixed inset-0 z-[35] print:hidden">
        <svg
          ref={svg}
          width={1}
          height={1}
          aria-hidden
          className="absolute top-0 left-0 overflow-visible will-change-transform"
        >
          <g ref={scale}>
            <g
              pointerEvents="auto"
              style={{ cursor: 'grab', touchAction: 'none' } satisfies CSSProperties}
              onPointerDown={(e) => stage.current?.down(e.nativeEvent)}
              // Neither the focus nor the selection of the page changes.
              onMouseDown={(e) => e.preventDefault()}
              onContextMenu={(e) => e.preventDefault()}
            >
              <Puppet phase={phase} onPainter={onPainter} />
            </g>
          </g>
        </svg>
      </div>
      <button
        ref={button}
        type="button"
        aria-label={t('buddy.open')}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => (open ? close() : speak({ kind: 'menu' }, true))}
        className="pointer-events-none fixed top-0 left-0 z-[36] rounded-neo print:hidden"
      />
      {focus && !open && <FocusBadge ref={badge} />}
      {say && (
        <Bubble
          ref={bubble}
          say={say}
          setSay={setSay}
          close={close}
          focusFirst={byKey}
          userId={userId}
          phase={phase}
          screen={screen}
          openMap={openMap}
        />
      )}
    </div>
  )
}

/** The time that is left, above Nota's head. */
function FocusBadge({ ref }: { ref: React.Ref<HTMLDivElement> }) {
  const focus = useBuddy((s) => s.focus)
  const time = useNow()
  if (!focus) return null
  return (
    <div
      ref={ref}
      dir="ltr"
      className={`pointer-events-none fixed top-0 left-0 z-[35] rounded-full border-2 border-line px-2 font-mono text-xs leading-5 font-bold print:hidden ${
        focus.part === 'focus' ? 'bg-surface text-ink' : 'bg-ch-mint text-on-color'
      }`}
    >
      {clock(leftOf(focus, time))}
    </div>
  )
}
