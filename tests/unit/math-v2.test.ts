import { describe, expect, it } from 'vitest'
import {
  formatFriendlyKatexError,
  isLikelyInlineMath,
  renderKatexHtml,
} from '@/features/pages/editor/MathNodes'
import {
  deleteEmptyPair,
  filterLatexCommands,
  findNextBraceStop,
  getActiveLatexToken,
  getAutoCloseInsertion,
  looksLikeLatexSnippet,
  shouldOvertypeClosing,
} from '@/features/pages/editor/mathAutocomplete'
import { convertPlainMarkdownPaste } from '@/features/pages/editor/paste'

describe('V2 math rendering, autocomplete, and paste', () => {
  it('distinguishes inline math from currency amounts', () => {
    expect(isLikelyInlineMath('x^2 + 1')).toBe(true)
    expect(isLikelyInlineMath('\\frac{a}{b}')).toBe(true)
    expect(isLikelyInlineMath('5')).toBe(false)
    expect(isLikelyInlineMath('12.50')).toBe(false)
  })

  it('renders inline math in textstyle by default and displaystyle when toggled', () => {
    const compact = renderKatexHtml('\\frac{1}{2}', false, false)
    const expanded = renderKatexHtml('\\frac{1}{2}', false, true)
    const block = renderKatexHtml('\\frac{1}{2}', true)

    expect(compact).toContain('katex')
    expect(expanded).toContain('katex')
    expect(block).toContain('katex-display')
    expect(compact).not.toEqual(expanded)

    const invalid = renderKatexHtml('\\frac{1', false, false)
    expect(invalid).not.toContain('\\textstyle')
  })

  it('formats KaTeX errors cleanly', () => {
    const info = formatFriendlyKatexError(new Error('ParseError: KaTeX parse error: Expected } at position 5'))
    expect(info.message.length).toBeGreaterThan(0)
  })

  it('supports LaTeX autocomplete tokens, filtering, brace jumping, and auto-close', () => {
    expect(getActiveLatexToken('x + \\fr', 7)).toEqual({ start: 4, token: '\\fr' })
    expect(getActiveLatexToken('x + y', 5)).toBeNull()

    const hits = filterLatexCommands('\\fr')
    expect(hits.some((h) => h.cmd === '\\frac')).toBe(true)

    const allTop = filterLatexCommands('\\', 5)
    expect(allTop).toHaveLength(5)

    // Jump into {} placeholder
    expect(findNextBraceStop('\\frac{}{}', 0)).toBe(6)
    expect(findNextBraceStop('\\frac{a}{}', 7)).toBe(9)
    expect(findNextBraceStop('x + y', 0)).toBeNull()

    // Auto-close pairs & overtype & empty pair backspace
    expect(getAutoCloseInsertion('\\frac', 5, 5, '{')).toEqual({
      nextValue: '\\frac{}',
      caretStart: 6,
      caretEnd: 6,
    })
    expect(shouldOvertypeClosing('\\frac{}', 6, 6, '}')).toBe(7)
    expect(shouldOvertypeClosing('\\frac{}', 5, 5, '}')).toBeNull()
    expect(deleteEmptyPair('\\frac{}', 6, 6)).toEqual({ nextValue: '\\frac', caret: 5 })
    expect(deleteEmptyPair('\\frac{a}', 6, 6)).toBeNull()
    expect(getAutoCloseInsertion('ab', 0, 2, '(')).toEqual({
      nextValue: '(ab)',
      caretStart: 1,
      caretEnd: 3,
    })
    expect(getAutoCloseInsertion('a', 1, 1, 'x')).toBeNull()

    expect(looksLikeLatexSnippet('\\frac{1}{2}')).toBe(true)
    expect(looksLikeLatexSnippet('$x^2$')).toBe(true)
    expect(looksLikeLatexSnippet('hello world')).toBe(false)
  })

  it('parses single-line and multi-line $$...$$ display math on paste', () => {
    const single = convertPlainMarkdownPaste('$$E = mc^2$$')
    expect(single?.content?.some((n) => n.type === 'mathBlock' && n.attrs?.latex === 'E = mc^2')).toBe(true)

    const multi = convertPlainMarkdownPaste('Intro\n$$\n\\int_0^1 x\\,dx\n$$\nOutro')
    expect(multi?.content?.some((n) => n.type === 'mathBlock')).toBe(true)
    expect(multi?.content?.some((n) => n.type === 'paragraph')).toBe(true)

    const inline = convertPlainMarkdownPaste('Energy is $E=mc^2$ here.')
    const p = inline?.content?.[0]
    expect(p?.content?.some((c) => c.type === 'mathInline' && c.attrs?.latex === 'E=mc^2')).toBe(true)
  })
})
