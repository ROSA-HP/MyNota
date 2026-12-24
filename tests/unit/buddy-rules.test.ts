import { describe, expect, it } from 'vitest'
import { PHASES } from '@/features/buddy/art/phases'
import { Actor, PLAY_AFTER, SLEEP_AFTER } from '@/features/buddy/life/actor'
import { play } from '@/features/buddy/life/clips/play'
import { right } from '@/features/buddy/life/clips/study'
import {
  another,
  isLasting,
  Machine,
  RANK,
  STATES,
  streakParty,
} from '@/features/buddy/life/machine'

const actor = (states: string[] = []) =>
  new Actor({
    phase: 3,
    bounds: [-300, 300],
    onState: (s, detail) => states.push(`${s} ${detail}`),
  })
const run = (a: Actor, seconds: number) => {
  for (let i = 0; i < seconds * 30; i++) a.tick(1 / 30)
}

describe('priorities', () => {
  it('drag > answer > level up > walk > talking > study wait > play > idle > sleep', () => {
    const order = [
      'drag',
      'right',
      'levelUp',
      'walk',
      'talk',
      'wait',
      'play',
      'idle',
      'sleep',
    ] as const
    order.forEach((s, i) => {
      const lower = order[i + 1]
      if (lower) expect(RANK[s]).toBeGreaterThan(RANK[lower])
    })
    expect(RANK.wrong).toBe(RANK.right)
    expect(RANK.streak).toBe(RANK.right)
  })
  it('never lets a lower one cut a higher one', () => {
    for (const now of STATES)
      for (const want of STATES) {
        // Resting: whatever is asked for may start.
        if (now === 'idle' || now === 'sleep') continue
        const m = new Machine()
        m.current = now
        const starts = m.request(want)
        if (RANK[want] < RANK[now]) expect([now, want, starts]).toEqual([now, want, false])
        if (RANK[want] > RANK[now]) expect([now, want, starts]).toEqual([now, want, true])
        expect(m.current).toBe(starts ? want : now)
      }
  })
  it('goes back to waiting after a poke, and stops waiting after an answer', () => {
    const m = new Machine()
    m.request('wait')
    m.request('poke')
    expect(m.next()).toBe('wait')
    m.request('right')
    expect(m.next()).toBe('idle')
  })
  it('puts its own book away for a card, and takes it up again', () => {
    const m = new Machine()
    m.request('read')
    expect(m.studying).toBe(true)
    expect(m.request('wait')).toBe(true)
    expect(m.request('read')).toBe(false)
    expect(m.release('wait')).toBe('read')
    expect(m.release('read')).toBe('idle')
    expect(m.studying).toBe(false)
  })
  it('does a level up and a walk later instead of forgetting them', () => {
    const m = new Machine()
    m.request('right')
    expect(m.request('walk')).toBe(false)
    expect(m.request('levelUp')).toBe(false)
    expect([m.next(), m.next(), m.next()]).toEqual(['levelUp', 'walk', 'idle'])
  })
  it('knows what ends by itself', () => {
    expect(STATES.filter(isLasting)).toEqual([
      'idle',
      'wait',
      'read',
      'sleep',
      'drag',
      'talk',
    ])
  })
})

describe('variety', () => {
  it('never picks the same twice in a row, and everything sooner or later', () => {
    const seen = new Set<number>()
    let last: number | undefined
    for (let i = 0; i < 300; i++) {
      const n = another(5, last, Math.random)
      expect(n).not.toBe(last)
      seen.add((last = n))
    }
    expect(seen.size).toBe(5)
    expect(right).toHaveLength(5)
    expect(play).toHaveLength(8)
  })
  it('celebrates right answers differently each time', () => {
    const states: string[] = []
    const a = actor(states)
    for (let i = 0; i < 12; i++) {
      a.right(1)
      run(a, 3)
    }
    const cheers = states.filter((s) => s.startsWith('right'))
    expect(cheers).toHaveLength(12)
    cheers.forEach((s, i) => expect(s).not.toBe(cheers[i - 1]))
  })
  it('throws a party for 3, 5 and 10 in a row', () => {
    expect([1, 2, 3, 4, 5, 6, 9, 10, 13, 15, 20].map(streakParty)).toEqual([
      null,
      null,
      3,
      null,
      5,
      null,
      null,
      10,
      null,
      5,
      10,
    ])
  })
})

describe('left alone', () => {
  it('plays after ten seconds, and any input ends it', () => {
    const a = actor()
    run(a, PLAY_AFTER - 0.5)
    expect(a.state).toBe('idle')
    run(a, 1)
    expect(a.state).toBe('play')
    a.input()
    expect(a.state).toBe('idle')
  })
  it('sleeps after ninety seconds and wakes on input', () => {
    const a = actor()
    run(a, SLEEP_AFTER + 12)
    expect(a.state).toBe('sleep')
    a.input()
    expect(a.state).toBe('wake')
    run(a, 3)
    expect(a.state).toBe('idle')
  })
  it('tells when it leaves the ground, once per hop, also after turning round', () => {
    for (const to of [200, -200]) {
      const a = actor()
      const air: number[] = []
      a.hopTo(to, (seconds) => air.push(seconds))
      run(a, 3)
      expect(air).toHaveLength(1)
      expect(air[0]).toBeGreaterThan(0.4)
      expect(a.x).toBeCloseTo(to, 1)
      expect(a.shown.lift).toBe(0)
    }
  })
  it('reads through a focus timer without playing or sleeping', () => {
    const states: string[] = []
    const a = actor(states)
    a.read(true)
    run(a, SLEEP_AFTER + 20)
    expect(states.every((s) => /^(idle|read) /.test(s))).toBe(true)
    expect(a.shown.items.book.size).toBeGreaterThan(1)
    a.read(false)
    run(a, 1)
    expect(a.shown.items.book.size).toBeLessThan(0.05)
  })
  it('neither plays nor sleeps beside an open study card', () => {
    const states: string[] = []
    const a = actor(states)
    a.wait(true)
    run(a, SLEEP_AFTER + 20)
    expect(states.every((s) => /^(idle|wait) /.test(s))).toBe(true)
  })
})

describe('level up', () => {
  it('takes about two and a half seconds and ends in the new form', () => {
    const a = actor()
    for (const p of PHASES.slice(3)) {
      a.levelUp(p)
      run(a, 1.2)
      expect(a.phase).toBe(p - 1)
      run(a, 1.5)
      expect([a.phase, a.state]).toEqual([p, 'idle'])
    }
  })
  it('is skipped with a tap', () => {
    const a = actor()
    a.levelUp(4)
    run(a, 0.3)
    a.touch('belly')
    expect(a.phase).toBe(4)
    run(a, 1.2)
    expect(a.state).toBe('idle')
  })
})
