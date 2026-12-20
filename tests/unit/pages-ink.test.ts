import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  MAX_STROKE_POINTS,
  PAGE_INK_LIMIT_BYTES,
  PAGE_INK_WARN_BYTES,
  checkInkQuota,
  createStrokeRecord,
  decodeStrokePoints,
  encodeStrokePoints,
  simplifyPoints,
  totalInkBytes,
  type StrokePoint,
} from '@/features/pages/ink/strokeCodec'
import {
  buildEllipsePoints,
  buildRectPoints,
  buildTrianglePoints,
  recognizeShape,
} from '@/features/pages/ink/shapeRecognize'
import { hitTestStroke, hitTestStrokes, strokesInLasso } from '@/features/pages/ink/hitTest'
import {
  canvasTouchAction,
  createPalmRejectionState,
  decidePointerAction,
  releasePointer,
} from '@/features/pages/ink/palmRejection'
import {
  appendDrawingStroke,
  appendSketchStroke,
  deleteDrawingStrokes,
  readDrawingStrokes,
  readSketchStrokes,
} from '@/features/pages/ink/inkDoc'

describe('strokeCodec', () => {
  it('round-trips points with < 0.1px coordinate error', () => {
    const pts: StrokePoint[] = [
      { x: 10.24, y: 20.76, p: 0.2 },
      { x: 15.81, y: 25.12, p: 0.5 },
      { x: 42.33, y: 99.67, p: 0.9 },
      { x: -12.44, y: 0.05, p: 0.1 },
    ]
    const decoded = decodeStrokePoints(encodeStrokePoints(pts))
    expect(decoded).toHaveLength(pts.length)
    for (let i = 0; i < pts.length; i += 1) {
      expect(Math.abs(decoded[i]!.x - pts[i]!.x)).toBeLessThan(0.1)
      expect(Math.abs(decoded[i]!.y - pts[i]!.y)).toBeLessThan(0.1)
      expect(Math.abs(decoded[i]!.p - pts[i]!.p)).toBeLessThan(0.01)
    }
  })

  it('preserves endpoints and enforces MAX_STROKE_POINTS = 4000', () => {
    const noisy: StrokePoint[] = []
    for (let i = 0; i < 6500; i += 1) {
      noisy.push({
        x: i * 0.5,
        y: Math.sin(i * 0.17) * 14 + Math.cos(i * 0.05) * 8,
        p: 0.5,
      })
    }
    const simplified = simplifyPoints(noisy, 0.05, MAX_STROKE_POINTS)
    expect(simplified.length).toBeLessThanOrEqual(MAX_STROKE_POINTS)
    expect(simplified[0]).toEqual(noisy[0])
    expect(simplified[simplified.length - 1]).toEqual(noisy[noisy.length - 1])
  })

  it('enforces ink quota warn (80%) and block (100%) thresholds', () => {
    expect(checkInkQuota(0)).toBe('ok')
    expect(checkInkQuota(PAGE_INK_WARN_BYTES - 1)).toBe('ok')
    expect(checkInkQuota(PAGE_INK_WARN_BYTES)).toBe('warn')
    expect(checkInkQuota(PAGE_INK_LIMIT_BYTES - 1)).toBe('warn')
    expect(checkInkQuota(PAGE_INK_LIMIT_BYTES)).toBe('blocked')
  })
})

describe('shapeRecognize', () => {
  it('snaps a noisy straight line', () => {
    const pts: StrokePoint[] = []
    for (let i = 0; i <= 20; i += 1) {
      pts.push({ x: 20 + i * 10, y: 50 + Math.sin(i * 1.3) * 2.2, p: 0.5 })
    }
    const res = recognizeShape(pts)
    expect(res?.kind).toBe('line')
    expect(res?.points).toHaveLength(2)
  })

  it('snaps a single-stroke arrow', () => {
    const shaft: StrokePoint[] = []
    for (let i = 0; i <= 15; i += 1) {
      shaft.push({ x: 10 + i * 10, y: 100, p: 0.5 })
    }
    const head: StrokePoint[] = [
      { x: 150, y: 92, p: 0.5 },
      { x: 138, y: 84, p: 0.5 },
    ]
    const res = recognizeShape([...shaft, ...head])
    expect(res?.kind).toBe('arrow')
  })

  it('snaps a rectangle, ellipse, and triangle', () => {
    const densify = (corners: StrokePoint[], steps = 10): StrokePoint[] => {
      const out: StrokePoint[] = []
      for (let i = 0; i < corners.length - 1; i += 1) {
        const a = corners[i]!
        const b = corners[i + 1]!
        for (let s = 0; s < steps; s += 1) {
          const t = s / steps
          out.push({
            x: a.x + (b.x - a.x) * t + Math.sin(s * 2) * 1.5,
            y: a.y + (b.y - a.y) * t + Math.cos(s * 2) * 1.5,
            p: 0.5,
          })
        }
      }
      out.push(corners[corners.length - 1]!)
      return out
    }

    expect(recognizeShape(densify(buildRectPoints(20, 20, 180, 120)))?.kind).toBe('rect')
    expect(recognizeShape(buildEllipsePoints(120, 120, 70, 50, 0.5, 48))?.kind).toBe('ellipse')
    expect(
      recognizeShape(
        densify(
          buildTrianglePoints(
            { x: 100, y: 20, p: 0.5 },
            { x: 190, y: 150, p: 0.5 },
            { x: 20, y: 150, p: 0.5 },
          ),
          12,
        ),
      )?.kind,
    ).toBe('triangle')
  })

  it('returns null on an open S-curve freehand stroke', () => {
    const wave: StrokePoint[] = []
    for (let i = 0; i <= 30; i += 1) {
      wave.push({ x: i * 8, y: 100 + Math.sin(i * 0.4) * 45, p: 0.5 })
    }
    expect(recognizeShape(wave)).toBeNull()
  })
})

describe('hitTest & lasso', () => {
  it('detects eraser hits scaled by zoom and lasso containment', () => {
    const s1 = createStrokeRecord({
      id: 's1',
      tool: 'pen',
      color: 'ink-blue',
      size: 2,
      points: [
        { x: 10, y: 10, p: 0.5 },
        { x: 60, y: 10, p: 0.5 },
      ],
    })
    const s2 = createStrokeRecord({
      id: 's2',
      tool: 'pen',
      color: 'ink-red',
      size: 2,
      points: [
        { x: 200, y: 200, p: 0.5 },
        { x: 240, y: 220, p: 0.5 },
      ],
    })

    // Zoomed out -> larger hit tolerance in canvas coordinates
    expect(hitTestStroke(s1, 35, 25, { radius: 10, zoom: 0.5 })).toBe(true)
    expect(hitTestStroke(s1, 35, 25, { radius: 10, zoom: 2 })).toBe(false)
    expect(hitTestStrokes([s1, s2], 35, 11)).toEqual(['s1'])

    const box: StrokePoint[] = [
      { x: 0, y: 0, p: 0.5 },
      { x: 100, y: 0, p: 0.5 },
      { x: 100, y: 100, p: 0.5 },
      { x: 0, y: 100, p: 0.5 },
    ]
    expect(strokesInLasso([s1, s2], box)).toEqual(['s1'])
  })
})

describe('palmRejection', () => {
  it('locks out touch after pen is seen and respects stylusOnly preference', () => {
    let st = createPalmRejectionState(false)
    expect(canvasTouchAction(st, true)).toBe('none')

    const penDown = decidePointerAction(st, { pointerId: 1, pointerType: 'pen' }, true)
    expect(penDown.allowDraw).toBe(true)
    st = releasePointer(penDown.nextState, 1)
    expect(st.activePointerId).toBeNull()
    expect(st.penSeen).toBe(true)
    expect(canvasTouchAction(st, true)).toBe('pan-x pan-y pinch-zoom')

    const touchAfterPen = decidePointerAction(st, { pointerId: 2, pointerType: 'touch' }, true)
    expect(touchAfterPen.allowDraw).toBe(false)

    const stylusOnlyState = createPalmRejectionState(true)
    expect(decidePointerAction(stylusOnlyState, { pointerId: 3, pointerType: 'touch' }, true).allowDraw).toBe(false)
    expect(decidePointerAction(stylusOnlyState, { pointerId: 4, pointerType: 'mouse' }, true).allowDraw).toBe(true)
  })
})

describe('Yjs CRDT ink merge & 5,000-stroke benchmark', () => {
  it('merges concurrent inline & sketch strokes safely', () => {
    const docA = new Y.Doc()
    const docB = new Y.Doc()

    const s1 = createStrokeRecord({
      id: 'st-1',
      tool: 'pen',
      color: 'palette',
      size: 2,
      points: [
        { x: 0, y: 0, p: 0.5 },
        { x: 40, y: 40, p: 0.6 },
      ],
    })
    appendDrawingStroke(docA, 'draw-1', s1)
    appendSketchStroke(docA, s1)

    // Sync initial state to B
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA))

    // Concurrent: A adds s2, B deletes s1 and adds s3
    const s2 = createStrokeRecord({
      id: 'st-2',
      tool: 'highlighter',
      color: 'yellow',
      size: 6,
      points: [
        { x: 10, y: 20, p: 0.5 },
        { x: 80, y: 20, p: 0.5 },
      ],
    })
    const s3 = createStrokeRecord({
      id: 'st-3',
      tool: 'pencil',
      color: 'ink-green',
      size: 2,
      points: [
        { x: 50, y: 50, p: 0.4 },
        { x: 90, y: 80, p: 0.7 },
      ],
    })

    appendDrawingStroke(docA, 'draw-1', s2)
    deleteDrawingStrokes(docB, 'draw-1', new Set(['st-1']))
    appendDrawingStroke(docB, 'draw-1', s3)

    const updA = Y.encodeStateAsUpdate(docA)
    const updB = Y.encodeStateAsUpdate(docB)
    Y.applyUpdate(docA, updB)
    Y.applyUpdate(docB, updA)

    const idsA = readDrawingStrokes(docA, 'draw-1').map((s) => s.id).sort()
    const idsB = readDrawingStrokes(docB, 'draw-1').map((s) => s.id).sort()
    expect(idsA).toEqual(['st-2', 'st-3'])
    expect(idsB).toEqual(['st-2', 'st-3'])
    expect(readSketchStrokes(docB).map((s) => s.id)).toEqual(['st-1'])
  })

  it('encodes and decodes 5,000 strokes quickly within ink quota', () => {
    const t0 = performance.now()
    const strokes = []
    for (let i = 0; i < 5000; i += 1) {
      const ox = (i % 50) * 18
      const oy = Math.floor(i / 50) * 18
      const pts: StrokePoint[] = []
      for (let k = 0; k < 20; k += 1) {
        pts.push({ x: ox + k * 0.9, y: oy + Math.sin(k * 0.6) * 4, p: 0.4 + (k % 5) * 0.1 })
      }
      strokes.push(
        createStrokeRecord({
          id: `b-${i}`,
          tool: i % 4 === 0 ? 'highlighter' : 'pen',
          color: 'palette',
          size: 2,
          points: pts,
          simplify: false,
        }),
      )
    }
    const tEncode = performance.now()
    let totalDecoded = 0
    for (let i = 0; i < strokes.length; i += 1) {
      totalDecoded += decodeStrokePoints(strokes[i]!.pts).length
    }
    const tDecode = performance.now()
    const bytes = totalInkBytes(strokes)

    // eslint-disable-next-line no-console
    console.log(
      `[ink-benchmark] 5000 strokes: encode=${(tEncode - t0).toFixed(1)}ms decode=${(tDecode - tEncode).toFixed(1)}ms total=${(tDecode - t0).toFixed(1)}ms bytes=${bytes} (${(bytes / 1024).toFixed(1)} KB)`,
    )

    expect(totalDecoded).toBe(5000 * 20)
    expect(bytes).toBeLessThan(PAGE_INK_LIMIT_BYTES)
    expect(tDecode - t0).toBeLessThan(5000)
  })
})
