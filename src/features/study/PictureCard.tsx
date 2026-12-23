import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/features/auth/authStore'
import { boardJsonCards, boardJsonItems } from '@/features/pages/board/boardSnapshot'
import { CoversLayer } from '@/features/pages/media/CoversLayer'
import { LabelsLayer } from '@/features/pages/media/LabelsLayer'
import { PictureImage } from '@/features/pages/media/PictureImage'
import { labelsUnder, shownAspect } from '@/features/pages/media/imageGeometry'
import { extrasFromJson } from '@/features/pages/media/imgxDoc'
import { useMediaUrl } from '@/features/pages/media/mediaClient'
import { readPictureLook, type PictureLook } from '@/features/pages/media/mediaTypes'
import type { PageBoardJson, PageJsonContent } from '@/lib/database.types'
import { localDb } from '@/lib/localdb'
import { supabase } from '@/lib/supabase'
import '@/features/pages/notebook/notebook.css'
import type { Part } from './cardFace'

interface CardPage {
  content: PageJsonContent | null
  board: PageBoardJson | null
}

const nothing = () => undefined
const pages = new Map<string, Promise<CardPage | null>>()

/** The page of a card, read once per study session; from this device when offline. */
function readPage(pageId: string): Promise<CardPage | null> {
  let page = pages.get(pageId)
  if (!page) {
    page = (async () => {
      const { data } = await supabase.from('pages').select('content_json, board_json').eq('id', pageId).maybeSingle()
      if (data) return { content: data.content_json, board: data.board_json ?? null }
      const cached = await localDb.pages.get(pageId)
      return cached && cached.userId === useAuth.getState().session?.user.id ? { content: cached.row.content_json, board: cached.row.board_json ?? null } : null
    })().catch(() => null)
    pages.set(pageId, page)
    // Covers can change between sessions.
    setTimeout(() => pages.delete(pageId), 60_000)
  }
  return page
}

function findPicture(page: CardPage, id: string): PictureLook | null {
  const walk = (node: PageJsonContent | null | undefined): PictureLook | null => {
    if (!node) return null
    if (node.type === 'image' && node.attrs?.uid === id) return readPictureLook(node.attrs)
    for (const child of node.content ?? []) {
      const hit = walk(child)
      if (hit) return hit
    }
    return null
  }
  const item = boardJsonItems(page.board).find((i) => i.id === id)
  if (item?.type === 'image') return readPictureLook({ ...item })
  for (const card of boardJsonCards(page.board)) {
    const hit = walk(card.doc)
    if (hit) return hit
  }
  return walk(page.content)
}

/** The picture of a card made from a cover: the asked part is hidden, and shown with the answer. */
export function PictureCard({ part, pageId }: { part: Extract<Part, { kind: 'image' }>; pageId: string | null }) {
  const { t } = useTranslation()
  const [page, setPage] = useState<{ id: string; value: CardPage | null } | null>(null)
  useEffect(() => {
    if (!pageId) return
    let alive = true
    void readPage(pageId).then((value) => alive && setPage({ id: pageId, value }))
    return () => {
      alive = false
    }
  }, [pageId])
  const value = page && page.id === pageId ? page.value : null
  const look = useMemo(() => (value ? findPicture(value, part.picture) : null), [value, part.picture])
  const extras = useMemo(
    () => extrasFromJson(value?.board?.imgx, part.picture),
    [value, part.picture],
  )
  const media = useMediaUrl(look?.mediaId ?? part.mediaId)

  if (!look || media.status !== 'ready') {
    const waiting = media.status === 'loading' || (!page && pageId)
    return (
      <span className="grid min-h-40 place-items-center rounded-lg bg-paper-sunken p-4 text-base font-medium text-ink-muted">
        {waiting ? t('common.loading') : media.status === 'offline' ? t('pages.img.offlineOnly') : t('study.imageCard')}
      </span>
    )
  }
  // "Hide one": only the asked part is covered. "Hide all": the others stay covered with the answer.
  const covers = extras.covers.filter((c) => c.id === part.hide || part.mode === 'all')
  const revealed = new Set(part.open ? [part.hide] : [])
  const aspect = shownAspect(look.nw, look.nh, look.crop, look.rot)
  const still = { editing: false, doc: null, imageId: part.picture, selected: null, onSelect: nothing, stage: () => null }
  return (
    <span className="mynota-picture mynota-picture-study block" data-frame="none">
      <span
        className="mynota-picture-stage block overflow-hidden"
        style={{ aspectRatio: aspect }}
      >
        <PictureImage url={media.url} alt={look.alt || t('study.imageCard')} look={look} />
        <LabelsLayer
          labels={extras.labels}
          hidden={labelsUnder(extras.labels, covers.filter((c) => !revealed.has(c.id)))}
          crop={look.crop}
          rot={look.rot}
          aspect={aspect}
          typing={null}
          onTyping={nothing}
          {...still}
        />
        <CoversLayer
          covers={covers}
          crop={look.crop}
          rot={look.rot}
          revealed={revealed}
          onToggle={nothing}
          asked={part.hide}
          {...still}
        />
      </span>
    </span>
  )
}
