import { createContext, useContext, useEffect, useState } from 'react'
import type * as Y from 'yjs'
import { extrasFromJson, getImgxMap, readExtras } from './imgxDoc'
import { NO_EXTRAS, type ImageExtras } from './mediaTypes'

/** The page a picture is on. `imgx` is the saved copy, for readers without the live document. */
export interface PageMedia {
  mapId: string
  pageId: string
  doc: Y.Doc | null
  imgx?: unknown
  /** A draft that is not a page yet: pictures stay on this device. */
  local?: boolean
}

export const PageMediaContext = createContext<PageMedia | null>(null)
export const usePageMedia = () => useContext(PageMediaContext)

/** For commands and paste, which run outside React: the page that is open for editing. */
let current: PageMedia | null = null
export function setCurrentPageMedia(media: PageMedia | null): void {
  current = media
}
export const currentPageMedia = () => current

export function useImageExtras(media: PageMedia | null, imageId: string): ImageExtras {
  const doc = media?.doc ?? null
  const [live, setLive] = useState<{ doc: Y.Doc | null; id: string; extras: ImageExtras }>({
    doc: null,
    id: '',
    extras: NO_EXTRAS,
  })
  useEffect(() => {
    if (!doc) return
    const map = getImgxMap(doc)
    const read = () => setLive({ doc, id: imageId, extras: readExtras(doc, imageId) })
    read()
    const onChange = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
      if (events.some((e) => (e.path.length ? e.path[0] === imageId : e.changes.keys.has(imageId)))) read()
    }
    map.observeDeep(onChange)
    return () => map.unobserveDeep(onChange)
  }, [doc, imageId])
  if (!doc) return extrasFromJson(media?.imgx, imageId)
  return live.doc === doc && live.id === imageId ? live.extras : NO_EXTRAS
}
