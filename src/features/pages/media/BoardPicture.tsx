import { useCallback, useMemo } from 'react'
import type * as Y from 'yjs'
import { duplicateBoardItems, removeBoardItems } from '../board/boardActions'
import { patchBoardItems, type BoardItem, type BoardItemPatch } from '../board/boardModel'
import { PictureBlock, type PicturePatch } from './PictureBlock'
import { readPictureLook } from './mediaTypes'

/** The picture item of a board: the same picture as in a page, sized by the board. */
export function BoardPicture({
  doc,
  item,
  canEdit,
  selected,
  toolbarHost,
}: {
  doc: Y.Doc
  item: BoardItem
  canEdit: boolean
  selected: boolean
  toolbarHost: HTMLElement | null
}) {
  const look = useMemo(() => readPictureLook({ ...item }), [item])
  const onPatch = useCallback(
    (patch: PicturePatch) => {
      const { crop, ...rest } = patch
      const next: BoardItemPatch = { ...rest, ...('crop' in patch ? { crop: crop ?? undefined } : {}) }
      patchBoardItems(doc, new Map([[item.id, next]]))
    },
    [doc, item.id],
  )
  return (
    <PictureBlock
      id={item.id}
      look={look}
      status={item.status ?? 'ready'}
      caption={item.caption ?? ''}
      canEdit={canEdit && !item.locked}
      selected={selected}
      toolbarHost={toolbarHost}
      onPatch={onPatch}
      onDuplicate={() => duplicateBoardItems(doc, [item.id])}
      onRemove={() => removeBoardItems(doc, [item.id])}
    />
  )
}
