import { useCallback, useMemo } from 'react'
import { mergeAttributes, Node, type Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { useTranslation } from 'react-i18next'
import { PictureBlock, type PicturePatch } from './PictureBlock'
import { copyExtras } from './imgxDoc'
import { startImageUpload } from './imageUploads'
import { IMAGE_ALIGNS, readPictureLook, type ImageAlign, type ImageStatus } from './mediaTypes'
import { clamp } from './pictureDrag'
import { currentPageMedia, usePageMedia, type PageMedia } from './pictureContext'

const readWidth = (raw: unknown) => (typeof raw === 'number' && Number.isFinite(raw) ? clamp(raw, 10, 100) : 60)
const readAlign = (raw: unknown): ImageAlign => IMAGE_ALIGNS.find((a) => a === raw) ?? 'center'
const readStatus = (raw: unknown): ImageStatus => (raw === 'uploading' || raw === 'failed' ? raw : 'ready')

function ImageNodeView({ node, editor, selected, updateAttributes, deleteNode, getPos }: NodeViewProps) {
  const { t } = useTranslation()
  const media = usePageMedia()
  const attrs = node.attrs as Record<string, unknown>
  const id = typeof attrs.uid === 'string' ? attrs.uid : ''
  const look = useMemo(() => readPictureLook(attrs), [attrs])
  const w = readWidth(attrs.w)
  const align = readAlign(attrs.blockAlign)
  const caption = typeof attrs.caption === 'string' ? attrs.caption : ''
  const canEdit = editor.isEditable && Boolean(media?.doc)

  const onPatch = useCallback((patch: PicturePatch) => updateAttributes(patch), [updateAttributes])

  const duplicate = () => {
    const pos = getPos()
    if (typeof pos !== 'number') return
    const uid = crypto.randomUUID()
    editor.commands.insertContentAt(pos + node.nodeSize, { type: 'image', attrs: { ...attrs, uid } })
    if (media?.doc) copyExtras(media.doc, id, uid)
  }

  /** Both sides grow together when centred, so the edge stays under the pointer. */
  const startResize = (e: React.PointerEvent<HTMLElement>, side: 'left' | 'right') => {
    const figure = e.currentTarget.closest<HTMLElement>('.mynota-image-block')
    const row = figure?.parentElement
    if (!figure || !row || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const full = row.getBoundingClientRect().width
    const from = e.clientX
    const factor = (align === 'center' || align === 'full' ? 2 : 1) * (side === 'right' ? 1 : -1)
    let next = w
    const move = (ev: PointerEvent) => {
      next = clamp(Math.round(w + ((ev.clientX - from) * factor * 100) / Math.max(1, full)), 10, 100)
      figure.style.width = `${next}%`
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      updateAttributes({ w: next, ...(align === 'full' && next < 100 ? { blockAlign: 'center' } : {}) })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  return (
    <NodeViewWrapper
      className="mynota-image-block"
      data-block-align={align}
      data-selected={selected || undefined}
      contentEditable={false}
      style={{ width: `${align === 'full' ? 100 : w}%` }}
    >
      <PictureBlock
        id={id}
        look={look}
        status={readStatus(attrs.status)}
        caption={caption}
        canEdit={canEdit}
        selected={selected}
        layout={{
          w,
          align,
          onWidth: (next) => updateAttributes({ w: Number.isFinite(next) && next > 0 ? clamp(Math.round(next), 10, 100) : 60 }),
          onAlign: (a) => updateAttributes({ blockAlign: a }),
        }}
        handles={
          canEdit && selected ? (
            <>
              {(['left', 'right'] as const).map((side) => (
                <span
                  key={side}
                  title={t('pages.img.resize')}
                  data-side={side}
                  className="mynota-picture-handle mynota-print-hide"
                  onPointerDown={(e) => startResize(e, side)}
                />
              ))}
            </>
          ) : null
        }
        onPatch={onPatch}
        onDuplicate={duplicate}
        onRemove={deleteNode}
      />
    </NodeViewWrapper>
  )
}

const KEYS = ['mediaId', 'w', 'caption', 'alt', 'rot', 'crop', 'frame', 'status', 'nw', 'nh'] as const

/** Reads the attributes of a copied picture; anything unexpected falls back to the default. */
export function parsePictureData(raw: string | null): Record<string, unknown> {
  try {
    const data = JSON.parse(raw ?? '') as Record<string, unknown>
    const look = readPictureLook(data)
    return {
      ...look,
      w: readWidth(data.w),
      caption: typeof data.caption === 'string' ? data.caption.slice(0, 500) : '',
      status: readStatus(data.status),
    }
  } catch {
    return {}
  }
}

/** A picture. The block holds an id, never an address: files are private (V2 Prompt 15). */
export const ImageNode = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    const defaults: Record<(typeof KEYS)[number], unknown> = {
      mediaId: null,
      w: 60,
      caption: '',
      alt: '',
      rot: 0,
      crop: null,
      frame: 'none',
      status: 'ready',
      nw: 800,
      nh: 600,
    }
    return Object.fromEntries(
      KEYS.map((key) => [
        key,
        {
          default: defaults[key],
          rendered: false,
          parseHTML: (el: HTMLElement) => parsePictureData(el.getAttribute('data-picture'))[key] ?? defaults[key],
        },
      ]),
    )
  },

  parseHTML() {
    return [{ tag: 'figure[data-picture]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const data = Object.fromEntries(KEYS.map((key) => [key, node.attrs[key] as unknown]))
    return [
      'figure',
      mergeAttributes(HTMLAttributes, {
        'data-picture': JSON.stringify(data),
        'data-picture-id': String((node.attrs as { uid?: unknown }).uid ?? ''),
      }),
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView, {
      // Drawing labels or covers and typing in the tools is not the editor's business.
      stopEvent: ({ event }) => {
        const el = event.target instanceof Element ? event.target : null
        if (!el) return false
        if (el.closest('[data-picture-editing],[data-picture-toolbar],input,textarea,select,button')) return true
        return false
      },
    })
  },

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { selection } = editor.state
        if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'image') return false
        const dom = editor.view.nodeDOM(selection.from)
        const button = dom instanceof HTMLElement ? dom.querySelector<HTMLElement>('[data-picture-toolbar] button') : null
        button?.focus()
        return Boolean(button)
      },
    }
  },
})

/** Puts pictures into the text at the cursor (or at `at`) and uploads them; typing goes on. */
export function insertImages(
  editor: Editor,
  files: readonly Blob[],
  at?: number,
  media: PageMedia | null = currentPageMedia(),
): boolean {
  if (!media?.doc || !files.length || !editor.isEditable) return false
  const made = files.map((file) => ({ file, uid: crypto.randomUUID() }))
  const nodes = made.map(({ uid }) => ({ type: 'image', attrs: { uid, status: 'uploading' } }))
  const chain = editor.chain()
  const { $from } = editor.state.selection
  // After the line the cursor is on, instead of splitting it.
  let pos = at ?? editor.state.selection.to
  if (at === undefined && $from.parent.isTextblock) {
    pos = $from.after()
    if (!$from.parent.content.size && $from.node(-1).childCount > 1) {
      chain.deleteRange({ from: $from.before(), to: pos })
      pos = $from.before()
    }
  }
  const ok = chain.insertContentAt(pos, nodes).run()
  if (!ok) return false
  for (const { file, uid } of made) void startImageUpload(media, uid, file)
  return true
}
