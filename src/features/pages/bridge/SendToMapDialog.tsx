import { useEffect, useMemo, useRef, useState } from 'react'
import type { ParseKeys } from 'i18next'
import { AlertTriangle, CheckSquare, ExternalLink, Network, Sparkles, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { applyPlan, nextParagraphOffset, type PlanItem } from '@/ai/pipeline/merge'
import { splitParagraphs } from '@/ai/pipeline/prepare'
import { isAbortError, AiError } from '@/ai/errors'
import { Alert, Button, SelectField, Spinner, toast } from '@/components/ui'
import { useAuth } from '@/features/auth/authStore'
import { useAiKey } from '@/features/settings/aiKeyStore'
import { findRoot } from '@/features/workspace/canvas/layout'
import { planMerge } from '@/features/workspace/merge/mergeRun'
import { addSource } from '@/features/workspace/mapRepo'
import { useWorkspace } from '@/features/workspace/workspaceStore'
import { cn } from '@/lib/cn'
import type { PageJsonContent, PageNodeLinkRow, PageRow } from '@/lib/database.types'
import { extractBodyText } from '../snapshot'
import { fetchPageNodeLinks, upsertPageNodeLinks } from './bridgeRepo'
import {
  buildQuickApplyMutation,
  extractQuickMapPlan,
  MAX_BRIDGE_BLOCKS,
  type QuickBridgePlan,
} from './pageToMap'

type Mode = 'quick' | 'ai'

interface SendToMapDialogProps {
  open: boolean
  page: PageRow | null
  contentJson: PageJsonContent | null
  selectionOnly?: boolean
  onClose: () => void
  onApplied?: () => void
}

export function SendToMapDialog({
  open,
  page,
  contentJson,
  selectionOnly = false,
  onClose,
  onApplied,
}: SendToMapDialogProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  const userId = useAuth((s) => s.session?.user.id)
  const aiKey = useAiKey((s) => s.key)

  const wsMapId = useWorkspace((s) => s.mapId)
  const wsStatus = useWorkspace((s) => s.status)
  const wsMap = useWorkspace((s) => s.map)
  const wsNodes = useWorkspace((s) => s.nodes)
  const wsCanEdit = useWorkspace((s) => s.role === 'owner' || s.role === 'editor')

  const [mode, setMode] = useState<Mode>('quick')
  const [targetRootId, setTargetRootId] = useState('')
  const [existingLinks, setExistingLinks] = useState<PageNodeLinkRow[]>([])
  const [excludedSections, setExcludedSections] = useState<Record<string, boolean>>({})
  const [excludedBlocks, setExcludedBlocks] = useState<Record<string, boolean>>({})
  const [aiItems, setAiItems] = useState<PlanItem[]>([])
  const [aiNotes, setAiNotes] = useState<Array<{ n: number; text: string }>>([])
  const [aiLoading, setAiLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  // Ensure workspace nodes are loaded when triggered from Pages view.
  useEffect(() => {
    if (!open || !page || !userId) return
    if (wsMapId !== page.map_id || wsStatus === 'idle') {
      void useWorkspace.getState().load(page.map_id, userId)
    }
    void fetchPageNodeLinks(page.map_id, page.id)
      .then(setExistingLinks)
      .catch(() => setExistingLinks([]))
  }, [open, page, userId, wsMapId, wsStatus])

  const root = useMemo(() => findRoot(Object.values(wsNodes)), [wsNodes])
  const isBook = root?.level === 'book' || wsMap?.type === 'book'

  const targetOptions = useMemo(() => {
    if (!root) return []
    const children = Object.values(wsNodes)
      .filter((n) => n.parent_id === root.id)
      .sort((a, b) => a.sort_order - b.sort_order)
    if (isBook) {
      return children.map((c, idx) => ({
        value: c.id,
        label: `${idx + 1} · ${c.title || t('pages.untitled')}`,
      }))
    }
    return [
      { value: root.id, label: t('pages.bridge.mapRoot', { title: root.title || wsMap?.title || '' }) },
      ...children.map((s) => ({
        value: s.id,
        label: `↳ ${s.title || t('pages.untitled')}`,
      })),
    ]
  }, [root, wsNodes, isBook, t, wsMap?.title])

  const effectiveTarget =
    targetRootId && targetOptions.some((o) => o.value === targetRootId)
      ? targetRootId
      : (targetOptions[0]?.value ?? '')

  const basePlan = useMemo<QuickBridgePlan | null>(() => {
    if (!open || !page || !effectiveTarget || wsStatus !== 'ready') return null
    return extractQuickMapPlan({
      content: contentJson,
      pageTitle: page.title,
      targetRootId: effectiveTarget,
      fallbackSectionTitle: page.title.trim() || t('pages.bridge.defaultSection'),
      existingNodes: wsNodes,
      existingLinks,
    })
  }, [open, page, effectiveTarget, wsStatus, contentJson, wsNodes, existingLinks, t])

  const quickPlan = useMemo<QuickBridgePlan | null>(() => {
    if (!basePlan) return null
    return {
      ...basePlan,
      sections: basePlan.sections.map((s) => ({
        ...s,
        include: excludedSections[s.key] === undefined ? s.include : !excludedSections[s.key],
      })),
      blocks: basePlan.blocks.map((b) => ({
        ...b,
        include: excludedBlocks[b.key] === undefined ? b.include : !excludedBlocks[b.key],
      })),
    }
  }, [basePlan, excludedSections, excludedBlocks])

  const close = () => {
    if (applying) return
    abortRef.current?.abort()
    setExcludedSections({})
    setExcludedBlocks({})
    setAiItems([])
    setAiNotes([])
    setError(null)
    onClose()
  }

  const runAiPlan = async () => {
    if (!page || !wsMap || !effectiveTarget || !aiKey) return
    setError(null)
    const body = extractBodyText(contentJson)
    const paragraphs = splitParagraphs(body)
    if (!paragraphs.length) {
      setError(t('ws.merge.empty'))
      return
    }
    setAiNotes(paragraphs)
    setAiLoading(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      const targetNode = wsNodes[effectiveTarget]
      const plan = await planMerge({
        mapId: wsMap.id,
        mapTitle: isBook ? `${wsMap.title} › ${targetNode?.title ?? ''}` : wsMap.title,
        rootId: effectiveTarget,
        nodes: wsNodes,
        notes: paragraphs,
        language: page.settings?.lang ?? wsMap.languages[0] ?? root?.lang ?? null,
        fallbackTitle: page.title.trim() || t('pages.bridge.defaultSection'),
        key: aiKey,
        signal: ctrl.signal,
      })
      setAiItems(plan)
    } catch (e) {
      if (isAbortError(e)) return
      setError(
        `${t('ws.merge.failed')} ${e instanceof AiError ? t(`ai.errors.${e.kind}` as ParseKeys) : ''}`,
      )
    } finally {
      setAiLoading(false)
    }
  }

  const handleApplyQuick = async () => {
    if (!page || !wsMap || !effectiveTarget || !quickPlan || !wsCanEdit) return
    setApplying(true)
    setError(null)
    try {
      const ws = useWorkspace.getState()
      if (isBook) {
        const opened = await ws.openChapter(effectiveTarget)
        if (!opened) throw new Error('chapter_offline')
      }

      // If targeting a specific section inside a notes map, attach blocks directly under that section.
      const chosenNode = wsNodes[effectiveTarget]
      const isExistingSection = chosenNode?.level === 'section'
      const normalizedPlan: QuickBridgePlan = isExistingSection
        ? {
            ...quickPlan,
            sections: quickPlan.sections.map((s) => ({
              ...s,
              existingSectionId: effectiveTarget,
            })),
          }
        : quickPlan

      const mutation = buildQuickApplyMutation({
        plan: normalizedPlan,
        mapId: wsMap.id,
        pageId: page.id,
        targetRootId: isExistingSection && chosenNode?.parent_id ? chosenNode.parent_id : effectiveTarget,
        existingNodes: ws.nodes,
        lang: page.settings?.lang ?? wsMap.languages[0] ?? null,
      })

      if (mutation.add.length) ws.addNodes(mutation.add, { saveNow: true })
      if (mutation.patches.length) ws.updateNodes(mutation.patches)
      await ws.flush()
      if (mutation.links.length) await upsertPageNodeLinks(mutation.links)

      toast(
        t('pages.bridge.sentSuccess', {
          count: mutation.add.length + mutation.patches.length,
        }),
        'success',
      )
      onApplied?.()
      close()
    } catch {
      setError(t('pages.bridge.applyFailed'))
    } finally {
      setApplying(false)
    }
  }

  const handleApplyAi = async () => {
    if (!page || !wsMap || !effectiveTarget || !aiItems.length || !wsCanEdit) return
    setApplying(true)
    setError(null)
    try {
      const ws = useWorkspace.getState()
      if (isBook) {
        const opened = await ws.openChapter(effectiveTarget)
        if (!opened) throw new Error('chapter_offline')
      }
      const chosenNode = wsNodes[effectiveTarget]
      const mergeRoot =
        chosenNode?.level === 'section' && chosenNode.parent_id ? chosenNode.parent_id : effectiveTarget
      const offset = nextParagraphOffset(ws.sources, mergeRoot)
      const lang = page.settings?.lang ?? wsMap.languages[0] ?? root?.lang ?? null

      const { add, patches } = applyPlan(aiItems, {
        mapId: wsMap.id,
        rootId: mergeRoot,
        nodes: ws.nodes,
        notes: aiNotes,
        offset,
        lang,
      })

      const row = await addSource({
        map_id: wsMap.id,
        chapter_node_id: mergeRoot,
        kind: 'text',
        paragraphs: aiNotes.map((p) => ({ n: offset + p.n, text: p.text })),
      })
      useWorkspace.setState((s) => ({ sources: [...s.sources, row] }))

      if (add.length) ws.addNodes(add, { saveNow: true, ai: true })
      if (patches.length) ws.updateNodes(patches, { ai: true })
      await ws.flush()

      const addedSections = add.filter((n) => n.level === 'section')
      const linkRows: Array<Omit<PageNodeLinkRow, 'created_at'>> = addedSections.map((n, idx) => ({
        map_id: wsMap.id,
        page_id: page.id,
        page_uid: `ai-sec-${idx + 1}`,
        node_id: n.id,
      }))
      if (linkRows.length) await upsertPageNodeLinks(linkRows)

      toast(t('pages.bridge.sentSuccess', { count: add.length + patches.length }), 'success')
      onApplied?.()
      close()
    } catch {
      setError(t('pages.bridge.applyFailed'))
    } finally {
      setApplying(false)
    }
  }

  const toggleBlock = (key: string) => {
    const blk = quickPlan?.blocks.find((b) => b.key === key)
    if (!blk) return
    const nextInclude = !blk.include
    setExcludedBlocks((cur) => ({ ...cur, [key]: !nextInclude }))
  }

  const toggleSection = (key: string) => {
    const sec = quickPlan?.sections.find((s) => s.key === key)
    if (!sec || !quickPlan) return
    const nextInclude = !sec.include
    setExcludedSections((cur) => ({ ...cur, [key]: !nextInclude }))
    setExcludedBlocks((cur) => {
      const next = { ...cur }
      for (const b of quickPlan.blocks) {
        if (b.sectionKey === key) next[b.key] = !nextInclude
      }
      return next
    })
  }

  const includedQuickCount = quickPlan?.blocks.filter((b) => b.include).length ?? 0
  const includedAiCount = aiItems.filter((i) => i.include).length

  return (
    <dialog
      ref={ref}
      aria-label={t('pages.bridge.sendToMapTitle')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      className="m-auto flex h-[min(88dvh,740px)] w-[min(95vw,760px)] flex-col rounded-neo-lg border-2 border-line bg-surface-overlay p-0 text-ink neo-shadow-lg backdrop:bg-scrim [&:not([open])]:hidden"
    >
      <header className="flex items-start gap-3 border-b-2 border-line px-5 py-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-neo border-2 border-line bg-brand-soft text-ink">
          <Network size={19} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold">
            {selectionOnly ? t('pages.bridge.sendSelectionTitle') : t('pages.bridge.sendToMapTitle')}
          </h2>
          <p className="text-xs text-ink-muted">{t('pages.bridge.sendIntro')}</p>
        </div>
        <button
          type="button"
          onClick={close}
          aria-label={t('common.close')}
          className="flex size-9 cursor-pointer items-center justify-center rounded-neo hover:bg-paper-sunken"
        >
          <X size={18} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
        {wsStatus === 'loading' ? (
          <div className="flex items-center gap-2 py-8 text-sm text-ink-muted">
            <Spinner size={16} />
            <span>{t('common.loading')}</span>
          </div>
        ) : (
          <>
            {targetOptions.length > 0 && (
              <SelectField
                label={t('pages.bridge.targetPlace')}
                value={effectiveTarget}
                options={targetOptions}
                onChange={(e) => setTargetRootId(e.target.value)}
              />
            )}

            <div className="flex items-center gap-1.5 rounded-neo border-2 border-line bg-paper p-1">
              <button
                type="button"
                onClick={() => setMode('quick')}
                className={cn(
                  'flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-bold transition-colors',
                  mode === 'quick' ? 'bg-selected text-selected-ink' : 'text-ink hover:bg-paper-sunken',
                )}
              >
                <CheckSquare size={14} aria-hidden />
                <span>{t('pages.bridge.quickMode')}</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('ai')}
                className={cn(
                  'flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-bold transition-colors',
                  mode === 'ai' ? 'bg-selected text-selected-ink' : 'text-ink hover:bg-paper-sunken',
                )}
              >
                <Sparkles size={14} aria-hidden />
                <span>{t('pages.bridge.aiMode')}</span>
              </button>
            </div>

            {mode === 'quick' && quickPlan && (
              <div className="space-y-3">
                {quickPlan.truncated && (
                  <Alert tone="warning">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <AlertTriangle size={14} aria-hidden />
                      {t('pages.bridge.capNotice', {
                        max: MAX_BRIDGE_BLOCKS,
                        dropped: quickPlan.droppedCount,
                      })}
                    </span>
                  </Alert>
                )}

                {quickPlan.blocks.length === 0 ? (
                  <p className="rounded-neo border-2 border-dashed border-line-soft p-4 text-center text-sm text-ink-muted">
                    {t('pages.bridge.nothingToSend')}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {quickPlan.sections.map((sec) => {
                      const secBlocks = quickPlan.blocks.filter((b) => b.sectionKey === sec.key)
                      if (!secBlocks.length) return null
                      return (
                        <div
                          key={sec.key}
                          className="rounded-neo border-2 border-line bg-surface p-3"
                        >
                          <label className="flex cursor-pointer items-center gap-2 font-bold">
                            <input
                              type="checkbox"
                              checked={sec.include}
                              onChange={() => toggleSection(sec.key)}
                              className="size-4 accent-[var(--brand)]"
                            />
                            <span dir="auto" className="flex-1 truncate text-sm">
                              {sec.title}
                            </span>
                            <span className="rounded bg-paper-sunken px-1.5 py-0.5 text-[10px] font-bold text-ink-muted uppercase">
                              {sec.existingSectionId
                                ? t('pages.bridge.reuseSection')
                                : t('pages.bridge.newSection')}
                            </span>
                          </label>
                          <ul className="mt-2 space-y-1.5 ps-6">
                            {secBlocks.map((blk) => (
                              <li key={blk.key} className="flex items-start gap-2 text-xs">
                                <input
                                  type="checkbox"
                                  checked={blk.include}
                                  onChange={() => toggleBlock(blk.key)}
                                  className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
                                />
                                <div className={cn('min-w-0 flex-1', !blk.include && 'opacity-50')}>
                                  <div className="flex items-center gap-1.5">
                                    <span dir="auto" className="truncate font-semibold">
                                      {blk.title}
                                    </span>
                                    {blk.existingNodeId && (
                                      <span className="rounded bg-brand-soft px-1 text-[10px] font-bold">
                                        {t('pages.bridge.updateExisting')}
                                      </span>
                                    )}
                                    {blk.details.length > 0 && (
                                      <span className="text-[10px] text-ink-faint">
                                        ({blk.details.length})
                                      </span>
                                    )}
                                  </div>
                                  {blk.summary && (
                                    <p dir="auto" className="truncate text-[11px] text-ink-muted">
                                      {blk.summary}
                                    </p>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {mode === 'ai' && (
              <div className="space-y-3">
                {!aiKey ? (
                  <Alert tone="warning">
                    <Link to="/settings" className="font-semibold underline">
                      {t('ws.merge.needKey')}
                    </Link>
                  </Alert>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 rounded-neo border border-line-soft bg-paper p-3">
                      <p className="text-xs text-ink-muted">{t('pages.bridge.aiHint')}</p>
                      <Button
                        size="sm"
                        loading={aiLoading}
                        onClick={() => void runAiPlan()}
                      >
                        {t('ws.merge.find')}
                      </Button>
                    </div>
                    {aiItems.length > 0 && (
                      <ul className="space-y-2">
                        {aiItems.map((it) => (
                          <li
                            key={it.key}
                            className="flex items-start gap-2 rounded-neo border-2 border-line bg-surface p-2.5 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={it.include}
                              onChange={(e) =>
                                setAiItems((prev) =>
                                  prev.map((x) =>
                                    x.key === it.key ? { ...x, include: e.target.checked } : x,
                                  ),
                                )
                              }
                              className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
                            />
                            <div className={cn('min-w-0 flex-1', !it.include && 'opacity-50')}>
                              <p dir="auto" className="font-bold">
                                {it.action === 'detail'
                                  ? it.detail
                                  : it.action === 'new_section'
                                    ? it.section?.title
                                    : it.blocks.map((b) => b.title).join(', ')}
                              </p>
                              <p className="text-[11px] text-ink-muted">{it.action}</p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            )}

            {error && <Alert tone="danger">{error}</Alert>}
          </>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-line px-5 py-3">
        {wsMap && (
          <Link
            to={`/maps/${wsMap.id}`}
            className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
          >
            <ExternalLink size={13} aria-hidden />
            <span>{t('pages.bridge.openMap')}</span>
          </Link>
        )}
        <div className="ms-auto flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={close} disabled={applying}>
            {t('common.cancel')}
          </Button>
          {mode === 'quick' ? (
            <Button
              size="sm"
              loading={applying}
              disabled={!wsCanEdit || includedQuickCount === 0}
              onClick={() => void handleApplyQuick()}
            >
              {t('pages.bridge.sendCount', { count: includedQuickCount })}
            </Button>
          ) : (
            <Button
              size="sm"
              loading={applying}
              disabled={!wsCanEdit || includedAiCount === 0}
              onClick={() => void handleApplyAi()}
            >
              {t('pages.bridge.sendCount', { count: includedAiCount })}
            </Button>
          )}
        </div>
      </footer>
    </dialog>
  )
}
