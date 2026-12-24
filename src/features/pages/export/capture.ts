import type { toPng } from 'html-to-image'

/**
 * What belongs in a picture of a page or board. The editor puts images without an address beside
 * formulas and chips; reading those would fetch the app itself and fail.
 */
export function inCapture(node: Node): boolean {
  if (!(node instanceof HTMLElement)) return true
  if (node instanceof HTMLImageElement && !node.getAttribute('src')) return false
  return !node.classList.contains('mynota-print-hide') && !node.hasAttribute('data-board-paper')
}

/** The paper of the notebook look in use, as a color a canvas can take. */
export function paperColor(element: HTMLElement): string {
  return getComputedStyle(element).getPropertyValue('--nb-paper').trim() || '#ffffff'
}

export const captureOptions = (element: HTMLElement) =>
  ({
    backgroundColor: paperColor(element),
    filter: inCapture,
    // One picture that cannot be read leaves a gap; it does not cost the whole export.
    onImageErrorHandler: () => undefined,
  }) satisfies Parameters<typeof toPng>[1]
