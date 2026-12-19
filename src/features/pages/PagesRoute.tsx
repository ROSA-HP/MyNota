import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronRight, Download, Eye, Layers, PanelLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { Badge, IconButton, Logo, Spinner, buttonClasses } from '@/components/ui'
import { useAuth } from '@/features/auth/authStore'
import { ExportDialog } from '@/features/export/ExportDialog'
import { SearchButton, SearchPalette } from '@/features/search/SearchPalette'
import { ThemeButton } from '@/features/settings/ThemeToggle'
import { ShareControls } from '@/features/sharing/ShareControls'
import { useDeck } from '@/features/study/deckStore'
import { deckCounts } from '@/features/study/mastery'
import { useDeckSync } from '@/features/study/useDeckSync'
import { useLivePresence } from '@/features/workspace/live/LivePresence'
import type { ChannelStatus, LiveMessage } from '@/features/workspace/live/transport'
import { dexieDocCache } from '@/features/workspace/live/docCache'
import { supabaseDocStore } from '@/features/workspace/live/transport'
import { useWorkspace } from '@/features/workspace/workspaceStore'
import { cn } from '@/lib/cn'
import type { PageJsonContent, SubjectRow } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'
import { getPageSchema } from './editor/extensions'
import { LivePage } from './live/livePage'
import { pageDocToJson } from './live/pageDoc'
import { openSupabasePagesChannel, type PagesChannel } from './live/pagesTransport'
import { firstLeafPageId, registerTreeBroadcast, usePagesStore } from './pagesStore'
import { PagesView } from './PagesView'
import { countWords, extractBodyText } from './snapshot'
import { ViewSwitch } from './ViewSwitch'

function useSubject(subjectId: string | null | undefined) {
  const [subject, setSubject] = useState<Pick<SubjectRow, 'id' | 'name'> | null>(null)
  useEffect(() => {
    if (!subjectId) return
    let cancelled = false
    void supabase
      .from('subjects')
      .select('id, name')
      .eq('id', subjectId)
      .maybeSingle()
      .then(({ data }) => !cancelled && setSubject(data))
    return () => {
      cancelled = true
    }
  }, [subjectId])
  return subjectId && subject?.id === subjectId ? subject : null
}

function PagesSaveIndicator() {
  const { t } = useTranslation()
  const state = usePagesStore((s) => s.saveState)
  const label = {
    saved: t('ws.saved'),
    saving: t('ws.saving'),
    pending: t('ws.unsaved'),
    error: t('ws.saveError'),
  }[state]
  return (
    <span
      role="status"
      key={state}
      className={cn(
        'hidden animate-fade items-center gap-1.5 text-[13px] font-semibold md:inline-flex',
        state === 'error' ? 'text-warning' : state === 'saved' ? 'text-success' : 'text-ink-muted',
      )}
    >
      {state === 'saving' && <Spinner size={12} />}
      {state === 'saved' && <Check size={14} strokeWidth={3} aria-hidden className="animate-pop" />}
      {label}
    </span>
  )
}

function StudyLinkButton({ mapId }: { mapId: string }) {
  const { t } = useTranslation()
  const due = useDeck((s) =>
    s.mapId === mapId && s.status === 'ready'
      ? deckCounts(Object.values(s.cards), s.progress).due
      : 0,
  )
  const hasCards = useDeck(
    (s) => s.mapId === mapId && Object.values(s.cards).some((c) => !c.suspended),
  )
  if (!hasCards) return null
  return (
    <Link
      to={`/maps/${mapId}/study`}
      className={buttonClasses({ variant: 'secondary', size: 'sm' })}
    >
      <Layers size={16} aria-hidden />
      <span className="hidden xl:inline">{t('ws.study')}</span>
      {due > 0 && <Badge tone="brand">{due}</Badge>}
    </Link>
  )
}

export function PagesRoute() {
  const { t } = useTranslation()
  const { mapId = '', pageId: urlPageId } = useParams()
  const navigate = useNavigate()
  const userId = useAuth((s) => s.session?.user.id)

  const wsStatus = useWorkspace((s) => s.status)
  const wsMap = useWorkspace((s) => s.map)
  const role = useWorkspace((s) => s.role)
  const wsFromCache = useWorkspace((s) => s.fromCache)
  const loadWorkspace = useWorkspace((s) => s.load)

  const pagesStatus = usePagesStore((s) => s.status)
  const pages = usePagesStore((s) => s.pages)
  const pagesFromCache = usePagesStore((s) => s.fromCache)
  const loadPages = usePagesStore((s) => s.load)
  const refreshPages = usePagesStore((s) => s.refresh)
  const setStoreCanEdit = usePagesStore((s) => s.setCanEdit)
  const createEntry = usePagesStore((s) => s.createEntry)
  const renameEntry = usePagesStore((s) => s.renameEntry)
  const scheduleSnapshot = usePagesStore((s) => s.scheduleSnapshot)
  const flushSnapshot = usePagesStore((s) => s.flushSnapshot)

  const canEdit = !wsFromCache && !pagesFromCache && (role === 'owner' || role === 'editor')
  const subject = useSubject(wsMap?.subject_id)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [liveEntry, setLiveEntry] = useState<{ key: string; lp: LivePage } | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [liveWords, setLiveWords] = useState(0)
  const [recoveredNotice, setRecoveredNotice] = useState(false)
  const [tooLargeNotice, setTooLargeNotice] = useState(false)
  const [seenOpenId, setSeenOpenId] = useState<string | null>(null)
  const [dismissedDeletedId, setDismissedDeletedId] = useState<string | null>(null)

  const channelRef = useRef<PagesChannel | null>(null)
  const channelStatusRef = useRef<ChannelStatus>('connecting')
  const livePageRef = useRef<LivePage | null>(null)
  const titleRef = useRef('')
  const lastJsonRef = useRef<PageJsonContent | null>(null)

  useDeckSync(mapId)
  useLivePresence(mapId, userId, urlPageId ?? null)

  // Load workspace map + role metadata.
  useEffect(() => {
    if (userId && mapId) void loadWorkspace(mapId, userId)
  }, [mapId, userId, loadWorkspace])

  // Load page tree once map metadata is known.
  useEffect(() => {
    if (!userId || !mapId || wsStatus !== 'ready') return
    void loadPages(mapId, userId, canEdit)
  }, [mapId, userId, wsStatus, loadPages, canEdit])

  useEffect(() => {
    setStoreCanEdit(canEdit)
    livePageRef.current?.setCanEdit(canEdit)
  }, [canEdit, setStoreCanEdit])

  // Reset store when navigating away from this map entirely.
  useEffect(
    () => () => {
      void usePagesStore.getState().flushSnapshot()
      usePagesStore.getState().reset()
    },
    [mapId],
  )

  // Open one private Realtime channel `map:<mapId>:pages` per map (isolated from map:<mapId>).
  useEffect(() => {
    if (!mapId || !userId || wsFromCache) return
    const ch = openSupabasePagesChannel(
      mapId,
      (msg: LiveMessage) => {
        livePageRef.current?.receive(msg)
      },
      (st: ChannelStatus) => {
        channelStatusRef.current = st
        livePageRef.current?.setStatus(st)
      },
      () => {
        void refreshPages()
      },
    )
    channelRef.current = ch
    registerTreeBroadcast(() => ch.sendTreeChanged())
    return () => {
      registerTreeBroadcast(null)
      ch.close()
      channelRef.current = null
    }
  }, [mapId, userId, wsFromCache, refreshPages])

  // Resolve active page from URL or fall back to first leaf page in the tree.
  const pageList = useMemo(() => Object.values(pages), [pages])
  const firstLeaf = useMemo(() => firstLeafPageId(pageList), [pageList])
  const activePage = useMemo(() => {
    if (!urlPageId) return null
    const row = pages[urlPageId]
    return row && row.kind !== 'folder' ? row : null
  }, [pages, urlPageId])

  useEffect(() => {
    if (pagesStatus !== 'ready') return
    if (!urlPageId && firstLeaf) {
      navigate(`/maps/${mapId}/pages/${firstLeaf}`, { replace: true })
    }
  }, [pagesStatus, urlPageId, firstLeaf, mapId, navigate])

  // Detect when the currently open page is deleted remotely.
  const activeExists = Boolean(urlPageId && pages[urlPageId])
  if (pagesStatus === 'ready' && activeExists && urlPageId && seenOpenId !== urlPageId) {
    setSeenOpenId(urlPageId)
  } else if ((!urlPageId || pagesStatus !== 'ready') && seenOpenId !== null) {
    setSeenOpenId(null)
  }
  const deletedNotice =
    pagesStatus === 'ready' &&
    Boolean(urlPageId) &&
    !activeExists &&
    seenOpenId === urlPageId &&
    dismissedDeletedId !== urlPageId

  const sessionKey =
    activePage && userId && mapId && !wsFromCache && !pagesFromCache
      ? `${mapId}:${userId}:${activePage.id}`
      : null
  const liveInstance = sessionKey && liveEntry?.key === sessionKey ? liveEntry.lp : null

  // Manage per-page Yjs LivePage session.
  useEffect(() => {
    const target = activePage
    if (!target || !userId || !mapId || !sessionKey || wsFromCache || pagesFromCache) {
      return
    }

    let cancelled = false
    titleRef.current = target.title
    lastJsonRef.current = target.content_json
    usePagesStore.getState().seedFingerprint(target)

    const lp = new LivePage(
      mapId,
      target.id,
      userId,
      canEdit,
      {
        store: supabaseDocStore,
        cache: dexieDocCache,
        schema: getPageSchema(),
      },
      {
        onMetaChange: (meta, origin) => {
          if (cancelled) return
          if (typeof meta.title === 'string' && meta.title !== titleRef.current) {
            titleRef.current = meta.title
            setDraftTitle(meta.title)
            if (origin !== 'mynota:page:cache') {
              const cur = usePagesStore.getState().pages[target.id]
              const nextTitle = meta.title
              if (cur && cur.title !== nextTitle) {
                usePagesStore.setState((s) => {
                  const existing = s.pages[target.id]
                  if (!existing) return s
                  return {
                    pages: { ...s.pages, [target.id]: { ...existing, title: nextTitle } },
                  }
                })
              }
            }
          }
        },
        onSaving: (pending, failed) => {
          if (cancelled) return
          const storeState = usePagesStore.getState()
          if (failed) storeState.setSaveState('error')
          else if (pending && storeState.saveState === 'saved') storeState.setSaveState('pending')
          else if (!pending && storeState.saveState !== 'saving') storeState.setSaveState('saved')
        },
        onRecoveredFromSnapshot: () => {
          if (!cancelled) setRecoveredNotice(true)
        },
        onTooLargeUpdate: () => {
          if (!cancelled) setTooLargeNotice(true)
        },
      },
      channelRef.current,
    )
    livePageRef.current = lp

    void lp
      .load(target)
      .then(() => {
        if (cancelled) return
        const meta = lp.meta()
        const resolvedTitle = typeof meta.title === 'string' ? meta.title : target.title
        titleRef.current = resolvedTitle
        setDraftTitle(resolvedTitle)
        setLiveWords(target.word_count)
        setRecoveredNotice(false)
        setTooLargeNotice(false)
        lp.setStatus(channelStatusRef.current)
        setLiveEntry({ key: sessionKey, lp })
      })
      .catch(() => {
        if (!cancelled) setLiveEntry(null)
      })

    return () => {
      cancelled = true
      void usePagesStore.getState().flushSnapshot()
      if (livePageRef.current === lp) livePageRef.current = null
      lp.close({ keepChannel: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- role updates go through setCanEdit
  }, [activePage?.id, userId, mapId, sessionKey, wsFromCache, pagesFromCache])

  // Resync on reconnect and protect unsaved work on tab close.
  useEffect(() => {
    const onOnline = () => {
      void livePageRef.current?.resync()
      void flushSnapshot()
      void refreshPages()
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const lp = livePageRef.current
      const st = usePagesStore.getState().saveState
      if (lp?.hasUnsaved() || st === 'pending' || st === 'saving' || st === 'error') {
        void lp?.saveNow()
        void flushSnapshot()
        e.preventDefault()
      }
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [flushSnapshot, refreshPages])

  const handleSelectPage = useCallback(
    (nextId: string) => {
      setDismissedDeletedId(null)
      navigate(`/maps/${mapId}/pages/${nextId}`)
    },
    [mapId, navigate],
  )

  const handleTitleChange = useCallback(
    (next: string) => {
      if (!activePage || !canEdit) return
      titleRef.current = next
      setDraftTitle(next)
      livePageRef.current?.writeMeta({ title: next })
      const contentJson =
        lastJsonRef.current ??
        (livePageRef.current ? pageDocToJson(livePageRef.current.doc) : activePage.content_json)
      scheduleSnapshot({ id: activePage.id, title: next, contentJson })
    },
    [activePage, canEdit, scheduleSnapshot],
  )

  const handleTitleBlur = useCallback(() => {
    if (!activePage || !canEdit) return
    void renameEntry(activePage.id, titleRef.current)
  }, [activePage, canEdit, renameEntry])

  const handleJsonChange = useCallback(
    (json: PageJsonContent) => {
      if (!activePage || !canEdit) return
      lastJsonRef.current = json
      setLiveWords(countWords(extractBodyText(json)))
      scheduleSnapshot({
        id: activePage.id,
        title: titleRef.current,
        contentJson: json,
      })
    },
    [activePage, canEdit, scheduleSnapshot],
  )

  const handleCreateFirstPage = useCallback(async () => {
    if (!canEdit) return
    const created = await createEntry({ kind: 'page', parentId: null, title: '' })
    if (created) navigate(`/maps/${mapId}/pages/${created.id}`)
  }, [canEdit, createEntry, mapId, navigate])

  const handleOpenFirstPage = useCallback(() => {
    setDismissedDeletedId(urlPageId ?? null)
    if (firstLeaf) navigate(`/maps/${mapId}/pages/${firstLeaf}`, { replace: true })
    else navigate(`/maps/${mapId}/pages`, { replace: true })
  }, [firstLeaf, mapId, navigate, urlPageId])

  if (wsStatus === 'loading' || wsStatus === 'idle' || (pagesStatus === 'loading' && !pageList.length)) {
    return (
      <div className="flex h-dvh items-center justify-center bg-paper">
        <Spinner size={28} />
      </div>
    )
  }

  if (wsStatus === 'notFound' || wsStatus === 'error' || !wsMap) {
    return (
      <main
        id="main"
        className="paper-dots flex h-dvh flex-col items-center justify-center gap-5 p-6 text-center"
      >
        <Logo />
        <h1 className="text-2xl font-bold">
          {wsStatus === 'notFound' ? t('ws.notFoundTitle') : t('ws.loadFailed')}
        </h1>
        {wsStatus === 'notFound' && <p className="text-ink-muted">{t('ws.notFoundBody')}</p>}
        <Link to="/library" className={buttonClasses({})}>
          {t('ws.backToLibrary')}
        </Link>
      </main>
    )
  }

  const fragment = liveInstance ? liveInstance.doc.getXmlFragment('content') : null
  const displayTitle = activePage
    ? liveInstance
      ? draftTitle
      : activePage.title
    : ''
  const displayWords = activePage ? (liveInstance ? liveWords : activePage.word_count) : 0

  return (
    <div className="flex h-dvh flex-col bg-paper text-ink">
      <header className="z-20 flex h-[60px] shrink-0 items-center gap-1.5 border-b-2 border-line bg-surface px-2.5 sm:gap-2.5 sm:px-4 max-sm:overflow-x-auto max-sm:[scrollbar-width:none]">
        <IconButton
          label={t('pages.tree.title')}
          className="lg:hidden"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen((o) => !o)}
        >
          <PanelLeft size={19} className="rtl:-scale-x-100" />
        </IconButton>

        <Link to="/library" className="shrink-0 rounded-neo" aria-label={t('ws.backToLibrary')}>
          <Logo withText={false} />
        </Link>

        <nav
          aria-label="Breadcrumb"
          className="hidden min-w-0 items-center gap-1.5 text-sm font-medium text-ink-muted sm:flex"
        >
          <Link to="/library" className="hover:text-ink">
            {t('nav.library')}
          </Link>
          <ChevronRight
            size={14}
            aria-hidden
            className="shrink-0 rtl:-scale-x-100"
          />
          {subject && (
            <>
              <Link
                to={`/library?subject=${subject.id}`}
                dir="auto"
                className="hidden max-w-40 truncate hover:text-ink md:inline"
              >
                {subject.name}
              </Link>
              <ChevronRight
                size={14}
                aria-hidden
                className="hidden shrink-0 md:block rtl:-scale-x-100"
              />
            </>
          )}
          <h1 dir="auto" className="truncate text-base font-bold text-ink">
            {wsMap.title}
          </h1>
        </nav>

        <ViewSwitch mode="pages" mapId={mapId} />
        <PagesSaveIndicator />

        {(role === 'viewer' || wsFromCache || pagesFromCache) && (
          <Badge tone="neutral" className="shrink-0">
            <Eye size={12} aria-hidden />{' '}
            {wsFromCache || pagesFromCache ? t('ws.fromCache') : t('ws.readOnly')}
          </Badge>
        )}

        <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <SearchButton compact />
          <ThemeButton className="max-sm:hidden" />
          <IconButton
            label={t('export.open')}
            className="max-sm:hidden"
            onClick={() => setExportOpen(true)}
          >
            <Download size={18} aria-hidden />
          </IconButton>
          <StudyLinkButton mapId={mapId} />
          <ShareControls mapId={mapId} />
        </div>
      </header>

      <PagesView
        activePage={activePage}
        title={displayTitle}
        wordCount={displayWords}
        canEdit={canEdit}
        hasAnyPages={pageList.some((p) => p.kind !== 'folder')}
        fragment={fragment}
        staticContent={activePage?.content_json ?? null}
        drawerOpen={drawerOpen}
        onDrawerOpenChange={setDrawerOpen}
        onSelectPage={handleSelectPage}
        onTitleChange={handleTitleChange}
        onTitleBlur={handleTitleBlur}
        onJsonChange={handleJsonChange}
        onCreateFirstPage={() => void handleCreateFirstPage()}
        onOpenFirstPage={handleOpenFirstPage}
        recoveredNotice={recoveredNotice}
        tooLargeNotice={tooLargeNotice}
        deletedNotice={deletedNotice}
        onDismissDeleted={() => setDismissedDeletedId(urlPageId ?? null)}
      />

      <SearchPalette />
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  )
}
