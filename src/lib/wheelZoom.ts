/**
 * How much one wheel event zooms. A pinch on a touchpad arrives as many small Ctrl+wheel events
 * and a mouse wheel as few large ones, so large steps are capped: both feel the same, on every
 * system. (React Flow makes the pinch ten times weaker on Windows than on a Mac.)
 */
const PER_PIXEL = 0.014
const MAX_STEP = 18

export function wheelZoomFactor(e: { deltaY: number; deltaMode: number }): number {
  const px = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 400 : 1)
  return Math.exp(-Math.max(-MAX_STEP, Math.min(MAX_STEP, px)) * PER_PIXEL)
}

/** The view after zooming to `zoom` with the point under the pointer staying where it is. */
export function zoomAround(
  view: { x: number; y: number; zoom: number },
  at: { x: number; y: number },
  zoom: number,
): { x: number; y: number; zoom: number } {
  const k = zoom / view.zoom
  return { x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k, zoom }
}
