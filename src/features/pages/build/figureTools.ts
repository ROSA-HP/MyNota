import type * as Y from 'yjs'
import { PAGE_LOCAL } from '../live/pageDoc'
import { addCover, addLabel, readExtras, removeCovers, removeLabels, setCoverCards } from '../media/imgxDoc'
import type { ImageCover, ImageExtras, ImageLabel } from '../media/mediaTypes'
import { cropArea, type DraftFigure } from './draft'
import type { Box } from './types'

/** Places on the source page as places on the cropped picture. */
export function intoCrop(box: Box, crop: Box): Box {
  const w = crop.x1 - crop.x0
  const h = crop.y1 - crop.y0
  const at = (v: number, from: number, size: number) => Math.min(1, Math.max(0, (v - from) / size))
  return { x0: at(box.x0, crop.x0, w), y0: at(box.y0, crop.y0, h), x1: at(box.x1, crop.x0, w), y1: at(box.y1, crop.y0, h) }
}

/** "Test me": one cover on each printed label, with the label as its answer. */
export function coversForPrinted(figure: DraftFigure, newId = () => crypto.randomUUID()): ImageCover[] {
  return figure.printed.flatMap((l) => {
    const b = intoCrop(l.box, cropArea(figure.box))
    const pad = 0.008
    const x = Math.max(0, b.x0 - pad)
    const y = Math.max(0, b.y0 - pad)
    const w = Math.min(1, b.x1 + pad) - x
    const h = Math.min(1, b.y1 + pad) - y
    // A label outside the picture, or one that would hide most of it, tests nothing.
    if (b.x1 - b.x0 < 0.004 || b.y1 - b.y0 < 0.004 || w * h > 0.5) return []
    return [{ id: newId(), shape: 'rect' as const, x, y, w, h, fill: 'solid' as const, opacity: 1, note: l.text.slice(0, 300) }]
  })
}

/** Labels for parts that only the text names. The positions are the model's guess. */
export function labelsForProposed(figure: DraftFigure, newId = () => crypto.randomUUID()): ImageLabel[] {
  return figure.proposed.map((l, i) => {
    const p = intoCrop({ x0: l.x, y0: l.y, x1: l.x, y1: l.y }, cropArea(figure.box))
    // Words go to the nearer side, one below the other, so that they do not hide the picture.
    const side = p.x0 < 0.5 ? -0.12 : 1.12
    return { id: newId(), x: p.x0, y: p.y0, style: 'pin' as const, text: l.text.slice(0, 120), tx: side, ty: Math.min(1, Math.max(0, p.y0 + (i % 2 ? 0.03 : -0.03))), color: 'palette', size: 'normal' as const }
  })
}

/** Labels and covers stay on the same part of the picture when it is cut out again. */
export function moveExtras(extras: Pick<ImageExtras, 'labels' | 'covers'>, from: Box, to: Box): Pick<ImageExtras, 'labels' | 'covers'> {
  const a = cropArea(from)
  const b = cropArea(to)
  const x = (v: number) => (a.x0 + v * (a.x1 - a.x0) - b.x0) / (b.x1 - b.x0)
  const y = (v: number) => (a.y0 + v * (a.y1 - a.y0) - b.y0) / (b.y1 - b.y0)
  const inside = (v: number) => v >= 0 && v <= 1
  return {
    labels: extras.labels.flatMap((l) => {
      const p = { x: x(l.x), y: y(l.y) }
      return inside(p.x) && inside(p.y) ? [{ ...l, ...p, tx: x(l.tx), ty: y(l.ty) }] : []
    }),
    covers: extras.covers.flatMap((c) => {
      const [x0, x1, y0, y1] = [Math.max(0, x(c.x)), Math.min(1, x(c.x + c.w)), Math.max(0, y(c.y)), Math.min(1, y(c.y + c.h))]
      if (x1 - x0 < 0.005 || y1 - y0 < 0.005) return []
      return [{ ...c, x: x0, y: y0, w: x1 - x0, h: y1 - y0, ...(c.pts ? { pts: c.pts.map((p) => ({ x: Math.min(1, Math.max(0, x(p.x))), y: Math.min(1, Math.max(0, y(p.y))) })) } : {}) }]
    }),
  }
}

/** The printed words as real labels on the picture, to edit, move or restyle. */
/** The size whose letters are about as wide as the printed ones, so the labels hide the words. */
export function sizeForPrinted(printed: ReadonlyArray<{ width: number; text: string }>): ImageLabel['size'] {
  const letter = printed.reduce((n, p) => n + p.width, 0) / Math.max(1, printed.reduce((n, p) => n + [...p.text].length, 0))
  // Shares of the picture's width: small 1.9 %, normal 2.5 % and large 3.4 % per font size.
  return letter > 0.0145 ? 'large' : letter > 0.0105 ? 'normal' : 'small'
}

export function labelsForPrinted(figure: DraftFigure, newId = () => crypto.randomUUID()): ImageLabel[] {
  const size = sizeForPrinted(
    figure.printed.map((l) => {
      const b = intoCrop(l.box, cropArea(figure.box))
      return { width: b.x1 - b.x0, text: l.text }
    }),
  )
  return figure.printed.map((l) => {
    const b = intoCrop(l.box, cropArea(figure.box))
    const at = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }
    return { id: newId(), ...at, style: 'box' as const, text: l.text.slice(0, 120), tx: at.x, ty: at.y, color: 'palette', size }
  })
}

export function recropExtras(doc: Y.Doc, uid: string, from: Box, to: Box): void {
  const before = readExtras(doc, uid)
  const after = moveExtras(before, from, to)
  doc.transact(() => {
    removeLabels(doc, uid, before.labels.map((l) => l.id))
    removeCovers(doc, uid, before.covers.map((c) => c.id))
    for (const l of after.labels) addLabel(doc, uid, l)
    for (const c of after.covers) addCover(doc, uid, c)
  }, PAGE_LOCAL)
}

export function addTestCovers(doc: Y.Doc, figure: DraftFigure): number {
  if (readExtras(doc, figure.uid).covers.length) return 0
  return coversForPrinted(figure).filter((c) => addCover(doc, figure.uid, c)).length
}
export function addPrintedLabels(doc: Y.Doc, figure: DraftFigure): number {
  if (readExtras(doc, figure.uid).labels.length) return 0
  return labelsForPrinted(figure).filter((l) => addLabel(doc, figure.uid, l)).length
}
/** Leaves the bare picture. */
export function clearPicture(doc: Y.Doc, uid: string): void {
  const extras = readExtras(doc, uid)
  doc.transact(() => {
    removeLabels(doc, uid, extras.labels.map((l) => l.id))
    removeCovers(doc, uid, extras.covers.map((c) => c.id))
  }, PAGE_LOCAL)
}
export function addProposedLabels(doc: Y.Doc, figure: DraftFigure): number {
  if (readExtras(doc, figure.uid).labels.length) return 0
  return labelsForProposed(figure).filter((l) => addLabel(doc, figure.uid, l)).length
}
export { setCoverCards }
