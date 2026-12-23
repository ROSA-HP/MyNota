import { useEffect, useRef } from 'react'
import { useDeck } from '@/features/study/deckStore'
import type { PageBoardJson, PageJsonContent } from '@/lib/database.types'
import { pageCardDrafts } from './pageCardDrafts'

const DEBOUNCE_MS = 2000

/**
 * Debounced (2s) flashcard sync for the currently open page.
 * Runs for owners and editors only; viewers never write cards.
 */
export function usePageCardSync(opts: {
  pageId: string | null
  contentJson: PageJsonContent | null | undefined
  boardJson?: PageBoardJson | null
  canEdit: boolean
  enabled: boolean
  isSketch?: boolean
}): void {
  const { pageId, contentJson, boardJson, canEdit, enabled, isSketch = false } = opts
  const deckStatus = useDeck((s) => s.status)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastSigRef = useRef<string>('')

  useEffect(() => {
    const nothing = !contentJson && !boardJson
    if (!canEdit || !enabled || isSketch || !pageId || nothing || deckStatus !== 'ready') {
      return
    }
    const drafts = pageCardDrafts(contentJson, pageId, boardJson)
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
  }, [pageId, contentJson, boardJson, canEdit, enabled, isSketch, deckStatus])
}
