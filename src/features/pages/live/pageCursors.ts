import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
  ySyncPluginKey,
} from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { fromBase64, toBase64 } from '@/features/workspace/live/codec'
import { chapterColor } from '@/features/workspace/canvas/visuals'
import { personName } from '@/features/workspace/live/LivePresence'
import { personColor } from '@/features/workspace/live/presence'
import { usePresence, type PageCursor, type PersonInfo } from '@/features/workspace/live/presenceStore'

export const pageCursorsPluginKey = new PluginKey<DecorationSet>('pageCursors')

export interface RemotePageCursorRender {
  session: string
  userId: string
  name: string
  colorStrong: string
  colorFill: string
  anchorPos: number
  headPos: number
}

export function encodeRelativePositionB64(rel: Y.RelativePosition): string {
  return toBase64(Y.encodeRelativePosition(rel))
}

export function decodeRelativePositionB64(b64: string): Y.RelativePosition | null {
  try {
    return Y.decodeRelativePosition(fromBase64(b64))
  } catch {
    return null
  }
}

function resolveRemoteCursors(
  pageId: string,
  pageCursors: Record<string, PageCursor>,
  people: Record<string, PersonInfo>,
  yDoc: Y.Doc,
  fragment: Y.XmlFragment,
  mapping: Map<unknown, unknown>,
  docSize: number,
): RemotePageCursorRender[] {
  const out: RemotePageCursorRender[] = []
  for (const [session, cur] of Object.entries(pageCursors)) {
    if (cur.pageId !== pageId) continue
    const relA = decodeRelativePositionB64(cur.anchor)
    const relH = decodeRelativePositionB64(cur.head)
    if (!relA || !relH) continue
    const absA = relativePositionToAbsolutePosition(
      yDoc,
      fragment,
      relA,
      mapping as Parameters<typeof relativePositionToAbsolutePosition>[3],
    )
    const absH = relativePositionToAbsolutePosition(
      yDoc,
      fragment,
      relH,
      mapping as Parameters<typeof relativePositionToAbsolutePosition>[3],
    )
    if (absA === null || absH === null) continue
    const c = chapterColor(personColor(cur.userId))
    out.push({
      session,
      userId: cur.userId,
      name: personName(people[cur.userId]),
      colorStrong: c.strong,
      colorFill: c.fill,
      anchorPos: Math.max(0, Math.min(docSize, absA)),
      headPos: Math.max(0, Math.min(docSize, absH)),
    })
  }
  return out
}

function createDecoSetForDoc(
  doc: Parameters<typeof DecorationSet.create>[0],
  renders: RemotePageCursorRender[],
): DecorationSet {
  if (renders.length === 0) return DecorationSet.empty
  const decos: Decoration[] = []
  for (const item of renders) {
    if (item.headPos !== item.anchorPos) {
      const from = Math.min(item.anchorPos, item.headPos)
      const to = Math.max(item.anchorPos, item.headPos)
      decos.push(
        Decoration.inline(from, to, {
          class: 'mynota-page-selection',
          style: `background-color: color-mix(in srgb, ${item.colorStrong} 22%, transparent);`,
        }),
      )
    }
    decos.push(
      Decoration.widget(
        item.headPos,
        () => {
          const wrap = document.createElement('span')
          wrap.className = 'mynota-page-cursor'
          wrap.setAttribute('aria-hidden', 'true')
          wrap.style.borderInlineStartColor = item.colorStrong

          const label = document.createElement('span')
          label.className = 'mynota-page-cursor-label'
          label.setAttribute('dir', 'auto')
          label.textContent = item.name
          label.style.backgroundColor = item.colorFill
          label.style.color = '#121c1b'
          label.style.borderColor = item.colorStrong
          wrap.append(label)
          return wrap
        },
        { key: `pcur-${item.session}`, side: 1 },
      ),
    )
  }
  return DecorationSet.create(doc, decos)
}

export interface PageCursorsOptions {
  pageId: string
  yDoc: Y.Doc | null
  fragment: Y.XmlFragment | null
}

/**
 * Broadcasts this device's ProseMirror selection as Yjs RelativePositions (`pcursor`)
 * and renders other participants' carets & selections without `@tiptap/extension-collaboration-caret`.
 */
export const PageCursorsExtension = Extension.create<PageCursorsOptions>({
  name: 'pageCursors',

  addOptions() {
    return {
      pageId: '',
      yDoc: null,
      fragment: null,
    }
  },

  addProseMirrorPlugins() {
    const { pageId, yDoc, fragment } = this.options
    if (!pageId || !yDoc || !fragment) return []

    return [
      new Plugin<DecorationSet>({
        key: pageCursorsPluginKey,
        state: {
          init: () => DecorationSet.empty,
          apply: (_tr, _old, _oldState, newState) => {
            const sync = ySyncPluginKey.getState(newState)
            const mapping = sync?.binding?.mapping
            if (!mapping) return DecorationSet.empty
            const { pageCursors, people } = usePresence.getState()
            const renders = resolveRemoteCursors(
              pageId,
              pageCursors,
              people,
              yDoc,
              fragment,
              mapping,
              newState.doc.content.size,
            )
            return createDecoSetForDoc(newState.doc, renders)
          },
        },
        props: {
          decorations(state) {
            return pageCursorsPluginKey.getState(state) ?? DecorationSet.empty
          },
        },
        view(editorView) {
          let lastBroadcast = ''
          const isCoarsePointer = () =>
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(pointer: coarse)').matches

          const publishSelection = () => {
            const link = usePresence.getState().link
            if (!link || !editorView.hasFocus() || isCoarsePointer()) return
            const sync = ySyncPluginKey.getState(editorView.state)
            const mapping = sync?.binding?.mapping
            if (!mapping) return
            const { anchor, head } = editorView.state.selection
            try {
              const relA = absolutePositionToRelativePosition(anchor, fragment, mapping)
              const relH = absolutePositionToRelativePosition(head, fragment, mapping)
              const a = encodeRelativePositionB64(relA)
              const h = encodeRelativePositionB64(relH)
              const sig = `${a}:${h}`
              if (sig === lastBroadcast) return
              lastBroadcast = sig
              link.movePageCursor(pageId, a, h)
            } catch {
              /* fragment not mapped yet */
            }
          }

          const onBlur = () => {
            lastBroadcast = ''
            usePresence.getState().link?.movePageCursor(pageId, null, null)
          }

          editorView.dom.addEventListener('blur', onBlur)

          const unsub = usePresence.subscribe((s, prev) => {
            if (s.pageCursors !== prev.pageCursors || s.people !== prev.people) {
              editorView.dispatch(editorView.state.tr.setMeta(pageCursorsPluginKey, true))
            }
          })

          return {
            update(view, prevState) {
              if (!view.state.selection.eq(prevState.selection) || view.hasFocus()) {
                publishSelection()
              }
            },
            destroy() {
              unsub()
              editorView.dom.removeEventListener('blur', onBlur)
              usePresence.getState().link?.movePageCursor(pageId, null, null)
            },
          }
        },
      }),
    ]
  },
})
