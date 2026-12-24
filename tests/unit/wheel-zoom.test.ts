import { describe, expect, it } from 'vitest'
import { wheelZoomFactor, zoomAround } from '@/lib/wheelZoom'

describe('zooming with a touchpad or a wheel', () => {
  it('doubles the size within a short pinch', () => {
    let zoom = 1
    for (let i = 0; i < 12; i += 1) zoom *= wheelZoomFactor({ deltaY: -5, deltaMode: 0 })
    expect(zoom).toBeGreaterThan(2)
  })

  it('keeps one notch of a wheel to a moderate step, in pixels and in lines', () => {
    for (const e of [{ deltaY: -120, deltaMode: 0 }, { deltaY: -3, deltaMode: 1 }]) {
      expect(wheelZoomFactor(e)).toBeGreaterThan(1.15)
      expect(wheelZoomFactor(e)).toBeLessThan(1.35)
    }
  })

  it('goes back exactly and holds the point under the pointer', () => {
    expect(wheelZoomFactor({ deltaY: 9, deltaMode: 0 }) * wheelZoomFactor({ deltaY: -9, deltaMode: 0 })).toBeCloseTo(1)
    const at = { x: 300, y: 200 }
    const view = { x: 40, y: -60, zoom: 0.5 }
    const next = zoomAround(view, at, 1.5)
    const flow = (v: typeof view) => [(at.x - v.x) / v.zoom, (at.y - v.y) / v.zoom]
    flow(next).forEach((n, i) => expect(n).toBeCloseTo(flow(view)[i] ?? NaN))
  })
})
