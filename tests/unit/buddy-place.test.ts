import { describe, expect, it } from 'vitest'
import {
  bodyBox,
  choose,
  inTheWay,
  keep,
  keptSpot,
  overlap,
  placeBubble,
  spotBox,
  wayTo,
  type Box,
  type Scene,
} from '@/features/buddy/place/placement'

const scene = (over: Partial<Scene> = {}): Scene => ({
  w: 1280,
  h: 800,
  rtl: false,
  perches: [],
  hard: [],
  soft: [],
  size: 140,
  ...over,
})
const inside = (b: Box, s: { w: number; h: number }) =>
  b.x >= 0 && b.y >= 0 && b.x + b.w <= s.w && b.y + b.h <= s.h
const card = { x: 300, y: 260, w: 680, h: 300 }

describe('finding its place', () => {
  it('stands on the edge of the study card, at the end of the reading direction', () => {
    const s = scene({ perches: [{ kind: 'edge', box: card }] })
    const spot = choose(s)
    expect(spot).toMatchObject({ y: 260, peek: false, perch: 0 })
    expect(spot.x).toBeGreaterThan(800)
    expect(choose({ ...s, rtl: true }).x).toBeLessThan(480)
  })
  it('peeks through a gap between the buttons', () => {
    const phone = { w: 375, h: 812, size: 80, perches: [], hard: [], soft: [] }
    const usual = choose(scene(phone))
    expect(usual.peek).toBe(true)
    const button = { x: usual.x - 40, y: 770, w: 80, h: 42 }
    const spot = choose(scene({ ...phone, controls: [button] }))
    expect(spot.peek).toBe(true)
    expect(Math.abs(spot.x - usual.x)).toBeGreaterThan(40)
  })
  it('prefers an edge to a corner, whichever comes first on the page', () => {
    const page = { x: 0, y: 61, w: 1280, h: 739 }
    const s = scene({
      perches: [
        { kind: 'corner', box: page },
        { kind: 'edge', box: card },
      ],
    })
    expect(choose(s).perch).toBe(1)
  })
  it('takes the other end if a button is in the first', () => {
    const undo = { x: 880, y: 200, w: 100, h: 40 }
    const spot = choose(scene({ perches: [{ kind: 'edge', box: card }], hard: [undo] }))
    expect(spot.peek).toBe(false)
    expect(overlap(bodyBox(spot.x, spot.y, 140), undo)).toBe(0)
  })
  it('stands in the empty margin beside a page, and not in one that is too narrow', () => {
    const page = { x: 400, y: 80, w: 600, h: 1400 }
    const spot = choose(scene({ perches: [{ kind: 'margin', box: page }] }))
    expect(spot.x).toBeGreaterThan(1000)
    expect(spot.y).toBeGreaterThan(780)
    const wide = { x: 40, y: 80, w: 1200, h: 1400 }
    expect(choose(scene({ perches: [{ kind: 'margin', box: wide }] })).peek).toBe(true)
  })
  it('prefers a corner without text over one with text', () => {
    const list = { x: 0, y: 60, w: 1280, h: 1000 }
    const text = { x: 900, y: 500, w: 380, h: 300 }
    const spot = choose(scene({ perches: [{ kind: 'corner', box: list }], soft: [text] }))
    expect(spot.x).toBeLessThan(200)
    expect(spot.peek).toBe(false)
  })
  it('peeks over the lower edge if everything is full, above a bar if there is one', () => {
    const full = { x: 0, y: 0, w: 1280, h: 800 }
    const s = scene({ perches: [{ kind: 'corner', box: full }], soft: [full] })
    expect(choose(s)).toMatchObject({ peek: true, clip: 800 })
    const bar = { x: 0, y: 740, w: 1280, h: 60 }
    const spot = choose({ ...s, hard: [bar] })
    expect(spot).toMatchObject({ peek: true, clip: 740 })
    expect(overlap(spotBox(spot, 140), bar)).toBe(0)
  })
  it('never leaves the window and never covers a toolbar, wherever they are', () => {
    let seed = 5
    const rnd = (a: number, b: number) => {
      seed = (seed * 16807) % 2147483647
      return a + ((b - a) * seed) / 2147483647
    }
    for (let i = 0; i < 400; i++) {
      const w = rnd(320, 1900)
      const h = rnd(480, 1100)
      const box = () => ({ x: rnd(-50, w), y: rnd(-50, h), w: rnd(20, w), h: rnd(20, 500) })
      const s = scene({
        w,
        h,
        rtl: i % 2 === 0,
        size: w < 768 ? 80 : 140,
        perches: [
          { kind: 'edge', box: box() },
          { kind: 'margin', box: box() },
          { kind: 'corner', box: box() },
        ],
        hard: [
          { x: 0, y: 0, w, h: 60 },
          { x: rnd(0, w), y: rnd(60, h), w: 160, h: 44 },
        ],
      })
      const spot = choose(s)
      const seen = spotBox(spot, s.size)
      expect(inside(seen, { w, h: h + 0.01 })).toBe(true)
      if (!spot.peek) expect(inTheWay(spot, s, false)).toBe(false)
    }
  })
})

describe('being in the way', () => {
  const spot = { x: 1200, y: 790, peek: false, clip: null, perch: null }
  const near = { x: 1150, y: 700, w: 100, h: 60 }
  it('steps aside for menus and the caret, even where the student put it', () => {
    expect(inTheWay(spot, scene({ hard: [near] }), true)).toBe(true)
    expect(inTheWay(spot, scene(), true)).toBe(false)
  })
  it('stays on content only where the student put it', () => {
    expect(inTheWay(spot, scene({ soft: [near] }), false)).toBe(true)
    expect(inTheWay(spot, scene({ soft: [near] }), true)).toBe(false)
  })
})

describe('moving', () => {
  const at = (x: number, y = 790, peek = false) => ({
    x,
    y,
    peek,
    clip: peek ? 800 : null,
    perch: null,
  })
  it('walks on the same ground, hops to another height or over what is in between', () => {
    expect(wayTo(at(200), at(900), scene())).toBe('walk')
    expect(wayTo(at(200), at(900, 400), scene())).toBe('hop')
    expect(wayTo(at(200), at(203), scene())).toBe('stay')
    expect(wayTo(at(200), at(900, 850, true), scene())).toBe('hop')
    const bar = { x: 500, y: 740, w: 100, h: 50 }
    expect(wayTo(at(200), at(900), scene({ hard: [bar] }))).toBe('hop')
  })
  it('remembers a place in a way that fits every window', () => {
    const k = keep(1200, 400, { w: 1280, h: 800 })
    expect(keptSpot(k, { w: 1280, h: 800, size: 140 })).toMatchObject({ x: 1200, y: 400 })
    const small = keptSpot(k, { w: 360, h: 640, size: 80 })
    expect(inside(bodyBox(small.x, small.y, 80), { w: 360, h: 640 })).toBe(true)
    const wild = keptSpot({ fx: 1, fy: 0 }, { w: 360, h: 640, size: 80 })
    expect(inside(bodyBox(wild.x, wild.y, 80), { w: 360, h: 640 })).toBe(true)
  })
})

describe('the bubble', () => {
  it('is always in the window', () => {
    for (const [w, h] of [
      [360, 640],
      [768, 1024],
      [1280, 800],
      [1280, 420],
    ] as const)
      for (let x = 0; x <= w; x += w / 9)
        for (let y = 80; y <= h; y += h / 7) {
          const size = { w: Math.min(330, w - 16), h: Math.min(380, h - 16) }
          const b = placeBubble(bodyBox(x, y, 80), size, { x: 0, y: 0, w, h })
          expect(inside({ ...b, ...size }, { w, h })).toBe(true)
        }
  })
  it('is above Nota with its tail at Nota, or beside it', () => {
    const view = { x: 0, y: 0, w: 1280, h: 800 }
    const nota = bodyBox(1200, 790, 140)
    const b = placeBubble(nota, { w: 320, h: 300 }, view)
    expect(b.side).toBe('above')
    expect(b.x + b.tail).toBeCloseTo(1200)
    expect(placeBubble(bodyBox(1200, 300, 140), { w: 320, h: 300 }, view).side).toBe('left')
    expect(placeBubble(bodyBox(100, 300, 140), { w: 320, h: 300 }, view).side).toBe('right')
  })
})
