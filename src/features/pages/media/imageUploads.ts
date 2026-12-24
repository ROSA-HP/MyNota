import { create } from 'zustand'
import * as Y from 'yjs'
import { getBoardMap } from '../board/boardModel'
import { PAGE_CONTENT_FRAGMENT } from '../live/pageDoc'
import { UploadError, keepImageLocally, uploadImageFile, type StoredImage, type UploadProblem } from './mediaClient'
import type { PageMedia } from './pictureContext'

/** Origin for "the upload is done": saved and shared, but not a step of anyone's undo history. */
export const PAGE_MEDIA = 'mynota:page:media'

export interface ImageUpload {
  file: Blob
  /** The chosen picture, shown at once while it uploads. */
  preview: string
  state: 'working' | 'failed' | 'done'
  problem?: UploadProblem
  stored?: StoredImage
}

interface UploadState {
  uploads: Record<string, ImageUpload>
  set: (id: string, upload: ImageUpload | null) => void
}

/** Uploads of this tab, by picture id. Typing goes on while they run. */
export const useImageUploads = create<UploadState>((set, get) => ({
  uploads: {},
  set: (id, upload) => {
    const old = get().uploads[id]
    if (!upload && old) URL.revokeObjectURL(old.preview)
    const rest = Object.entries(get().uploads).filter(([key]) => key !== id)
    set({ uploads: Object.fromEntries(upload ? [...rest, [id, upload]] : rest) })
  },
}))

function findImage(root: Y.XmlFragment, id: string): Y.XmlElement | null {
  for (const child of root.toArray()) {
    if (!(child instanceof Y.XmlElement)) continue
    if (child.nodeName === 'image' && child.getAttribute('uid') === id) return child
    const inside = findImage(child, id)
    if (inside) return inside
  }
  return null
}

/** Changes a picture in the document itself, so it works when its card or page is not open. */
export function patchPicture(doc: Y.Doc, id: string, attrs: Record<string, unknown>): boolean {
  const item = getBoardMap(doc).get(id)
  if (item instanceof Y.Map) {
    doc.transact(() => {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === null) item.delete(key)
        else item.set(key, value)
      }
    }, PAGE_MEDIA)
    return true
  }
  const names = [PAGE_CONTENT_FRAGMENT, ...[...getBoardMap(doc).keys()].map((k) => `card:${k}`)]
  for (const name of names) {
    const el = findImage(doc.getXmlFragment(name), id)
    if (!el) continue
    doc.transact(() => {
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value as string)
    }, PAGE_MEDIA)
    return true
  }
  return false
}

export const readyAttrs = (s: StoredImage) => ({ mediaId: s.id, nw: s.width, nh: s.height, status: 'ready' })

export async function startImageUpload(media: PageMedia, id: string, file: Blob): Promise<void> {
  const { set } = useImageUploads.getState()
  const known = useImageUploads.getState().uploads[id]
  const preview = known?.file === file ? known.preview : URL.createObjectURL(file)
  set(id, { file, preview, state: 'working' })
  try {
    const stored = media.local ? await keepImageLocally(file) : await uploadImageFile(media.mapId, media.pageId, file)
    // Undone in the meantime: keep the result, "redo" brings the picture back and picks it up.
    const found = media.doc ? patchPicture(media.doc, id, readyAttrs(stored)) : false
    if (found) set(id, null)
    else set(id, { file, preview, state: 'done', stored })
  } catch (e) {
    const problem: UploadProblem = e instanceof UploadError ? e.info : { kind: 'failed' }
    set(id, { file, preview, state: 'failed', problem })
    if (media.doc) patchPicture(media.doc, id, { status: 'failed' })
  }
}

export const isImageFile = (f: File) => /^image\//.test(f.type)
/** Image files of a paste or a drop. */
export function imageFiles(data: DataTransfer | null): File[] {
  return data ? [...data.files].filter(isImageFile) : []
}

/** Opens the file picker; `camera` goes straight to the camera on a phone. */
export function pickImages(onPick: (files: File[]) => void, opts: { multiple?: boolean; camera?: boolean } = {}): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/png,image/jpeg,image/webp'
  input.multiple = opts.multiple ?? true
  if (opts.camera) input.setAttribute('capture', 'environment')
  input.onchange = () => {
    const files = [...(input.files ?? [])]
    if (files.length) onPick(files)
  }
  input.click()
}
