import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { findInTextNormalized } from './findMatch'

export interface FindState {
  query: string
  caseSensitive: boolean
  activeIndex: number
  total: number
  ranges: Array<{ from: number; to: number }>
}

export const FIND_PLUGIN_KEY = new PluginKey<FindState>('mynotaFindInPage')

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    findInPage: {
      setFindQuery: (query: string, caseSensitive?: boolean) => ReturnType
      findNext: () => ReturnType
      findPrev: () => ReturnType
      clearFind: () => ReturnType
    }
  }
}

function computeMatches(
  doc: Parameters<typeof DecorationSet.create>[0],
  query: string,
  caseSensitive: boolean,
): Array<{ from: number; to: number }> {
  if (!query) return []
  const ranges: Array<{ from: number; to: number }> = []
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return true
    const hits = findInTextNormalized(node.text, query, caseSensitive)
    for (const h of hits) {
      ranges.push({ from: pos + h.from, to: pos + h.to })
    }
    return true
  })
  return ranges
}

/** Highlights search matches with ProseMirror decorations (never mutating marks or history). */
export const FindInPageExtension = Extension.create<{
  onStateChange?: (state: FindState) => void
}>({
  name: 'findInPage',

  addOptions() {
    return {
      onStateChange: undefined,
    }
  },

  addCommands() {
    return {
      setFindQuery:
        (query, caseSensitive) =>
        ({ state, dispatch }) => {
          const prev = FIND_PLUGIN_KEY.getState(state)
          const nextCase = caseSensitive ?? prev?.caseSensitive ?? false
          const tr = state.tr.setMeta(FIND_PLUGIN_KEY, {
            type: 'set',
            query,
            caseSensitive: nextCase,
          })
          if (dispatch) dispatch(tr)
          return true
        },
      findNext:
        () =>
        ({ state, dispatch, view }) => {
          const prev = FIND_PLUGIN_KEY.getState(state)
          if (!prev || prev.ranges.length === 0) return false
          const nextIdx = (prev.activeIndex + 1) % prev.ranges.length
          const tr = state.tr.setMeta(FIND_PLUGIN_KEY, { type: 'index', index: nextIdx })
          if (dispatch) dispatch(tr)
          const target = prev.ranges[nextIdx]
          if (target) {
            const dom = view.domAtPos(target.from).node
            const el = dom instanceof Element ? dom : dom.parentElement
            el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
          }
          return true
        },
      findPrev:
        () =>
        ({ state, dispatch, view }) => {
          const prev = FIND_PLUGIN_KEY.getState(state)
          if (!prev || prev.ranges.length === 0) return false
          const nextIdx = (prev.activeIndex - 1 + prev.ranges.length) % prev.ranges.length
          const tr = state.tr.setMeta(FIND_PLUGIN_KEY, { type: 'index', index: nextIdx })
          if (dispatch) dispatch(tr)
          const target = prev.ranges[nextIdx]
          if (target) {
            const dom = view.domAtPos(target.from).node
            const el = dom instanceof Element ? dom : dom.parentElement
            el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
          }
          return true
        },
      clearFind:
        () =>
        ({ state, dispatch }) => {
          const tr = state.tr.setMeta(FIND_PLUGIN_KEY, {
            type: 'set',
            query: '',
            caseSensitive: false,
          })
          if (dispatch) dispatch(tr)
          return true
        },
    }
  },

  addProseMirrorPlugins() {
    const onStateChange = this.options.onStateChange
    return [
      new Plugin<FindState>({
        key: FIND_PLUGIN_KEY,
        state: {
          init: () => ({ query: '', caseSensitive: false, activeIndex: 0, total: 0, ranges: [] }),
          apply: (tr, prev) => {
            const meta = tr.getMeta(FIND_PLUGIN_KEY) as
              | { type: 'set'; query: string; caseSensitive: boolean }
              | { type: 'index'; index: number }
              | undefined
            if (meta?.type === 'set') {
              const ranges = computeMatches(tr.doc, meta.query, meta.caseSensitive)
              const next: FindState = {
                query: meta.query,
                caseSensitive: meta.caseSensitive,
                activeIndex: ranges.length ? 0 : -1,
                total: ranges.length,
                ranges,
              }
              onStateChange?.(next)
              return next
            }
            if (meta?.type === 'index') {
              const next: FindState = {
                ...prev,
                activeIndex: meta.index,
              }
              onStateChange?.(next)
              return next
            }
            if (tr.docChanged && prev.query) {
              const ranges = computeMatches(tr.doc, prev.query, prev.caseSensitive)
              const activeIndex = ranges.length
                ? Math.min(Math.max(prev.activeIndex, 0), ranges.length - 1)
                : -1
              const next: FindState = {
                ...prev,
                ranges,
                total: ranges.length,
                activeIndex,
              }
              onStateChange?.(next)
              return next
            }
            return prev
          },
        },
        props: {
          decorations(state) {
            const st = FIND_PLUGIN_KEY.getState(state)
            if (!st || !st.ranges.length) return DecorationSet.empty
            const decos = st.ranges.map((r, i) =>
              Decoration.inline(r.from, r.to, {
                class: i === st.activeIndex ? 'mynota-find-match mynota-find-active' : 'mynota-find-match',
              }),
            )
            return DecorationSet.create(state.doc, decos)
          },
        },
      }),
    ]
  },
})
