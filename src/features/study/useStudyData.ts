import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth/authStore'
import type { MapRow, PageOutlineItem, StudyLimits } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'
import { useDeck } from './deckStore'
import { DEFAULT_LIMITS, loadLimits, loadToday } from './limits'
import { describeNodes, type BlockPlace, type StudyNode } from './outline'
import type { TodayCounts } from './queue'

export type { BlockPlace, StudyNode }

export interface StudyPageMeta {
  id: string
  parent_id: string | null
  title: string
  kind: 'page' | 'folder' | 'sketch'
  outline: PageOutlineItem[]
}

export interface StudyData {
  title: string
  type: MapRow['type']
  /** The student's role on this map (owners and editors may change cards). */
  role: 'owner' | 'editor' | 'viewer' | null
  nodes: StudyNode[]
  pages: StudyPageMeta[]
  /** Page id → page metadata (for Show-in-page links and folder scoping). */
  pageMap: Map<string, StudyPageMeta>
  /** Block id → its place in the map. */
  places: Map<string, BlockPlace>
  /** Node id → position in outline order, to study cards in the order of the map. */
  order: Map<string, number>
  limits: StudyLimits
  today: TodayCounts
}

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: StudyData }

/** Everything a study session needs: the map's outline, pages, its deck, and today's limits. */
export function useStudyData(mapId: string): State {
  const userId = useAuth((s) => s.session?.user.id)
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    if (!userId) return
    let alive = true
    void (async () => {
      const [map, nodes, pagesRes, limits, today, role] = await Promise.all([
        supabase.from('maps').select('title, type').eq('id', mapId).maybeSingle(),
        supabase
          .from('nodes')
          .select('id, parent_id, level, title, sort_order')
          .eq('map_id', mapId),
        supabase
          .from('pages')
          .select('id, parent_id, title, kind, outline')
          .eq('map_id', mapId),
        loadLimits(userId).catch(() => DEFAULT_LIMITS),
        loadToday(userId).catch(() => ({ newDone: 0, reviewsDone: 0 })),
        supabase.rpc('map_role', { target_map: mapId }),
        useDeck.getState().load(mapId),
      ])
      if (!alive) return
      if (map.error || !map.data || nodes.error || useDeck.getState().status !== 'ready')
        return setState({ status: 'error' })
      const { order, places } = describeNodes(nodes.data)
      const pages: StudyPageMeta[] = pagesRes.error || !pagesRes.data ? [] : (pagesRes.data as StudyPageMeta[])
      const pageMap = new Map(pages.map((p) => [p.id, p]))
      setState({
        status: 'ready',
        data: {
          title: map.data.title,
          type: map.data.type,
          role: role.data ?? null,
          nodes: nodes.data,
          pages,
          pageMap,
          places,
          order,
          limits,
          today,
        },
      })
    })()
    return () => {
      alive = false
    }
  }, [mapId, userId])

  useEffect(() => () => useDeck.getState().reset(), [mapId])

  return state
}
