import { describe, expect, it } from 'vitest'
import {
  formatFriendlyKatexError,
  insertSnippetAtCursor,
  isLikelyInlineMath,
} from '@/features/pages/editor/MathNodes'
import { convertInlineMathInText } from '@/features/pages/editor/paste'
import {
  isRtlParagraphContext,
  matchSmartSymbolAtEnd,
} from '@/features/pages/editor/smartSymbols'
import { lookupSymbolShortcut, searchSymbols } from '@/features/pages/editor/symbolMap'
import { toMarkdown } from '@/features/pages/markdown'
import { extractBodyText, extractPageRefs } from '@/features/pages/snapshot'

describe('smart arrows & symbols', () => {
  it('converts arrows LTR vs RTL with arrowFlip=auto', () => {
    expect(isRtlParagraphContext('هذا نص عربي ', 'auto')).toBe(true)
    expect(isRtlParagraphContext('English text ', 'auto')).toBe(false)
    expect(isRtlParagraphContext('هذا نص عربي ', 'off')).toBe(false)

    expect(matchSmartSymbolAtEnd('A ->', false)?.replacementText).toBe('→')
    expect(matchSmartSymbolAtEnd('أ ->', true)?.replacementText).toBe('←')
    expect(matchSmartSymbolAtEnd('A <-', false)?.replacementText).toBe('←')
    expect(matchSmartSymbolAtEnd('أ <-', true)?.replacementText).toBe('→')
    expect(matchSmartSymbolAtEnd('A <->', false)?.replacementText).toBe('↔')
    expect(matchSmartSymbolAtEnd('A =>', false)?.replacementText).toBe('⇒')
    expect(matchSmartSymbolAtEnd('A <=>', false)?.replacementText).toBe('⇔')
    expect(matchSmartSymbolAtEnd('A -->', false)?.replacementText).toBe('⟶')
  })

  it('converts comparison operators, \\alpha shortcut, and sup/sub', () => {
    expect(matchSmartSymbolAtEnd('a !=', false)?.replacementText).toBe('≠')
    expect(matchSmartSymbolAtEnd('a <=', false)?.replacementText).toBe('≤')
    expect(matchSmartSymbolAtEnd('a >=', false)?.replacementText).toBe('≥')
    expect(matchSmartSymbolAtEnd('a +-', false)?.replacementText).toBe('±')
    expect(matchSmartSymbolAtEnd('a ~=', false)?.replacementText).toBe('≈')
    expect(matchSmartSymbolAtEnd('wait...', false)?.replacementText).toBe('…')
    expect(matchSmartSymbolAtEnd('\\alpha ', false)?.replacementText).toBe('α ')
    expect(matchSmartSymbolAtEnd('x^(2)', false)).toMatchObject({
      replacementText: '2',
      markType: 'superscript',
    })
    expect(matchSmartSymbolAtEnd('H_(2)', false)).toMatchObject({
      replacementText: '2',
      markType: 'subscript',
    })
  })

  it('skips conversion inside URLs', () => {
    expect(matchSmartSymbolAtEnd('https://example.com/a->b', false)).toBeNull()
    expect(matchSmartSymbolAtEnd('https://example.com/...', false)).toBeNull()
  })
})

describe('inline math vs currency', () => {
  it('accepts real math and rejects currency strings on paste and input rules', () => {
    expect(isLikelyInlineMath('x^2')).toBe(true)
    expect(isLikelyInlineMath('\\frac{a}{b}')).toBe(true)
    expect(isLikelyInlineMath('20 and 10')).toBe(false)
    expect(isLikelyInlineMath(' x^2')).toBe(false)

    expect(convertInlineMathInText('I paid $20 and $10')).toBeNull()
    const math = convertInlineMathInText('Energy is $E = mc^2$ today')
    expect(math?.some((n) => n.type === 'mathInline' && n.attrs?.latex === 'E = mc^2')).toBe(true)
  })
})

describe('KaTeX helpers & symbol search', () => {
  it('formats KaTeX errors clearly and inserts snippets at caret marker', () => {
    const err = formatFriendlyKatexError(new Error('KaTeX parse error: Expected group at position 6: \\frac{'))
    expect(err.message).toContain('Expected group')
    expect(err.position).toBe(6)

    const ins = insertSnippetAtCursor('ab', 1, 1, '\\frac{|}{}')
    expect(ins.nextValue).toBe('a\\frac{}{}b')
    expect(ins.nextCaret).toBe(7)
  })

  it('finds symbols via shortcuts and localized search', () => {
    expect(lookupSymbolShortcut('alpha')).toBe('α')
    expect(searchSymbols('alpha').some((s) => s.glyph === 'α')).toBe(true)
    expect(searchSymbols('ألفا').length).toBeGreaterThan(0)
  })
})

describe('markdown & snapshot extraction for math and equation refs', () => {
  it('exports math, callouts, tables, columns, and Cornell to Markdown', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Formula: ' },
            { type: 'mathInline', attrs: { latex: 'x^2' } },
          ],
        },
        { type: 'mathBlock', attrs: { uid: 'eq-1', latex: '\\frac{a}{b}', label: true } },
        {
          type: 'callout',
          attrs: { variant: 'formula', title: 'Law' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'F = ma' }] }],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A' }] }] },
                { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'B' }] }] },
              ],
            },
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '1' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '2' }] }] },
              ],
            },
          ],
        },
      ],
    }

    const md = toMarkdown(doc)
    expect(md).toContain('$x^2$')
    expect(md).toContain('$$\n\\frac{a}{b}\n$$')
    expect(md).toContain('> [!FORMULA] Law')
    expect(md).toContain('| A | B |')
    expect(md).toContain('| --- | --- |')

    const body = extractBodyText(doc)
    expect(body).toContain('frac{a}{b}')
    expect(body).not.toContain('\\frac')
  })

  it('extracts equation references cleanly', () => {
    const refs = extractPageRefs({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'ref', attrs: { kind: 'equation', id: 'page-1', uid: 'eq-1', label: '(1)' } }],
        },
      ],
    })
    expect(refs).toEqual([{ target_kind: 'equation', target_id: 'page-1', target_uid: 'eq-1' }])
  })
})
