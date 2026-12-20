import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  DEFAULT_ARROW_STYLE,
  parseAnnotation,
  resolveInkCss,
  type AnnotationItem,
} from '@/features/pages/annotations/schema'
import {
  anchorPoint,
  bestAnchorSides,
  buildArrowPath,
  dashArrayFor,
} from '@/features/pages/annotations/geometry'
import {
  deleteAnnotation,
  listAnnotations,
  nextAnnotationZ,
  upsertAnnotation,
} from '@/features/pages/annotations/annDoc'
import { PageUndoCoordinator } from '@/features/pages/annotations/annUndo'
import { appendDrawingStroke, readDrawingStrokes } from '@/features/pages/ink/inkDoc'
import { createStrokeRecord } from '@/features/pages/ink/strokeCodec'

describe('annotations schema & geometry', () => {
  it('validates annotation items and resolves semantic ink CSS variables', () => {
    const item = parseAnnotation({
      id: 'ann-1',
      type: 'arrow',
      from: { kind: 'block', uid: 'u1', side: 'right' },
      to: { kind: 'cell', uid: 'c2', side: 'left' },
      style: DEFAULT_ARROW_STYLE,
    })
    expect(item?.type).toBe('arrow')
    expect(parseAnnotation({ id: '', type: 'arrow' })).toBeNull()
    expect(resolveInkCss('palette')).toContain('--nb-a')
    expect(resolveInkCss('ink-red')).toBe('var(--ink-red)')
    expect(resolveInkCss('yellow')).toBe('var(--ch-yellow)')
  })

  it('computes anchor points, best sides, and arrow SVG paths', () => {
    const a = { x: 0, y: 0, w: 100, h: 40 }
    const b = { x: 220, y: 0, w: 100, h: 40 }
    const sides = bestAnchorSides(a, b)
    expect(sides).toEqual({ from: 'right', to: 'left' })

    const p1 = anchorPoint(a, sides.from)
    const p2 = anchorPoint(b, sides.to)
    expect(p1).toEqual({ x: 100, y: 20 })
    expect(p2).toEqual({ x: 220, y: 20 })

    expect(buildArrowPath(p1, p2, 'straight').d).toBe('M 100 20 L 220 20')
    expect(buildArrowPath(p1, p2, 'auto', 'right', 'left').d).toContain('C ')
    expect(buildArrowPath(p1, p2, 'elbow', 'right', 'left').d).toContain('L ')
    expect(dashArrayFor('dashed')).toBe('7 5')
    expect(dashArrayFor('solid')).toBeUndefined()
  })
})

describe('Yjs annotations CRDT & PageUndoCoordinator', () => {
  it('merges concurrent annotations across two docs and interleaves text/ann/ink undo', () => {
    const docA = new Y.Doc()
    const docB = new Y.Doc()

    const a1: AnnotationItem = {
      id: 'a1',
      type: 'note',
      z: 1,
      locked: false,
      color: 'yellow',
      anchor: { kind: 'point', side: 'auto', dx: 0, dy: 0, x: 40, y: 60 },
      text: 'Remember this!',
      size: 44,
      rotation: 0,
      width: 180,
      createdAt: 1,
      updatedAt: 1,
    }
    const a2: AnnotationItem = {
      id: 'a2',
      type: 'label',
      z: nextAnnotationZ([a1]),
      locked: false,
      color: 'palette',
      anchor: { kind: 'block', uid: 'u1', side: 'top', dx: 0, dy: -8 },
      text: 'Key step',
      size: 44,
      rotation: 0,
      width: 120,
      createdAt: 2,
      updatedAt: 2,
    }

    upsertAnnotation(docA, a1)
    upsertAnnotation(docB, a2)
    const updA = Y.encodeStateAsUpdate(docA)
    const updB = Y.encodeStateAsUpdate(docB)
    Y.applyUpdate(docA, updB)
    Y.applyUpdate(docB, updA)

    expect(listAnnotations(docA).map((x) => x.id)).toEqual(['a1', 'a2'])
    expect(listAnnotations(docB).map((x) => x.id)).toEqual(['a1', 'a2'])
    deleteAnnotation(docA, 'a2')
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA))
    expect(listAnnotations(docB).map((x) => x.id)).toEqual(['a1'])

    // Interleaved undo across text, ann, and ink
    const docU = new Y.Doc()
    let textUndos = 0
    let textRedos = 0
    const coord = new PageUndoCoordinator(docU, {
      onTextUndo: () => {
        textUndos += 1
        return true
      },
      onTextRedo: () => {
        textRedos += 1
        return true
      },
    })

    coord.recordAction('text')
    upsertAnnotation(docU, a1)
    appendDrawingStroke(
      docU,
      'd1',
      createStrokeRecord({
        id: 'sk1',
        tool: 'pen',
        color: 'palette',
        size: 2,
        points: [
          { x: 0, y: 0, p: 0.5 },
          { x: 20, y: 20, p: 0.5 },
        ],
      }),
    )

    expect(coord.undo()).toBe(true) // undo ink
    expect(readDrawingStrokes(docU, 'd1')).toHaveLength(0)
    expect(coord.undo()).toBe(true) // undo ann
    expect(listAnnotations(docU)).toHaveLength(0)
    expect(coord.undo()).toBe(true) // undo text
    expect(textUndos).toBe(1)

    expect(coord.redo()).toBe(true) // redo text
    expect(textRedos).toBe(1)
    expect(coord.redo()).toBe(true) // redo ann
    expect(listAnnotations(docU)).toHaveLength(1)
    expect(coord.redo()).toBe(true) // redo ink
    expect(readDrawingStrokes(docU, 'd1')).toHaveLength(1)
    coord.destroy()
  })
})
