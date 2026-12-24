import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronRight, Download, Eye, PanelLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Badge, IconButton, Logo, Spinner, buttonClasses, toast } from '@/components/ui'
import { useAuth } from '@/features/auth/authStore'
import { ExportDialog } from '@/features/export/ExportDialog'
import { SearchButton, SearchPalette } from '@/features/search/SearchPalette'
import { ThemeButton } from '@/features/settings/ThemeToggle'
import { ShareControls } from '@/features/sharing/ShareControls'
import { StudyButton } from '@/features/study/StudyButton'
import { useDeckSync } from '@/features/study/useDeckSync'
import { useLivePresence } from '@/features/workspace/live/LivePresence'
import type { ChannelStatus, LiveMessage } from '@/features/workspace/live/transport'
import { dexieDocCache } from '@/features/workspace/live/docCache'
import { supabaseDocStore } from '@/features/workspace/live/transport'
import { useWorkspace } from '@/features/workspace/workspaceStore'
import { useAppSettings } from '@/lib/appSettings'
import { cn } from '@/lib/cn'
import type {
  PageBoardJson,
  PageJsonContent,
  PageRefKind,
  PageSettings,
  SubjectRow,
} from '@/lib/database.types'
import { supabase } from '@/lib/supabase'
import { usePreferences } from '@/features/settings/preferencesStore'
import { useBuildStore } from './build/buildStore'
import { BOARD_CONVERT } from './board/changeMode'
import { buildBoardJson, touchesBoard } from './board/boardSnapshot'
import { formatLocalDateIso, openOrCreateDailyPage } from './daily/dailyPage'
import { maybeSeedWelcomePage } from './onboarding/welcomePage'
import { usePageCardSync } from './cards/usePageCardSync'
import { getPageSchema } from './editor/extensions'
import { LivePage } from './live/livePage'
import { pageDocToJson } from './live/pageDoc'
import { isSketchCanvas } from './notebook/settings'
import { openSupabasePagesChannel, type PagesChannel } from './live/pagesTransport'
import { firstLeafPageId, registerTreeBroadcast, usePagesStore } from './pagesStore'
import { PagesView } from './PagesView'
import { QuickSwitcherDialog } from './QuickSwitcherDialog'
import { countWords, extractBodyText, wholePageDoc } from './snapshot'
import { ViewSwitch } from './ViewSwitch'

/** pdf.js and the prompts are only fetched when somebody builds a page. */
const BuildPage = lazy(() => import('./build/BuildPage').then((m) => ({ default: m.BuildPage })))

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

export function PagesRoute() {
  const { t, i18n } = useTranslation()
  const { mapId = '', pageId: urlPageId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const wantsToday = useMemo(
    () => new URLSearchParams(location.search).get('today') === '1',
    [location.search],
  )
  /** Title of a lesson the library asked for (`?new=`). */
  const newTitle = useMemo(
    () => new URLSearchParams(location.search).get('new')?.trim() || null,
    [location.search],
  )
  const scrollUid = location.hash ? decodeURIComponent(location.hash.slice(1)) : null
  const userId = useAuth((s) => s.session?.user.id)
  const profileCreatedAt = useAuth((s) => s.profile?.created_at)
  const pagesEnabled = useAppSettings((s) => s.pagesEnabled)
  const pagesSettingsLoaded = useAppSettings((s) => s.loaded)
  const loadAppSettings = useAppSettings((s) => s.load)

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
  /** The cached copy is on screen and the real one is on its way: nothing can be created yet. */
  const stillCached = (wsFromCache || pagesFromCache) && navigator.onLine
  const subject = useSubject(wsMap?.subject_id)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false)
  const [liveEntry, setLiveEntry] = useState<{ key: string; lp: LivePage } | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [liveWords, setLiveWords] = useState(0)
  const [recoveredNotice, setRecoveredNotice] = useState(false)
  const [tooLargeNotice, setTooLargeNotice] = useState(false)
  const [seenOpenId, setSeenOpenId] = useState<string | null>(null)
  const [dismissedDeletedId, setDismissedDeletedId] = useState<string | null>(null)
  const [syncJson, setSyncJson] = useState<PageJsonContent | null>(null)
  const [syncBoard, setSyncBoard] = useState<{ pageId: string; json: PageBoardJson | null } | null>(
    null,
  )
  const buildRequest = useBuildStore((s) => s.request)
  const closeBuild = useBuildStore((s) => s.close)
  const cardSyntaxEnabled = usePreferences((s) => s.cardSyntax)

  const channelRef = useRef<PagesChannel | null>(null)
  const channelStatusRef = useRef<ChannelStatus>('connecting')
  const livePageRef = useRef<LivePage | null>(null)
  const titleRef = useRef('')
  const lastJsonRef = useRef<PageJsonContent | null>(null)

  const welcomeCheckedRef = useRef<string | null>(null)
  const todayHandledRef = useRef<string | null>(null)

  useDeckSync(mapId)
  useLivePresence(mapId, userId, urlPageId ?? null)

  useEffect(() => {
    void loadAppSettings()
  }, [loadAppSettings])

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
    if (!wantsToday || !mapId || pagesStatus !== 'ready' || wsStatus !== 'ready') return
    if (stillCached) return
    if (todayHandledRef.current === mapId) return
    todayHandledRef.current = mapId
    let cancelled = false
    setStoreCanEdit(canEdit)
    const rawLang = i18n.language?.slice(0, 2)
    const lang: 'en' | 'ar' | 'de' = rawLang === 'ar' || rawLang === 'de' ? rawLang : 'en'
    void openOrCreateDailyPage({
      mapId,
      dateIso: formatLocalDateIso(),
      lang,
      folderTitle: t('pages.daily.folder'),
      noteHeading: t('pages.daily.notesHeading'),
      tasksHeading: t('pages.daily.tasksHeading'),
    }).then((page) => {
      if (cancelled) {
        todayHandledRef.current = null
        return
      }
      if (page) {
        navigate(`/maps/${mapId}/pages/${page.id}`, { replace: true })
      } else {
        if (!canEdit) toast(t('pages.daily.notCreatedReadOnly'), 'info')
        navigate(`/maps/${mapId}/pages`, { replace: true })
      }
    })
    return () => {
      cancelled = true
    }
  }, [wantsToday, stillCached, mapId, pagesStatus, wsStatus, i18n.language, t, canEdit, setStoreCanEdit, navigate])

  // A new lesson from the library: create it once, then open it (and forget the `?new=`).
  const newHandledRef = useRef<string | null>(null)
  useEffect(() => {
    if (!newTitle || !mapId || pagesStatus !== 'ready' || wsStatus !== 'ready') return
    if (stillCached) return
    const key = `${mapId}:${location.key}`
    if (newHandledRef.current === key) return
    newHandledRef.current = key
    setStoreCanEdit(canEdit)
    void usePagesStore
      .getState()
      .createEntry({ kind: 'page', title: newTitle })
      .then((page) => {
        if (!page) toast(t('library.lesson.notCreated'), 'danger')
        navigate(`/maps/${mapId}/pages${page ? `/${page.id}` : ''}`, { replace: true })
      })
  }, [newTitle, stillCached, mapId, pagesStatus, wsStatus, location.key, canEdit, setStoreCanEdit, navigate, t])

  useEffect(() => {
    if (!mapId || pagesStatus !== 'ready' || wsStatus !== 'ready' || wantsToday) return
    if (welcomeCheckedRef.current === mapId) return
    welcomeCheckedRef.current = mapId
    const rawLang = i18n.language?.slice(0, 2)
    const lang: 'en' | 'ar' | 'de' = rawLang === 'ar' || rawLang === 'de' ? rawLang : 'en'
    void maybeSeedWelcomePage({
      mapId,
      canEdit,
      pagesEnabled,
      profileCreatedAt,
      lang,
    }).then((created) => {
      if (created && !urlPageId) {
        navigate(`/maps/${mapId}/pages/${created.id}`, { replace: true })
      }
    })
  }, [
    mapId,
    pagesStatus,
    wsStatus,
    wantsToday,
    canEdit,
    pagesEnabled,
    profileCreatedAt,
    i18n.language,
    urlPageId,
    navigate,
  ])

  useEffect(() => {
    setStoreCanEdit(canEdit)
    livePageRef.current?.setCanEdit(canEdit)
  }, [canEdit, setStoreCanEdit])

  // Reset store when navigating away from this map entirely.
  useEffect(
    () => () => {
      void usePagesStore.getState().flushSnapshot()
      usePagesStore.getState().reset()
      useBuildStore.getState().close()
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

  usePageCardSync({
    pageId: activePage?.id ?? null,
    contentJson: syncJson ?? activePage?.content_json ?? null,
    boardJson:
      syncBoard && syncBoard.pageId === activePage?.id ? syncBoard.json : activePage?.board_json,
    canEdit,
    enabled: cardSyntaxEnabled,
    isSketch: isSketchCanvas(activePage),
  })

  useEffect(() => {
    if (pagesStatus !== 'ready' || wantsToday) return
    if (!urlPageId && firstLeaf) {
      navigate(`/maps/${mapId}/pages/${firstLeaf}`, { replace: true })
    }
  }, [pagesStatus, wantsToday, urlPageId, firstLeaf, mapId, navigate])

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
          if (
            meta.settings &&
            typeof meta.settings === 'object' &&
            origin !== 'mynota:page:cache'
          ) {
            const cur = usePagesStore.getState().pages[target.id]
            const incoming = meta.settings
            if (cur && JSON.stringify(cur.settings) !== JSON.stringify(incoming)) {
              usePagesStore.setState((s) => {
                const existing = s.pages[target.id]
                if (!existing) return s
                return {
                  pages: { ...s.pages, [target.id]: { ...existing, settings: incoming } },
                }
              })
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

    // Editors report their own page text; this covers everything else that is saved with the page:
    // board items, the text of extra cards, annotations on a board, image labels and covers.
    let boardTimer: ReturnType<typeof setTimeout> | null = null
    let keepOldBoard = false
    const saveBoard = () => {
      boardTimer = null
      if (!usePagesStore.getState().canEdit) return
      const row = usePagesStore.getState().pages[target.id]
      const json = pageDocToJson(lp.doc)
      const boardJson = buildBoardJson(lp.doc)
      lastJsonRef.current = json
      setSyncJson(json)
      setSyncBoard({ pageId: target.id, json: boardJson })
      setLiveWords(countWords(extractBodyText(wholePageDoc(json, boardJson))))
      usePagesStore.getState().scheduleSnapshot({
        id: target.id,
        title: titleRef.current || (row?.title ?? target.title),
        contentJson: json,
        // Right after a board became a page the row keeps the board, so it is not lost at once.
        ...(keepOldBoard ? {} : { boardJson }),
      })
      keepOldBoard = false
    }
    const onAfterTransaction = (tr: Y.Transaction) => {
      if (!tr.local || cancelled || !touchesBoard(lp.doc, tr)) return
      if (tr.origin === BOARD_CONVERT) keepOldBoard = true
      if (boardTimer) clearTimeout(boardTimer)
      boardTimer = setTimeout(saveBoard, 400)
    }
    lp.doc.on('afterTransaction', onAfterTransaction)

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
      lp.doc.off('afterTransaction', onAfterTransaction)
      if (boardTimer) {
        clearTimeout(boardTimer)
        saveBoard()
      }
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

  // Global Ctrl+Alt+P / Cmd+Alt+P Quick Switcher shortcut.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        setQuickSwitcherOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleSelectPage = useCallback(
    (nextId: string, blockUid?: string) => {
      setDismissedDeletedId(null)
      const hash = blockUid ? `#${encodeURIComponent(blockUid)}` : ''
      navigate(`/maps/${mapId}/pages/${nextId}${hash}`)
    },
    [mapId, navigate],
  )

  const handleOpenRef = useCallback(
    (kind: PageRefKind, id: string, uid?: string) => {
      if (kind === 'node') {
        navigate(`/maps/${mapId}?node=${encodeURIComponent(id)}`)
      } else {
        handleSelectPage(id, uid)
      }
    },
    [mapId, navigate, handleSelectPage],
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
      setSyncJson(json)
      setLiveWords(countWords(extractBodyText(json)))
      scheduleSnapshot({
        id: activePage.id,
        title: titleRef.current,
        contentJson: json,
      })
    },
    [activePage, canEdit, scheduleSnapshot],
  )

  const handleUpdateSettings = useCallback(
    (patch: Partial<PageSettings>) => {
      if (!activePage || !canEdit) return
      const nextSettings: PageSettings = { ...activePage.settings, ...patch }
      livePageRef.current?.writeMeta({ settings: nextSettings })
      void usePagesStore.getState().updateSettings(activePage.id, patch)
    },
    [activePage, canEdit],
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

  const handleRestoreSnapshot = useCallback(() => {
    if (!activePage || !canEdit || !livePageRef.current) return
    const ok = livePageRef.current.restoreFromSnapshot(activePage)
    if (ok) {
      toast(t('pages.recovery.restored'), 'success')
    } else {
      toast(t('pages.recovery.nothingToRestore'), 'info')
    }
  }, [activePage, canEdit, t])

  const handleOpenDate = useCallback(
    async (dateIso?: string) => {
      if (!mapId) return
      const targetIso = dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : formatLocalDateIso()
      const rawLang = i18n.language?.slice(0, 2)
      const lang: 'en' | 'ar' | 'de' = rawLang === 'ar' || rawLang === 'de' ? rawLang : 'en'
      const page = await openOrCreateDailyPage({
        mapId,
        dateIso: targetIso,
        lang,
        folderTitle: t('pages.daily.folder'),
        noteHeading: t('pages.daily.notesHeading'),
        tasksHeading: t('pages.daily.tasksHeading'),
      })
      if (page) {
        handleSelectPage(page.id)
      } else if (!canEdit) {
        toast(t('pages.daily.notCreatedReadOnly'), 'info')
      } else {
        toast(t('pages.tree.actionFailed'), 'danger')
      }
    },
    [mapId, i18n.language, t, handleSelectPage, canEdit],
  )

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

  if (pagesSettingsLoaded && !pagesEnabled) {
    return (
      <main
        id="main"
        className="paper-dots flex h-dvh flex-col items-center justify-center gap-5 p-6 text-center"
      >
        <Logo />
        <h1 className="text-2xl font-bold">{t('pages.disabledTitle')}</h1>
        <p className="max-w-md text-ink-muted">{t('pages.disabledBody')}</p>
        <Link to={`/maps/${mapId}`} className={buttonClasses({})}>
          {t('pages.backToMap')}
        </Link>
      </main>
    )
  }

  if (buildRequest && userId && canEdit) {
    return (
      <Suspense
        fallback={
          <div className="flex h-dvh items-center justify-center bg-paper">
            <Spinner size={28} />
          </div>
        }
      >
        <BuildPage
          request={buildRequest}
          userId={userId}
          mapId={mapId}
          openPage={activePage && liveInstance ? { id: activePage.id, title: draftTitle } : null}
          live={liveInstance?.doc ?? null}
          onClose={(createdId) => {
            closeBuild()
            // The page got new blocks while its editor was away: cards and the next save follow them.
            if (liveInstance && createdId === activePage?.id) {
              const json = pageDocToJson(liveInstance.doc)
              lastJsonRef.current = json
              setSyncJson(json)
            }
            if (createdId) handleSelectPage(createdId)
          }}
        />
      </Suspense>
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
      <header data-buddy-avoid className="mynota-print-hide z-[var(--z-panel,20)] flex h-[60px] shrink-0 items-center gap-1 border-b-2 border-line bg-surface px-2 sm:gap-2.5 sm:px-4">
        <IconButton
          label={t('pages.tree.title')}
          className="lg:hidden"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen((o) => !o)}
        >
          <PanelLeft size={19} className="rtl:-scale-x-100" />
        </IconButton>

        <Link
          to="/library"
          className="hidden shrink-0 rounded-neo sm:inline-flex"
          aria-label={t('ws.backToLibrary')}
        >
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
          <StudyButton mapId={mapId} target={urlPageId ? (pages[urlPageId] ?? null) : null} />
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
        yDoc={liveInstance?.doc ?? null}
        staticContent={activePage?.content_json ?? null}
        drawerOpen={drawerOpen}
        scrollUid={scrollUid}
        onDrawerOpenChange={setDrawerOpen}
        onSelectPage={handleSelectPage}
        onOpenRef={handleOpenRef}
        onOpenToday={() => void handleOpenDate()}
        onOpenDate={(iso) => void handleOpenDate(iso)}
        onTitleChange={handleTitleChange}
        onTitleBlur={handleTitleBlur}
        onJsonChange={handleJsonChange}
        onUpdateSettings={handleUpdateSettings}
        onCreateFirstPage={() => void handleCreateFirstPage()}
        onOpenFirstPage={handleOpenFirstPage}
        recoveredNotice={recoveredNotice}
        tooLargeNotice={tooLargeNotice}
        deletedNotice={deletedNotice}
        onDismissDeleted={() => setDismissedDeletedId(urlPageId ?? null)}
        onRestoreSnapshot={handleRestoreSnapshot}
      />

      <SearchPalette />
      <QuickSwitcherDialog
        open={quickSwitcherOpen}
        mapId={mapId}
        pages={pages}
        onClose={() => setQuickSwitcherOpen(false)}
        onSelect={(id) => {
          if (pages[id]?.kind !== 'folder') handleSelectPage(id)
        }}
      />
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  )
}
