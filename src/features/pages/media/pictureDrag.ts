import type { Pt } from './imageGeometry'

/** Where a pointer is on the picture, as fractions of what is shown (any zoom). */
export function pointIn(stage: Element, e: { clientX: number; clientY: number }): Pt {
  const r = stage.getBoundingClientRect()
  return { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) }
}

/** Follows one pointer until it is released; `move` gets the position and the way since the start. */
export function followPointer(
  down: { clientX: number; clientY: number; pointerId: number },
  stage: Element,
  move: (at: Pt, delta: Pt, e: PointerEvent) => void,
  end: (moved: boolean) => void,
): void {
  const from = pointIn(stage, down)
  let moved = false
  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return
    if (!moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 3) return
    moved = true
    const at = pointIn(stage, e)
    move(at, { x: at.x - from.x, y: at.y - from.y }, e)
  }
  const stop = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
    end(moved)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', stop)
  window.addEventListener('pointercancel', stop)
}

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
