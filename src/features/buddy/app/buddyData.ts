import { supabase } from '@/lib/supabase'

/** How many cards the student has reviewed so far, or null if it cannot be found out now. */
export async function countReviews(userId: string): Promise<number | null> {
  const { count, error } = await supabase
    .from('review_logs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
  return error ? null : (count ?? null)
}

/** The newest date per map; the rows come newest first. */
const newest = (rows: Array<{ map_id: string; at: string | null }>) => {
  const out: Record<string, string> = {}
  for (const r of rows) if (r.at) out[r.map_id] ??= r.at
  return out
}

/** When each map was last studied and when a page in it was last changed. */
export async function loadActivity(userId: string) {
  const [progress, pages] = await Promise.all([
    supabase
      .from('card_progress')
      .select('map_id, last_review')
      .eq('user_id', userId)
      .not('last_review', 'is', null)
      .order('last_review', { ascending: false })
      .limit(1000),
    supabase
      .from('pages')
      .select('map_id, updated_at')
      .order('updated_at', { ascending: false })
      .limit(1000),
  ])
  return {
    studied: newest((progress.data ?? []).map((r) => ({ map_id: r.map_id, at: r.last_review }))),
    written: newest((pages.data ?? []).map((r) => ({ map_id: r.map_id, at: r.updated_at }))),
  }
}

/** The text of these pages, to show the words around what was found. */
export async function loadBodies(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {}
  const { data } = await supabase.from('pages').select('id, body_text').in('id', ids)
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.body_text]))
}
