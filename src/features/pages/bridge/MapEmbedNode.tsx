import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { mergeAttributes, Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { ExternalLink, Network, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useAuth } from '@/features/auth/authStore'
import { useWorkspace } from '@/features/workspace/workspaceStore'
import { usePagesStore } from '../pagesStore'
import { collectSubtreeEntries, resolveEmbedDisplayMode } from './mapEmbedHelpers'

const LazyMapEmbedFlow = lazy(() => import('./MapEmbedFlow'))

const HEIGHT_STEPS = [220, 320, 420] as const

function MapEmbedView({ node, editor, updateAttributes }: NodeViewProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const userId = useAuth((s) => s.session?.user.id)
  const pagesMapId = usePagesStore((s) => s.mapId)
  const wsMapId = useWorkspace((s) => s.mapId)
  const wsStatus = useWorkspace((s) => s.status)
  const wsNodes = useWorkspace((s) => s.nodes)

  const nodeId = String(node.attrs.nodeId ?? '')
  const height = Number(node.attrs.height ?? 260) || 260
  const mapId = pagesMapId ?? wsMapId ?? ''

  const [picking, setPicking] = useState(!nodeId)

  useEffect(() => {
    if (!mapId || !userId) return
    if (wsMapId !== mapId || wsStatus === 'idle') {
      void useWorkspace.getState().load(mapId, userId)
    }
  }, [mapId, userId, wsMapId, wsStatus])

  const targetNode = nodeId ? wsNodes[nodeId] : undefined
  const entries = useMemo(
    () => (nodeId && targetNode ? collectSubtreeEntries(wsNodes, nodeId) : []),
    [nodeId, targetNode, wsNodes],
  )
  const displayMode = resolveEmbedDisplayMode(entries.length)
  const isMissing = Boolean(nodeId) && wsStatus === 'ready' && !targetNode

  const pickOptions = useMemo(
    () =>
      Object.values(wsNodes)
        .filter((n) => n.level === 'chapter' || n.level === 'section' || n.level === 'book')
        .sort((a, b) => a.sort_order - b.sort_order),
    [wsNodes],
  )

  const openOnMap = () => {
    if (!mapId || !nodeId || isMissing) return
    navigate(`/maps/${mapId}?node=${encodeURIComponent(nodeId)}`)
  }

  return (
    <NodeViewWrapper
      data-map-embed=""
      data-node-id={nodeId}
      className="my-3 overflow-hidden rounded-neo-lg border-2 border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_24%,transparent)] bg-[var(--nb-b,#faf7ef)] text-[var(--nb-ink,#121c1b)]"
    >
      <div
        contentEditable={false}
        className="flex flex-wrap items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_14%,transparent)] px-3 py-2 text-xs"
      >
        <div className="flex min-w-0 items-center gap-1.5 font-bold">
          <Network size={14} aria-hidden className="shrink-0 opacity-75" />
          <span dir="auto" className="truncate">
            {targetNode?.title || t('pages.embed.title')}
          </span>
          {entries.length > 0 && (
            <span className="rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-semibold opacity-75">
              {entries.length}
            </span>
          )}
        </div>

        <div className="mynota-print-hide flex items-center gap-1">
          {editor.isEditable && (
            <>
              <button
                type="button"
                onClick={() => setPicking((p) => !p)}
                className="h-6 cursor-pointer rounded px-2 text-[11px] font-semibold hover:bg-black/5"
              >
                {t('pages.embed.changeNode')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const idx = HEIGHT_STEPS.findIndex((h) => h >= height)
                  const next = HEIGHT_STEPS[(idx + 1) % HEIGHT_STEPS.length]
                  updateAttributes({ height: next })
                }}
                className="h-6 cursor-pointer rounded px-1.5 font-mono text-[11px] font-semibold hover:bg-black/5"
              >
                {height}px
              </button>
            </>
          )}
          {nodeId && !isMissing && mapId && (
            <button
              type="button"
              onClick={openOnMap}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded bg-[var(--nb-a,#0f766e)] px-2 text-[11px] font-bold text-[var(--nb-on-a,#ffffff)]"
            >
              <ExternalLink size={11} aria-hidden />
              <span>{t('pages.embed.openInMap')}</span>
            </button>
          )}
        </div>
      </div>

      {picking && editor.isEditable && (
        <div
          contentEditable={false}
          className="border-b border-line-subtle bg-surface-overlay p-2.5 text-xs text-ink"
        >
          <p className="mb-1.5 font-bold">{t('pages.embed.pickPrompt')}</p>
          {pickOptions.length === 0 ? (
            <p className="text-ink-muted">{t('pages.embed.noNodes')}</p>
          ) : (
            <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
              {pickOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    updateAttributes({ nodeId: opt.id })
                    setPicking(false)
                  }}
                  className="flex min-h-7 cursor-pointer items-center justify-between rounded px-2 text-start font-semibold hover:bg-paper-sunken"
                >
                  <span dir="auto" className="truncate">
                    {opt.title || t('pages.untitled')}
                  </span>
                  <span className="text-[10px] text-ink-muted uppercase">{opt.level}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {isMissing ? (
        <div
          contentEditable={false}
          className="flex items-center gap-2 p-4 text-xs font-semibold text-danger"
        >
          <XCircle size={15} aria-hidden />
          <span>{t('pages.embed.missing')}</span>
        </div>
      ) : !nodeId ? (
        <div contentEditable={false} className="p-4 text-xs text-ink-muted">
          {t('pages.embed.pickPrompt')}
        </div>
      ) : entries.length === 0 ? (
        <div contentEditable={false} className="p-4 text-xs text-ink-muted">
          {t('common.loading')}
        </div>
      ) : displayMode === 'graph' ? (
        <div
          contentEditable={false}
          onClick={openOnMap}
          className="cursor-pointer"
          title={t('pages.embed.openInMap')}
        >
          <Suspense
            fallback={
              <div style={{ height }} className="flex items-center justify-center text-xs text-ink-muted">
                {t('common.loading')}
              </div>
            }
          >
            <LazyMapEmbedFlow entries={entries} height={height} />
          </Suspense>
        </div>
      ) : (
        <div
          contentEditable={false}
          style={{ maxHeight: height }}
          onClick={openOnMap}
          className="cursor-pointer space-y-1 overflow-y-auto p-3 text-xs"
        >
          <p className="mb-1 text-[11px] font-semibold opacity-70">
            {t('pages.embed.outlineNotice', { count: entries.length })}
          </p>
          {entries.map(({ node: n, depth }) => (
            <div
              key={n.id}
              dir="auto"
              style={{ paddingInlineStart: `${depth * 14}px` }}
              className="flex items-baseline gap-1.5"
            >
              <span className="opacity-50">•</span>
              <span className={depth === 0 ? 'font-bold' : 'font-medium'}>
                {n.title || t('pages.untitled')}
              </span>
            </div>
          ))}
        </div>
      )}
    </NodeViewWrapper>
  )
}

export const MapEmbedNode = Node.create({
  name: 'mapEmbed',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      nodeId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-node-id') ?? '',
        renderHTML: (attrs) => ({ 'data-node-id': String(attrs.nodeId ?? '') }),
      },
      height: {
        default: 260,
        parseHTML: (el) => Number(el.getAttribute('data-height') ?? 260) || 260,
        renderHTML: (attrs) => ({ 'data-height': String(attrs.height ?? 260) }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-map-embed]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-map-embed': '' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(MapEmbedView)
  },
})
