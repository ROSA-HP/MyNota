// Turns picture ids into short-lived addresses (V2 Prompt 15). The bucket `page-media` is private;
// members of the map ask with their session, visitors with the share-link token, which the database
// checks exactly like link_open(). The service key stays here.
//
// Deploy with --no-verify-jwt: visitors of a share link have no session. Who may see what is
// decided by public.media_paths(). See docs/migrations.md › Edge Functions.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0'
import { handleSign } from './handler.ts'

const ORIGIN = Deno.env.get('APP_ORIGIN') ?? '*'
const cors = {
  'Access-Control-Allow-Origin': ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    })
  if (req.method !== 'POST') return reply(405, { error: 'method' })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return reply(400, { error: 'ids' })
  }

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })
  const auth = req.headers.get('Authorization') ?? ''
  const jwt = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  // The app sends its publishable key as the bearer when nobody is signed in: not a user.
  const { data } = jwt.split('.').length === 3 ? await admin.auth.getUser(jwt) : { data: { user: null } }
  const user = data?.user ?? null
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() ?? ''

  const result = await handleSign(body, Boolean(user), {
    allowed: async () => {
      const who = user ? user.id : await sha256(`${Deno.env.get('IP_HASH_SALT') ?? ''}:${ip}`)
      const { data: ok } = await admin.rpc('rate_hit', {
        p_key: `media-sign:${who}`,
        p_max: user ? 600 : 300,
        p_window: '1 hour',
      })
      return ok !== false
    },
    paths: async (ids, token) => {
      // As the member, so the database sees who asks; a link is checked with the service role.
      const db = token
        ? admin
        : createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
            auth: { persistSession: false },
            global: { headers: { Authorization: auth } },
          })
      const { data: rows, error } = await db.rpc('media_paths', { p_ids: ids, p_token: token })
      return { rows: rows ?? [], error: error ? (error.code ?? 'unknown') : null }
    },
    sign: async (paths, seconds) => {
      const { data: signed } = await admin.storage.from('page-media').createSignedUrls(paths, seconds)
      return (signed ?? []).map((s) => ({ path: s.path ?? '', url: s.error ? null : s.signedUrl }))
    },
  })
  return reply(result.status, result.body)
})
