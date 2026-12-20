/**
 * Strict URL validation for page links: only http, https, and mailto schemes are permitted.
 */
export function validateSafeUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    const protocol = parsed.protocol.toLowerCase()
    if (protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}
