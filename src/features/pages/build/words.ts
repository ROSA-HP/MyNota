/** Comparing two texts by their words and numbers, in any of the app's languages. */

const LATIN_DIGIT: Record<string, string> = Object.fromEntries(
  [...'٠١٢٣٤٥٦٧٨٩'].map((d, i) => [d, String(i)]).concat([...'۰۱۲۳۴۵۶۷۸۹'].map((d, i) => [d, String(i)])),
)
export const mapLatinDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (d) => LATIN_DIGIT[d] ?? d)

/** Words and numbers in order. "3.5" and "1,000" are one number; punctuation is not a word. */
export function wordsOf(text: string): string[] {
  const s = mapLatinDigits(text.normalize('NFKC')).toLowerCase()
  return s.match(/\d+(?:[.,٫٬]\d+)*|[\p{L}\p{M}]+/gu) ?? []
}
export const isNumber = (word: string) => /^\d/.test(word)

/** What `a` has that `b` lacks, counted: two "cell" in `a` need two in `b`. */
export function missingWords(a: readonly string[], b: readonly string[]): string[] {
  const have = new Map<string, number>()
  for (const w of b) have.set(w, (have.get(w) ?? 0) + 1)
  const out: string[] = []
  for (const w of a) {
    const n = have.get(w) ?? 0
    if (n > 0) have.set(w, n - 1)
    else out.push(w)
  }
  return out
}

/** Whether a word, number or symbol worth keeping is in there; spaces and separators are not. */
export const hasContent = (s: string) => /[\p{L}\p{N}]/u.test(s)

/** Digits of a formula in either notation: x² and x^{2} hold the same ones. */
export const digitsOf = (s: string): string[] =>
  (mapLatinDigits(s.normalize('NFKC')).match(/\d/g) ?? []).sort()

export const sameDigits = (a: string, b: string) => digitsOf(a).join('') === digitsOf(b).join('')
