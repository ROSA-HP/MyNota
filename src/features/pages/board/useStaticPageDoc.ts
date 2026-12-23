import { useMemo } from 'react'
import * as Y from 'yjs'
import type { PageRow } from '@/lib/database.types'
import { getPageSchema } from '../editor/extensions'
import { seedPageDocFromRow } from '../live/pageDoc'

/**
 * A throw-away document built from the saved row, for places without a live session: share-link
 * viewers and pages opened from the offline copy. Never synced or saved.
 */
export function useStaticPageDoc(row: PageRow | null, needed: boolean): Y.Doc | null {
  return useMemo(() => {
    if (!row || !needed) return null
    const made = new Y.Doc()
    try {
      seedPageDocFromRow(made, getPageSchema(), row)
    } catch {
      /* a damaged row still shows whatever could be read */
    }
    return made
  }, [row, needed])
}
