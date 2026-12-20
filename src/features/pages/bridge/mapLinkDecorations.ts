import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export const mapLinkDecorationsKey = new PluginKey<DecorationSet>('mynota-map-link-decos')

export interface LinkedHeadingMapState {
  linksByUid: Map<string, string>
  label: string
  onOpenNode?: (nodeId: string) => void
}

let stateHolder: LinkedHeadingMapState = {
  linksByUid: new Map(),
  label: 'On the map',
}

export function setLinkedHeadingMapState(next: LinkedHeadingMapState): void {
  stateHolder = next
}

function buildDecorations(doc: Parameters<typeof DecorationSet.create>[0]): DecorationSet {
  const { linksByUid, label, onOpenNode } = stateHolder
  if (!linksByUid.size) return DecorationSet.empty

  const decos: Decoration[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return true
    const uid = typeof node.attrs.uid === 'string' ? node.attrs.uid : ''
    const nodeId = uid ? linksByUid.get(uid) : undefined
    if (!nodeId) return false

    const endPos = pos + node.nodeSize - 1
    decos.push(
      Decoration.widget(
        endPos,
        () => {
          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'mynota-on-map-badge'
          btn.textContent = label
          btn.setAttribute('data-node-id', nodeId)
          btn.contentEditable = 'false'
          btn.addEventListener('click', (e) => {
            e.preventDefault()
            e.stopPropagation()
            onOpenNode?.(nodeId)
          })
          return btn
        },
        { side: 1 },
      ),
    )
    return false
  })

  return DecorationSet.create(doc, decos)
}

/**
 * Adds a subtle clickable "On the map" decoration badge on headings linked in `page_node_links`.
 */
export const MapLinkDecorationsExtension = Extension.create({
  name: 'mapLinkDecorations',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: mapLinkDecorationsKey,
        state: {
          init: (_cfg, state) => buildDecorations(state.doc),
          apply: (tr, prev, _oldState, newState) => {
            if (tr.docChanged || tr.getMeta(mapLinkDecorationsKey)) {
              return buildDecorations(newState.doc)
            }
            return prev.map(tr.mapping, tr.doc)
          },
        },
        props: {
          decorations(state) {
            return mapLinkDecorationsKey.getState(state)
          },
        },
      }),
    ]
  },
})
