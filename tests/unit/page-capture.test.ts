import { describe, expect, it } from 'vitest'
import { inCapture, paperColor } from '@/features/pages/export/capture'

const el = (html: string) => {
  const box = document.createElement('div')
  box.innerHTML = html
  return box.firstElementChild as HTMLElement
}

describe('a picture of a page or board', () => {
  it('leaves out helpers of the editor, which have no address to read', () => {
    expect(inCapture(el('<img class="ProseMirror-separator" alt="">'))).toBe(false)
    expect(inCapture(el('<img src="blob:x" alt="">'))).toBe(true)
    expect(inCapture(el('<div class="mynota-print-hide"></div>'))).toBe(false)
    expect(inCapture(el('<div data-board-paper></div>'))).toBe(false)
    expect(inCapture(document.createTextNode('words'))).toBe(true)
  })

  it('takes the paper color of the look, not a pen color', () => {
    const box = el('<div style="--nb-paper: #162120; --nb-a: #5eead4"></div>')
    document.body.append(box)
    expect(paperColor(box)).toBe('#162120')
    expect(paperColor(el('<div></div>'))).toBe('#ffffff')
    box.remove()
  })
})
