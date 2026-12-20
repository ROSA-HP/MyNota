import { useEffect, useRef } from 'react'
import { useDeck } from '@/features/study/deckStore'
import type { PageJsonContent } from '@/lib/database.types'
import { pageCardDrafts } from './pageCardDrafts'

const DEBOUNCE_MS = 2000

/**
 * Debounced (2s) flashcard sync for the currently open page.
 * Runs for owners and editors only; viewers never write cards.
 */
export function usePageCardSync(opts: {
  pageId: string | null
  contentJson: PageJsonContent | null | undefined
  canEdit: boolean
  enabled: boolean
  isSketch?: boolean
}): void {
  const { pageId, contentJson, canEdit, enabled, isSketch = false } = opts
  const deckStatus = useDeck((s) => s.status)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastSigRef = useRef<string>('')

  useEffect(() => {
    if (!canEdit || !enabled || isSketch || !pageId || !contentJson || deckStatus !== 'ready') {
      return
    }
    const drafts = pageCardDrafts(contentJson, pageId)
    const sig = JSON.stringify(drafts)
    if (sig === lastSigRef.current) return

    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      lastSigRef.current = sig
      void useDeck
        .getState()
        .syncPageCards(pageId, drafts)
        .catch(() => {
          // Non-fatal: e.g. migration not yet applied or offline; retried on next edit.
          lastSigRef.current = ''
        })
    }, DEBOUNCE_MS)

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [pageId, contentJson, canEdit, enabled, isSketch, deckStatus])
}
