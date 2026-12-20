import type { PageBacklinkRow, PageNodeLinkRow } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

const LINK_COLUMNS = 'map_id, page_id, page_uid, node_id, created_at'

export async function fetchPageNodeLinks(
  mapId: string,
  pageId: string,
): Promise<PageNodeLinkRow[]> {
  const { data, error } = await supabase
    .from('page_node_links')
    .select(LINK_COLUMNS)
    .eq('map_id', mapId)
    .eq('page_id', pageId)
  if (error) throw error
  return (data ?? []) as PageNodeLinkRow[]
}

export async function fetchMapNodeLinks(mapId: string): Promise<PageNodeLinkRow[]> {
  const { data, error } = await supabase
    .from('page_node_links')
    .select(LINK_COLUMNS)
    .eq('map_id', mapId)
  if (error) throw error
  return (data ?? []) as PageNodeLinkRow[]
}

export async function fetchNodeLinkedPages(
  mapId: string,
  nodeId: string,
): Promise<PageBacklinkRow[]> {
  const { data: links, error: linkErr } = await supabase
    .from('page_node_links')
    .select('page_id')
    .eq('map_id', mapId)
    .eq('node_id', nodeId)
  if (linkErr) throw linkErr
  const pageIds = [...new Set((links ?? []).map((r) => String((r as { page_id: string }).page_id)))]
  if (!pageIds.length) return []

  const { data: pages, error: pageErr } = await supabase
    .from('pages')
    .select('id, title, icon')
    .eq('map_id', mapId)
    .in('id', pageIds)
  if (pageErr) throw pageErr
  return ((pages ?? []) as Array<{ id: string; title: string; icon: string | null }>).map((p) => ({
    page_id: p.id,
    page_title: p.title,
    page_icon: p.icon ?? null,
    snippet: '',
  }))
}

export async function upsertPageNodeLinks(
  rows: Array<Omit<PageNodeLinkRow, 'created_at'>>,
): Promise<void> {
  if (!rows.length) return
  const seen = new Set<string>()
  const unique: Array<Omit<PageNodeLinkRow, 'created_at'>> = []
  for (const r of rows) {
    const key = `${r.page_id}:${r.page_uid}:${r.node_id}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(r)
  }
  const { error } = await supabase
    .from('page_node_links')
    .upsert(unique, { onConflict: 'page_id,page_uid,node_id' })
  if (error) throw error
}

export async function deletePageNodeLinksForPage(mapId: string, pageId: string): Promise<void> {
  const { error } = await supabase
    .from('page_node_links')
    .delete()
    .eq('map_id', mapId)
    .eq('page_id', pageId)
  if (error) throw error
}
