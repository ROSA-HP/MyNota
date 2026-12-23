// Removes pictures that no page has used for a day, and files whose map or account is gone (V2
// Prompt 15). The database decides which (public.media_gc_take), this function deletes the files.
//
// Callers: an admin with a two-factor session, or a scheduled job with the header
// `x-gc-secret: <MEDIA_GC_SECRET>`, for everything; the owner of a map for that map only, at most
// every six hours (the app asks when the owner opens the pages).
// Deploy: docs/migrations.md › Edge Functions.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0'

const ORIGIN = Deno.env.get('APP_ORIGIN') ?? '*'
const cors = {
  'Access-Control-Allow-Origin': ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply(405, { error: 'method' })

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })
  const secret = Deno.env.get('MEDIA_GC_SECRET') ?? ''
  const scheduled = secret.length >= 24 && req.headers.get('x-gc-secret') === secret

  let mapId: string | null = null
  if (!scheduled) {
    const auth = req.headers.get('Authorization') ?? ''
    if (!auth.startsWith('Bearer ')) return reply(401, { error: 'auth' })
    const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      auth: { persistSession: false },
      global: { headers: { Authorization: auth } },
    })
    try {
      const body = (await req.json()) as { mapId?: unknown }
      if (typeof body.mapId === 'string') mapId = body.mapId
    } catch {
      /* no body: everything, admins only */
    }
    if (mapId) {
      const { data: role } = await user.rpc('map_role', { target_map: mapId })
      if (role !== 'owner') return reply(403, { error: 'owner' })
      const { data: ok } = await admin.rpc('rate_hit', {
        p_key: `media-gc:${mapId}`,
        p_max: 1,
        p_window: '6 hours',
      })
      if (ok === false) return reply(200, { removed: 0 })
    } else {
      const { data: isAdmin } = await user.rpc('admin_ok')
      if (isAdmin !== true) return reply(403, { error: 'admin' })
    }
  }

  const { data, error } = await admin.rpc('media_gc_take', { p_map: mapId, p_limit: 200 })
  if (error) return reply(500, { error: 'failed' })
  const paths = ((data ?? []) as Array<{ path: string }>).map((r) => r.path)
  if (!paths.length) return reply(200, { removed: 0 })
  const { error: storageError } = await admin.storage.from('page-media').remove(paths)
  // Left in the queue, so the next run tries again.
  if (storageError) return reply(502, { error: 'storage' })
  await admin.rpc('media_gc_done', { p_paths: paths })
  return reply(200, { removed: paths.length })
})
