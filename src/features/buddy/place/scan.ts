import type { Box, Perch, PerchKind, Scene } from './placement'

/** What must stay free without every screen having to say so. */
const HARD = [
  '[data-buddy-avoid=""]',
  '[data-buddy-avoid="true"]',
  '[role="toolbar"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="dialog"]',
  'dialog[open]',
  '.mynota-portal-popover',
  '.react-flow__minimap',
  '.react-flow__controls',
  // The block the student is working on.
  '.react-flow__node.selected',
].join(',')
const CONTROLS = 'button, a[href], input, select, textarea, [role="button"], [role="switch"]'
const SOFT = '[data-buddy-avoid="soft"]'
const KINDS: readonly string[] = ['edge', 'margin', 'corner']

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top, w: r.width, h: r.height }
}
const seen = (b: Box, w: number, h: number) =>
  b.w > 1 && b.h > 1 && b.x < w && b.y < h && b.x + b.w > 0 && b.y + b.h > 0

/** Where the student is writing: the caret, or the whole field. */
export function caretBox(): Box | null {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el.closest('[data-buddy]')) return null
  if (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea'))
    return boxOf(el)
  if (!el.isContentEditable) return null
  const selection = getSelection()
  if (!selection?.rangeCount) return null
  const range = selection.getRangeAt(0)
  const r = range.getBoundingClientRect()
  // In an empty line the range has no box, its element does.
  const own = r.height ? r : (range.startContainer as Element).getBoundingClientRect?.()
  if (!own?.height) return null
  return { x: own.left - 60, y: own.top - 30, w: Math.min(own.width, 40) + 120, h: 74 }
}

/**
 * Reads the screen as it is now. `perchEls` belong to `scene.perches`, in the same order. The
 * controls are many and only needed to choose a place, not to watch over it.
 */
export function scan(size: number, controls = false): { scene: Scene; perchEls: Element[] } {
  const w = document.documentElement.clientWidth
  const h = window.innerHeight
  const mine = (el: Element) => el.closest('[data-buddy]')
  const boxes = (selector: string) =>
    [...document.querySelectorAll(selector)]
      // A modal dialog lies above Nota, which is then behind its veil and covers nothing.
      .filter((el) => !mine(el) && !el.closest('dialog') && el.checkVisibility?.() !== false)
      .map(boxOf)
      .filter((b) => seen(b, w, h))
  const perchEls: Element[] = []
  const perches: Perch[] = []
  for (const el of document.querySelectorAll('[data-buddy-perch]')) {
    const box = boxOf(el)
    if (!seen(box, w, h)) continue
    for (const kind of (el.getAttribute('data-buddy-perch') ?? '').split(' '))
      if (KINDS.includes(kind)) {
        perches.push({ kind: kind as PerchKind, box })
        perchEls.push(el)
      }
  }
  const caret = caretBox()
  return {
    perchEls,
    scene: {
      w,
      h,
      size,
      rtl: document.documentElement.dir === 'rtl',
      perches,
      hard: [...boxes(HARD), ...(caret ? [caret] : [])],
      soft: boxes(SOFT),
      controls: controls ? boxes(CONTROLS) : [],
    },
  }
}
