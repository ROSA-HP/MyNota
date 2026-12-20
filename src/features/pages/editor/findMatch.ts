const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g
const TATWEEL = /ـ/g

function normalizeChar(ch: string, caseSensitive: boolean): string {
  if (ARABIC_MARKS.test(ch) || TATWEEL.test(ch)) {
    ARABIC_MARKS.lastIndex = 0
    TATWEEL.lastIndex = 0
    return ''
  }
  ARABIC_MARKS.lastIndex = 0
  TATWEEL.lastIndex = 0
  let out = ch.normalize('NFKD').replace(/\p{Mn}/gu, '')
  out = out
    .replace(/[آأإٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ß/g, 'ss')
  return caseSensitive ? out : out.toLowerCase()
}

export interface TextMatch {
  from: number
  to: number
}

/**
 * Accent- and Arabic-insensitive substring search returning exact UTF-16 code unit spans
 * in the original `text`, so ProseMirror find decorations never drift on diacritics or `ß`.
 */
export function findInTextNormalized(
  text: string,
  query: string,
  caseSensitive = false,
): TextMatch[] {
  const needle = [...query].map((c) => normalizeChar(c, caseSensitive)).join('')
  if (!needle) return []

  const normChars: string[] = []
  const origStarts: number[] = []
  const origEnds: number[] = []

  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i) ?? 0
    const step = cp > 0xffff ? 2 : 1
    const ch = text.slice(i, i + step)
    const norm = normalizeChar(ch, caseSensitive)
    for (let j = 0; j < norm.length; j++) {
      normChars.push(norm[j] ?? '')
      origStarts.push(i)
      origEnds.push(i + step)
    }
    i += step
  }

  const hay = normChars.join('')
  const matches: TextMatch[] = []
  let idx = 0
  while (idx <= hay.length - needle.length) {
    const found = hay.indexOf(needle, idx)
    if (found < 0) break
    const from = origStarts[found]
    const to = origEnds[found + needle.length - 1]
    if (from !== undefined && to !== undefined && to > from) {
      matches.push({ from, to })
    }
    idx = found + Math.max(1, needle.length)
  }
  return matches
}
