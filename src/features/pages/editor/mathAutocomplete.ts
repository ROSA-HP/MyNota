/**
 * Pure LaTeX autocomplete catalog, brace Tab-stop jumper, and auto-closing pair helpers
 * for the unified MathEditorPopover (V2 Prompt 13).
 */

export interface LatexCommandEntry {
  cmd: string
  insert: string
  preview: string
  label: string
  /** Relative offset from insert start where the caret should land. */
  caretOffset: number
}

export const LATEX_COMMANDS: readonly LatexCommandEntry[] = [
  // Structures
  { cmd: '\\frac', insert: '\\frac{}{}', preview: 'a/b', label: 'Fraction', caretOffset: 6 },
  { cmd: '\\sqrt', insert: '\\sqrt{}', preview: '√x', label: 'Square root', caretOffset: 6 },
  { cmd: '\\nthroot', insert: '\\sqrt[]{}', preview: 'ⁿ√x', label: 'n-th root', caretOffset: 6 },
  { cmd: '\\sum', insert: '\\sum_{i=1}^{n}', preview: '∑', label: 'Sum', caretOffset: 13 },
  { cmd: '\\prod', insert: '\\prod_{i=1}^{n}', preview: '∏', label: 'Product', caretOffset: 14 },
  { cmd: '\\int', insert: '\\int_{a}^{b}', preview: '∫', label: 'Integral', caretOffset: 6 },
  { cmd: '\\oint', insert: '\\oint', preview: '∮', label: 'Contour integral', caretOffset: 5 },
  { cmd: '\\lim', insert: '\\lim_{x \\to 0}', preview: 'lim', label: 'Limit', caretOffset: 12 },
  { cmd: '\\vec', insert: '\\vec{}', preview: 'v⃗', label: 'Vector', caretOffset: 5 },
  { cmd: '\\hat', insert: '\\hat{}', preview: 'x̂', label: 'Hat', caretOffset: 5 },
  { cmd: '\\bar', insert: '\\bar{}', preview: 'x̄', label: 'Bar', caretOffset: 5 },
  { cmd: '\\overline', insert: '\\overline{}', preview: 'AB̄', label: 'Overline', caretOffset: 10 },
  { cmd: '\\underline', insert: '\\underline{}', preview: 'x̲', label: 'Underline', caretOffset: 11 },
  { cmd: '\\text', insert: '\\text{}', preview: 'abc', label: 'Text', caretOffset: 6 },
  { cmd: '\\binom', insert: '\\binom{n}{k}', preview: '(n k)', label: 'Binomial', caretOffset: 7 },
  { cmd: '\\matrix', insert: '\\begin{matrix}  &  \\\\  &  \\end{matrix}', preview: '[⋮]', label: 'Matrix', caretOffset: 15 },
  { cmd: '\\pmatrix', insert: '\\begin{pmatrix}  &  \\\\  &  \\end{pmatrix}', preview: '(⋮)', label: 'Paren matrix', caretOffset: 16 },
  { cmd: '\\cases', insert: '\\begin{cases}  &  \\\\  &  \\end{cases}', preview: '{', label: 'Cases', caretOffset: 14 },
  { cmd: '\\left', insert: '\\left(  \\right)', preview: '( )', label: 'Auto parens', caretOffset: 7 },
  { cmd: '\\ce', insert: '\\ce{}', preview: 'H₂O', label: 'Chemistry', caretOffset: 4 },
  { cmd: '\\partial', insert: '\\partial', preview: '∂', label: 'Partial', caretOffset: 8 },
  { cmd: '\\nabla', insert: '\\nabla', preview: '∇', label: 'Nabla', caretOffset: 6 },
  { cmd: '\\infty', insert: '\\infty', preview: '∞', label: 'Infinity', caretOffset: 6 },
  { cmd: '\\cdot', insert: '\\cdot', preview: '·', label: 'Dot product', caretOffset: 5 },
  { cmd: '\\times', insert: '\\times', preview: '×', label: 'Times', caretOffset: 6 },
  { cmd: '\\pm', insert: '\\pm', preview: '±', label: 'Plus-minus', caretOffset: 3 },
  { cmd: '\\div', insert: '\\div', preview: '÷', label: 'Divide', caretOffset: 4 },

  // Arrows & relations
  { cmd: '\\to', insert: '\\to', preview: '→', label: 'To arrow', caretOffset: 3 },
  { cmd: '\\rightarrow', insert: '\\rightarrow', preview: '→', label: 'Right arrow', caretOffset: 11 },
  { cmd: '\\leftarrow', insert: '\\leftarrow', preview: '←', label: 'Left arrow', caretOffset: 10 },
  { cmd: '\\Rightarrow', insert: '\\Rightarrow', preview: '⇒', label: 'Implies', caretOffset: 11 },
  { cmd: '\\Leftrightarrow', insert: '\\Leftrightarrow', preview: '⇔', label: 'Iff', caretOffset: 15 },
  { cmd: '\\leq', insert: '\\leq', preview: '≤', label: 'Less or equal', caretOffset: 4 },
  { cmd: '\\geq', insert: '\\geq', preview: '≥', label: 'Greater or equal', caretOffset: 4 },
  { cmd: '\\neq', insert: '\\neq', preview: '≠', label: 'Not equal', caretOffset: 4 },
  { cmd: '\\approx', insert: '\\approx', preview: '≈', label: 'Approx', caretOffset: 7 },
  { cmd: '\\equiv', insert: '\\equiv', preview: '≡', label: 'Equivalent', caretOffset: 6 },
  { cmd: '\\in', insert: '\\in', preview: '∈', label: 'In set', caretOffset: 3 },
  { cmd: '\\notin', insert: '\\notin', preview: '∉', label: 'Not in set', caretOffset: 6 },
  { cmd: '\\subset', insert: '\\subset', preview: '⊂', label: 'Subset', caretOffset: 7 },
  { cmd: '\\forall', insert: '\\forall', preview: '∀', label: 'For all', caretOffset: 7 },
  { cmd: '\\exists', insert: '\\exists', preview: '∃', label: 'Exists', caretOffset: 7 },

  // Greek letters
  { cmd: '\\alpha', insert: '\\alpha', preview: 'α', label: 'Alpha', caretOffset: 6 },
  { cmd: '\\beta', insert: '\\beta', preview: 'β', label: 'Beta', caretOffset: 5 },
  { cmd: '\\gamma', insert: '\\gamma', preview: 'γ', label: 'Gamma', caretOffset: 6 },
  { cmd: '\\delta', insert: '\\delta', preview: 'δ', label: 'Delta', caretOffset: 6 },
  { cmd: '\\Delta', insert: '\\Delta', preview: 'Δ', label: 'Capital Delta', caretOffset: 6 },
  { cmd: '\\epsilon', insert: '\\epsilon', preview: 'ε', label: 'Epsilon', caretOffset: 8 },
  { cmd: '\\theta', insert: '\\theta', preview: 'θ', label: 'Theta', caretOffset: 6 },
  { cmd: '\\lambda', insert: '\\lambda', preview: 'λ', label: 'Lambda', caretOffset: 7 },
  { cmd: '\\mu', insert: '\\mu', preview: 'μ', label: 'Mu', caretOffset: 3 },
  { cmd: '\\pi', insert: '\\pi', preview: 'π', label: 'Pi', caretOffset: 3 },
  { cmd: '\\rho', insert: '\\rho', preview: 'ρ', label: 'Rho', caretOffset: 4 },
  { cmd: '\\sigma', insert: '\\sigma', preview: 'σ', label: 'Sigma', caretOffset: 6 },
  { cmd: '\\Sigma', insert: '\\Sigma', preview: 'Σ', label: 'Capital Sigma', caretOffset: 6 },
  { cmd: '\\tau', insert: '\\tau', preview: 'τ', label: 'Tau', caretOffset: 4 },
  { cmd: '\\phi', insert: '\\phi', preview: 'φ', label: 'Phi', caretOffset: 4 },
  { cmd: '\\omega', insert: '\\omega', preview: 'ω', label: 'Omega', caretOffset: 6 },
  { cmd: '\\Omega', insert: '\\Omega', preview: 'Ω', label: 'Capital Omega', caretOffset: 6 },

  // Functions
  { cmd: '\\sin', insert: '\\sin', preview: 'sin', label: 'Sine', caretOffset: 4 },
  { cmd: '\\cos', insert: '\\cos', preview: 'cos', label: 'Cosine', caretOffset: 4 },
  { cmd: '\\tan', insert: '\\tan', preview: 'tan', label: 'Tangent', caretOffset: 4 },
  { cmd: '\\log', insert: '\\log', preview: 'log', label: 'Log', caretOffset: 4 },
  { cmd: '\\ln', insert: '\\ln', preview: 'ln', label: 'Natural log', caretOffset: 3 },
  { cmd: '\\exp', insert: '\\exp', preview: 'exp', label: 'Exp', caretOffset: 4 },
]

/**
 * Finds the active `\command` prefix right before `cursorPos` inside a LaTeX string.
 * Returns null if not currently typing a backslash command.
 */
export function getActiveLatexToken(
  value: string,
  cursorPos: number,
): { start: number; token: string } | null {
  const before = value.slice(0, cursorPos)
  const match = before.match(/(\\[A-Za-z]*)$/)
  if (!match || !match[1]) return null
  return { start: cursorPos - match[1].length, token: match[1] }
}

/** Filters LaTeX commands matching a `\prefix`. */
export function filterLatexCommands(token: string, limit = 8): LatexCommandEntry[] {
  if (!token.startsWith('\\')) return []
  const q = token.toLowerCase()
  if (q === '\\') return LATEX_COMMANDS.slice(0, limit)
  const prefix: LatexCommandEntry[] = []
  const contains: LatexCommandEntry[] = []
  for (const entry of LATEX_COMMANDS) {
    const low = entry.cmd.toLowerCase()
    if (low.startsWith(q)) prefix.push(entry)
    else if (low.includes(q.slice(1)) || entry.label.toLowerCase().includes(q.slice(1))) {
      contains.push(entry)
    }
  }
  return [...prefix, ...contains].slice(0, limit)
}

/**
 * Finds the caret position inside the next `{}` placeholder after `cursorPos`.
 * Returns `null` if there is no upcoming `{` after `cursorPos`.
 */
export function findNextBraceStop(value: string, cursorPos: number): number | null {
  const emptyIdx = value.indexOf('{}', cursorPos)
  if (emptyIdx !== -1) return emptyIdx + 1
  const openIdx = value.indexOf('{', cursorPos)
  if (openIdx !== -1 && openIdx + 1 <= value.length) {
    const closeIdx = value.indexOf('}', openIdx + 1)
    if (closeIdx !== -1) return closeIdx
    return openIdx + 1
  }
  return null
}

const AUTO_CLOSE_PAIRS: Record<string, string> = {
  '{': '}',
  '(': ')',
  '[': ']',
}

/**
 * Returns auto-closed text insertion `{ text, nextCursor }` for `{`, `(`, `[` or
 * `null` when default input behavior should run.
 */
export function getAutoCloseInsertion(
  value: string,
  selStart: number,
  selEnd: number,
  key: string,
): { nextValue: string; caretStart: number; caretEnd: number } | null {
  const close = AUTO_CLOSE_PAIRS[key]
  if (!close) return null
  const selected = value.slice(selStart, selEnd)
  const nextValue = `${value.slice(0, selStart)}${key}${selected}${close}${value.slice(selEnd)}`
  if (selected.length > 0) {
    return {
      nextValue,
      caretStart: selStart + 1,
      caretEnd: selStart + 1 + selected.length,
    }
  }
  return {
    nextValue,
    caretStart: selStart + 1,
    caretEnd: selStart + 1,
  }
}

/** Overtypes `}`, `)`, or `]` when the exact closing delimiter is already right after the caret. */
export function shouldOvertypeClosing(
  value: string,
  selStart: number,
  selEnd: number,
  key: string,
): number | null {
  if (selStart !== selEnd) return null
  if (key !== '}' && key !== ')' && key !== ']') return null
  if (value[selStart] === key) return selStart + 1
  return null
}

/** Removes an empty `{}` / `()` / `[]` pair when Backspace is pressed directly between them. */
export function deleteEmptyPair(
  value: string,
  selStart: number,
  selEnd: number,
): { nextValue: string; caret: number } | null {
  if (selStart !== selEnd || selStart <= 0) return null
  const pair = value.slice(selStart - 1, selStart + 1)
  if (pair === '{}' || pair === '()' || pair === '[]') {
    return {
      nextValue: `${value.slice(0, selStart - 1)}${value.slice(selStart + 1)}`,
      caret: selStart - 1,
    }
  }
  return null
}

/** Detects whether plain text looks like a LaTeX expression suitable for "Make it a formula (Tab)". */
export function looksLikeLatexSnippet(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > 200) return false
  if (/^\$[^$\n]+\$$/.test(trimmed)) return true
  if (/\\[a-zA-Z]{2,}/.test(trimmed)) return true
  return false
}
