/** What media-sign decides, apart from Deno and Supabase, so that the unit tests can run it. */

export const MAX_IDS = 50
export const SIGNED_SECONDS = 3600
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const LINK_TOKEN = /^[A-Za-z0-9_-]{43,200}$/

export interface SignDeps {
  /** Counts a request; false when this visitor asked too often. */
  allowed: () => Promise<boolean>
  /** Paths the caller may see: as a member (no token) or through the share link. */
  paths: (ids: string[], token: string | null) => Promise<{ rows: Array<{ id: string; path: string }>; error: string | null }>
  sign: (paths: string[], seconds: number) => Promise<Array<{ path: string; url: string | null }>>
}
export interface SignResult {
  status: number
  body: { urls: Record<string, string>; expiresIn: number } | { error: string }
}

const fail = (status: number, error: string): SignResult => ({ status, body: { error } })

export async function handleSign(
  body: unknown,
  signedIn: boolean,
  deps: SignDeps,
): Promise<SignResult> {
  const { mediaIds, token } = (body ?? {}) as { mediaIds?: unknown; token?: unknown }
  if (!Array.isArray(mediaIds) || !mediaIds.length) return fail(400, 'ids')
  if (mediaIds.length > MAX_IDS) return fail(400, 'too_many')
  if (!mediaIds.every((id): id is string => typeof id === 'string' && UUID.test(id))) return fail(400, 'ids')
  if (token !== undefined && token !== null && (typeof token !== 'string' || !LINK_TOKEN.test(token)))
    return fail(404, 'link')
  const link = typeof token === 'string' ? token : null
  if (!link && !signedIn) return fail(401, 'auth')
  if (!(await deps.allowed())) return fail(429, 'limit')

  const ids = [...new Set(mediaIds)]
  const { rows, error } = await deps.paths(ids, link)
  if (error === 'MN404') return fail(404, 'link')
  if (error === 'MN410') return fail(410, 'link')
  if (error) return fail(500, 'failed')
  // Pictures of another map, or deleted ones, are simply not in the answer.
  if (!rows.length) return { status: 200, body: { urls: {}, expiresIn: SIGNED_SECONDS } }

  const signed = new Map((await deps.sign(rows.map((r) => r.path), SIGNED_SECONDS)).map((s) => [s.path, s.url]))
  const urls: Record<string, string> = {}
  for (const row of rows) {
    const url = signed.get(row.path)
    if (url) urls[row.id] = url
  }
  return { status: 200, body: { urls, expiresIn: SIGNED_SECONDS } }
}
