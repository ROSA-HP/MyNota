/**
 * Generates a unique default title for a new page or sketch within a map.
 * E.g. "Untitled", "Untitled 2", "Untitled 3", or "Sketch", "Sketch 2".
 */
export function nextDefaultTitle(existingTitles: Iterable<string>, base: string): string {
  const cleanBase = base.trim() || 'Untitled'
  const lower = new Set<string>()
  for (const t of existingTitles) {
    const trimmed = t.trim().toLowerCase()
    if (trimmed) lower.add(trimmed)
  }
  if (!lower.has(cleanBase.toLowerCase())) return cleanBase
  for (let n = 2; n < 10_000; n += 1) {
    const candidate = `${cleanBase} ${n}`
    if (!lower.has(candidate.toLowerCase())) return candidate
  }
  return `${cleanBase} ${Date.now()}`
}
