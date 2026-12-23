import { A4_HEIGHT_PX } from './settings'

export interface SheetGuide {
  /** Page that starts below the guide (the first guide starts page 2). */
  page: number
  /** Distance from the top of the paper in screen pixels. */
  top: number
}

/** Height of one A4 sheet on screen. `zoom` is a percentage (100 = 1123 px). */
export function sheetHeightAt(zoom: number): number {
  const safe = Number.isFinite(zoom) && zoom > 0 ? zoom : 100
  return (A4_HEIGHT_PX * safe) / 100
}

/** The dashed A4 lines of Sheets mode for paper that is `paperHeight` screen pixels tall. */
export function computeSheetGuides(paperHeight: number, zoom: number): SheetGuide[] {
  const step = sheetHeightAt(zoom)
  if (!Number.isFinite(paperHeight) || paperHeight <= step) return []
  const out: SheetGuide[] = []
  // A guide exactly on the bottom edge would announce a page that has no room.
  for (let page = 2; (page - 1) * step < paperHeight - 1; page += 1) {
    out.push({ page, top: (page - 1) * step })
  }
  return out
}

/** Vertical centres of the binder holes inside one A4 sheet (100 % zoom), clear of its edges. */
export function binderHoleOffsets(spacing = 84): number[] {
  const count = Math.floor((A4_HEIGHT_PX - spacing) / spacing)
  const first = (A4_HEIGHT_PX - (count - 1) * spacing) / 2
  return Array.from({ length: count }, (_, i) => first + i * spacing)
}
