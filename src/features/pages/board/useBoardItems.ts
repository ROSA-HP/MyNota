import { useEffect, useMemo, useState } from 'react'
import type * as Y from 'yjs'
import { blockIndex } from './boardActions'
import { boardJsonBytes, buildBoardJson } from './boardSnapshot'
import { getBoardMap, listBoardItems, type BoardItem } from './boardModel'

/** The board's items, back to front. Unchanged items keep their identity so cards do not redraw. */
export function useBoardItems(doc: Y.Doc): BoardItem[] {
  const [items, setItems] = useState<BoardItem[]>(() => listBoardItems(doc))
  useEffect(() => {
    const board = getBoardMap(doc)
    const read = () =>
      setItems((prev) => {
        const old = new Map(prev.map((i) => [i.id, i]))
        const next = listBoardItems(doc).map((i) => {
          const was = old.get(i.id)
          return was && JSON.stringify(was) === JSON.stringify(i) ? was : i
        })
        return next.length === prev.length && next.every((i, n) => i === prev[n]) ? prev : next
      })
    read()
    board.observeDeep(read)
    return () => board.unobserveDeep(read)
  }, [doc])
  return items
}

/** Slow facts about the board, refreshed shortly after the last change. */
export function useBoardFacts(
  doc: Y.Doc,
  items: BoardItem[],
): { bytes: number; cardOfBlock: (uid: string) => string | undefined } {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const onChange = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => setVersion((v) => v + 1), 800)
    }
    doc.on('update', onChange)
    return () => {
      doc.off('update', onChange)
      if (timer) clearTimeout(timer)
    }
  }, [doc])
  return useMemo(() => {
    void version
    const index = blockIndex(doc, items)
    return {
      bytes: boardJsonBytes(buildBoardJson(doc)),
      cardOfBlock: (uid: string) => index.get(uid),
    }
    // Only a new or removed card changes the index at once; moving cards does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, version, items.length])
}
