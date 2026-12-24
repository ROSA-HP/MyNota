import { useEffect, useState } from 'react'
import { pageContextOf } from '@/features/pages/cards/cardContext'
import type { PageBoardJson, PageJsonContent } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

type Content = { content_json: PageJsonContent | null; board_json?: PageBoardJson | null } | null

/** The headings and bullets above a card's line. A page is read once per session. */
export function usePageContext(pageId: string | null | undefined, anchor: string | null | undefined): string[] {
  const [pages, setPages] = useState<ReadonlyMap<string, Content>>(new Map())
  const known = pageId ? pages.has(pageId) : true
  useEffect(() => {
    if (!pageId || known) return
    let alive = true
    void supabase
      .from('pages')
      .select('content_json, board_json')
      .eq('id', pageId)
      .maybeSingle()
      .then(({ data }) => {
        // Without a connection the card is simply asked without its context.
        if (alive) setPages((m) => new Map(m).set(pageId, data))
      })
    return () => {
      alive = false
    }
  }, [pageId, known])
  const page = pageId ? pages.get(pageId) : null
  return page && anchor ? pageContextOf(page.content_json, page.board_json, anchor) : []
}
