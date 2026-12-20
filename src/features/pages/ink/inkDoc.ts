import * as Y from 'yjs'
import { parseAnnotation, strokeRecordSchema, type AnnotationItem, type StrokeRecord } from '../annotations/schema'
import { getAnnMap } from '../annotations/annDoc'
import { PAGE_LOCAL } from '../live/pageDoc'
import { totalInkBytes } from './strokeCodec'

export const PAGE_INK_MAP = 'ink'
export const PAGE_STROKES_ARRAY = 'strokes'

function parseStroke(raw: unknown): StrokeRecord | null {
  const res = strokeRecordSchema.safeParse(raw)
  return res.success ? res.data : null
}

/** Inline drawing block: Y.Map('ink') -> Y.Array<StrokeRecord> keyed by drawing id. */
export function getDrawingStrokesArray(doc: Y.Doc, drawingId: string): Y.Array<StrokeRecord> {
  const inkMap = doc.getMap<unknown>(PAGE_INK_MAP)
  let arr = inkMap.get(drawingId)
  if (!(arr instanceof Y.Array)) {
    const created = new Y.Array<StrokeRecord>()
    doc.transact(() => {
      inkMap.set(drawingId, created)
    }, PAGE_LOCAL)
    arr = created
  }
  return arr as Y.Array<StrokeRecord>
}

export function readDrawingStrokes(doc: Y.Doc, drawingId: string): StrokeRecord[] {
  const inkMap = doc.getMap<unknown>(PAGE_INK_MAP)
  const arr = inkMap.get(drawingId)
  if (!(arr instanceof Y.Array)) return []
  const out: StrokeRecord[] = []
  arr.forEach((raw) => {
    const s = parseStroke(raw)
    if (s) out.push(s)
  })
  return out
}

export function appendDrawingStroke(
  doc: Y.Doc,
  drawingId: string,
  stroke: StrokeRecord,
  origin: unknown = PAGE_LOCAL,
): void {
  const inkMap = doc.getMap<unknown>(PAGE_INK_MAP)
  doc.transact(() => {
    let arr = inkMap.get(drawingId)
    if (!(arr instanceof Y.Array)) {
      arr = new Y.Array<StrokeRecord>()
      inkMap.set(drawingId, arr)
    }
    ;(arr as Y.Array<StrokeRecord>).push([stroke])
  }, origin)
}

export function deleteDrawingStrokes(
  doc: Y.Doc,
  drawingId: string,
  ids: ReadonlySet<string>,
  origin: unknown = PAGE_LOCAL,
): number {
  if (ids.size === 0) return 0
  const inkMap = doc.getMap<unknown>(PAGE_INK_MAP)
  const arr = inkMap.get(drawingId)
  if (!(arr instanceof Y.Array)) return 0
  let removed = 0
  doc.transact(() => {
    for (let i = arr.length - 1; i >= 0; i--) {
      const s = parseStroke(arr.get(i))
      if (s && ids.has(s.id)) {
        arr.delete(i, 1)
        removed++
      }
    }
  }, origin)
  return removed
}

/** Sketch page: Y.Array('strokes') at document root. */
export function getSketchStrokesArray(doc: Y.Doc): Y.Array<StrokeRecord> {
  return doc.getArray<StrokeRecord>(PAGE_STROKES_ARRAY)
}

export function readSketchStrokes(doc: Y.Doc): StrokeRecord[] {
  const arr = getSketchStrokesArray(doc)
  const out: StrokeRecord[] = []
  arr.forEach((raw) => {
    const s = parseStroke(raw)
    if (s) out.push(s)
  })
  return out
}

export function appendSketchStroke(
  doc: Y.Doc,
  stroke: StrokeRecord,
  origin: unknown = PAGE_LOCAL,
): void {
  const arr = getSketchStrokesArray(doc)
  doc.transact(() => {
    arr.push([stroke])
  }, origin)
}

export function deleteSketchStrokes(
  doc: Y.Doc,
  ids: ReadonlySet<string>,
  origin: unknown = PAGE_LOCAL,
): number {
  if (ids.size === 0) return 0
  const arr = getSketchStrokesArray(doc)
  let removed = 0
  doc.transact(() => {
    for (let i = arr.length - 1; i >= 0; i--) {
      const s = parseStroke(arr.get(i))
      if (s && ids.has(s.id)) {
        arr.delete(i, 1)
        removed++
      }
    }
  }, origin)
  return removed
}

/** Approximate total ink bytes stored across inline drawings, sketch canvas, and pen overlay. */
export function totalPageDocInkBytes(doc: Y.Doc): number {
  const strokes: StrokeRecord[] = []
  const inkMap = doc.getMap<unknown>(PAGE_INK_MAP)
  inkMap.forEach((val) => {
    if (val instanceof Y.Array) {
      val.forEach((raw) => {
        const s = parseStroke(raw)
        if (s) strokes.push(s)
      })
    }
  })
  const sketchArr = doc.getArray<unknown>(PAGE_STROKES_ARRAY)
  sketchArr.forEach((raw) => {
    const s = parseStroke(raw)
    if (s) strokes.push(s)
  })
  const annMap = getAnnMap(doc)
  annMap.forEach((raw) => {
    const item: AnnotationItem | null = parseAnnotation(raw)
    if (item?.type === 'ink' && item.stroke) strokes.push(item.stroke)
  })
  return totalInkBytes(strokes)
}
