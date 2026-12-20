import { createElement, useMemo, useState } from 'react'
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  FolderInput,
  LayoutTemplate,
  Layers,
  Link2,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  MoveUpRight,
  Network,
  Palette,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  SmilePlus,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Avatar } from '@/app/Avatar'
import { Button, Dialog, toast } from '@/components/ui'
import { useAiKey } from '@/features/settings/aiKeyStore'
import { useDeck } from '@/features/study/deckStore'
import { chapterColor } from '@/features/workspace/canvas/visuals'
import { personName } from '@/features/workspace/live/LivePresence'
import { personColor } from '@/features/workspace/live/presence'
import { pagePeople, usePresence } from '@/features/workspace/live/presenceStore'
import { cn } from '@/lib/cn'
import type { PageRow } from '@/lib/database.types'
import { useAnnotationUi } from './annotations/annStore'
import { getPageLucideIcon, PAGE_EMOJIS, PAGE_LUCIDE_ICONS } from './editor/icons'
import {
  ZOOM_DEFAULT,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  clampZoom,
} from './notebook/settings'
import { canMovePage, usePagesStore } from './pagesStore'

interface PageHeaderProps {
  page: PageRow
  wordCount: number
  canEdit: boolean
  zoom?: number
  onZoomChange?: (zoom: number) => void
  focusMode?: boolean
  onToggleFocus?: () => void
  styleOpen?: boolean
  onOpenStyle?: () => void
  penOverlayActive?: boolean
  onTogglePenOverlay?: () => void
  hideRecall?: boolean
  onToggleHideRecall?: () => void
  onOpenAiCards?: () => void
  onOpenAiTools?: () => void
  onOpenSendToMap?: () => void
  onOpenSaveTemplate?: () => void
  onOpenExport?: () => void
  onOpenPrint?: () => void
  onRestoreSnapshot?: () => void
  linkedRootNodeId?: string | null
  onLangChange?: (lang: 'en' | 'ar' | 'de') => void
  onSelectPage?: (pageId: string) => void
  onDeleted?: () => void
}

function PageHeaderIcon({ icon }: { icon: string | null }) {
  const Icon = getPageLucideIcon(icon)
  if (Icon) {
    return createElement(Icon, {
      size: 17,
      className: 'text-[var(--nb-ink,#121c1b)]',
      'aria-hidden': true,
    })
  }
  if (icon) return <span>{icon}</span>
  return <SmilePlus size={16} className="opacity-65" aria-hidden />
}

export function PageHeader({
  page,
  wordCount,
  canEdit,
  zoom = ZOOM_DEFAULT,
  onZoomChange,
  focusMode = false,
  onToggleFocus,
  styleOpen = false,
  onOpenStyle,
  penOverlayActive = false,
  onTogglePenOverlay,
  hideRecall = false,
  onToggleHideRecall,
  onOpenAiCards,
  onOpenAiTools,
  onOpenSendToMap,
  onOpenSaveTemplate,
  onOpenExport,
  onOpenPrint,
  onRestoreSnapshot,
  linkedRootNodeId,
  onLangChange,
  onSelectPage,
  onDeleted,
}: PageHeaderProps) {
  const { t, i18n } = useTranslation()
  const pages = usePagesStore((s) => s.pages)
  const saveState = usePagesStore((s) => s.saveState)
  const fromCache = usePagesStore((s) => s.fromCache)
  const updateIcon = usePagesStore((s) => s.updateIcon)
  const updateSettings = usePagesStore((s) => s.updateSettings)
  const duplicateEntry = usePagesStore((s) => s.duplicateEntry)
  const moveEntry = usePagesStore((s) => s.moveEntry)
  const deleteEntry = usePagesStore((s) => s.deleteEntry)

  const here = usePresence((s) => s.here)
  const people = usePresence((s) => s.people)
  const viewers = pagePeople(here, page.id)

  const [iconOpen, setIconOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const annTool = useAnnotationUi((s) => s.tool)
  const setAnnTool = useAnnotationUi((s) => s.setTool)
  const annPanelOpen = useAnnotationUi((s) => s.panelOpen)
  const setAnnPanelOpen = useAnnotationUi((s) => s.setPanelOpen)
  const annOrphanCount = useAnnotationUi((s) => s.orphanIds.length)
  const annCount = useAnnotationUi((s) => s.items.length)
  const hasAiKey = useAiKey((s) => Boolean(s.key))
  const deckCards = useDeck((s) => s.cards)
  const deckProgress = useDeck((s) => s.progress)

  const [nowMs] = useState(() => Date.now())

  const pageCardStats = useMemo(() => {
    let total = 0
    let due = 0
    for (const c of Object.values(deckCards)) {
      if (c.page_id !== page.id || c.suspended) continue
      total += 1
      const p = deckProgress[c.id]
      if (!p || p.state === 0 || new Date(p.due).getTime() <= nowMs) due += 1
    }
    return { total, due }
  }, [deckCards, deckProgress, page.id, nowMs])

  // Build Folder › Page breadcrumb trail.
  const folderPath = useMemo(() => {
    const chain: PageRow[] = []
    let cur = page.parent_id ? pages[page.parent_id] : undefined
    const seen = new Set<string>()
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id)
      chain.unshift(cur)
      cur = cur.parent_id ? pages[cur.parent_id] : undefined
    }
    return chain
  }, [page.parent_id, pages])

  const folderOptions = useMemo(() => {
    return Object.values(pages).filter(
      (p) => p.kind === 'folder' && canMovePage(pages, page.id, p.id),
    )
  }, [pages, page.id])

  const currentLang = (page.settings?.lang ?? i18n.language?.slice(0, 2) ?? 'en') as
    | 'en'
    | 'ar'
    | 'de'

  const statusLabel = fromCache
    ? t('pages.header.offline')
    : saveState === 'saving'
      ? t('ws.saving')
      : saveState === 'pending'
        ? t('ws.unsaved')
        : saveState === 'error'
          ? t('ws.saveError')
          : t('ws.saved')

  const handleCopyLink = () => {
    setMenuOpen(false)
    const url = `${window.location.origin}/maps/${page.map_id}/pages/${page.id}`
    void navigator.clipboard?.writeText(url).then(() => {
      toast(t('pages.header.linkCopied'), 'success')
    })
  }

  const handleDuplicate = async () => {
    setMenuOpen(false)
    const copy = await duplicateEntry(page.id, t('pages.copySuffix'))
    if (copy && onSelectPage) onSelectPage(copy.id)
    else if (!copy) toast(t('pages.tree.actionFailed'), 'danger')
  }

  const handleMove = async (targetFolderId: string | null) => {
    setMoveOpen(false)
    const ok = await moveEntry(page.id, targetFolderId)
    if (!ok) toast(t('pages.tree.actionFailed'), 'danger')
  }

  const handleDelete = async () => {
    setDeleteOpen(false)
    const ok = await deleteEntry(page.id)
    if (ok) onDeleted?.()
    else toast(t('pages.tree.actionFailed'), 'danger')
  }

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--nb-ink-muted,#5c6865)]">
      <div className="flex min-w-0 items-center gap-2">
        <div className="relative">
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => setIconOpen((o) => !o)}
            aria-label={t('pages.header.pickIcon')}
            title={t('pages.header.pickIcon')}
            className={cn(
              'inline-flex size-8 items-center justify-center rounded-neo border border-transparent text-base transition-colors',
              canEdit &&
                'cursor-pointer hover:border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_22%,transparent)] hover:bg-[var(--nb-b,#f2ecdf)]',
            )}
          >
            <PageHeaderIcon icon={page.icon} />
          </button>

          {iconOpen && canEdit && (
            <>
              <button
                type="button"
                aria-hidden
                tabIndex={-1}
                onClick={() => setIconOpen(false)}
                className="fixed inset-0 z-30 cursor-default"
              />
              <div className="absolute start-0 top-9 z-40 w-64 rounded-neo-lg border-2 border-line bg-surface-overlay p-2.5 text-ink neo-shadow-lg">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-ink-faint uppercase">
                    {t('pages.header.emojis')}
                  </span>
                  {page.icon && (
                    <button
                      type="button"
                      onClick={() => {
                        void updateIcon(page.id, null)
                        setIconOpen(false)
                      }}
                      className="cursor-pointer text-[11px] font-semibold text-danger hover:underline"
                    >
                      {t('pages.header.removeIcon')}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {PAGE_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        void updateIcon(page.id, em)
                        setIconOpen(false)
                      }}
                      className="flex h-8 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken text-lg"
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 mb-1.5 text-[11px] font-bold text-ink-faint uppercase">
                  {t('pages.header.icons')}
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {PAGE_LUCIDE_ICONS.map(({ id, Icon, label }) => (
                    <button
                      key={id}
                      type="button"
                      title={label}
                      onClick={() => {
                        void updateIcon(page.id, id)
                        setIconOpen(false)
                      }}
                      className="flex h-8 cursor-pointer items-center justify-center rounded text-ink hover:bg-paper-sunken"
                    >
                      <Icon size={16} aria-hidden />
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <nav aria-label={t('pages.header.breadcrumb')} className="flex min-w-0 items-center gap-1">
          {folderPath.map((f) => (
            <span key={f.id} className="inline-flex min-w-0 items-center gap-1">
              <span dir="auto" className="max-w-28 truncate font-medium">
                {f.title.trim() || t('pages.untitled')}
              </span>
              <ChevronRight size={12} aria-hidden className="shrink-0 opacity-60 rtl:-scale-x-100" />
            </span>
          ))}
          <span dir="auto" className="max-w-36 truncate font-bold text-[var(--nb-ink,#121c1b)]">
            {page.title.trim() || t('pages.untitled')}
          </span>
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <span className="font-mono font-semibold tabular-nums">
          {t('pages.words', { count: wordCount })}
        </span>
        <span aria-hidden className="opacity-40">
          ·
        </span>
        <span className="inline-flex items-center gap-1 font-semibold">
          {saveState === 'saved' && !fromCache && <Check size={12} aria-hidden />}
          {statusLabel}
        </span>

        {linkedRootNodeId && (
          <Link
            to={`/maps/${page.map_id}?node=${encodeURIComponent(linkedRootNodeId)}`}
            title={t('pages.bridge.onTheMap')}
            className="mynota-print-hide inline-flex h-6 items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_18%,transparent)] bg-[var(--nb-b,#f2ecdf)] px-2 text-[11px] font-bold text-[var(--nb-ink,#121c1b)] hover:bg-[var(--nb-hl,#fde68a)]"
          >
            <Network size={11} aria-hidden />
            <span>{t('pages.bridge.onTheMap')}</span>
          </Link>
        )}

        {pageCardStats.total > 0 && (
          <Link
            to={`/maps/${page.map_id}/study?page=${encodeURIComponent(page.id)}`}
            title={t('pages.cards.studyThisPage')}
            className="mynota-print-hide inline-flex h-7 items-center gap-1.5 rounded-md border border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_18%,transparent)] px-2 font-semibold text-[var(--nb-ink,#121c1b)] hover:bg-[var(--nb-b,#f2ecdf)]"
          >
            <Layers size={12} aria-hidden />
            <span className="tabular-nums">
              {t('pages.cards.countDue', { total: pageCardStats.total, due: pageCardStats.due })}
            </span>
          </Link>
        )}

        {pageCardStats.total > 0 && onToggleHideRecall && (
          <button
            type="button"
            onClick={onToggleHideRecall}
            aria-pressed={hideRecall}
            title={hideRecall ? t('pages.cards.showAll') : t('pages.cards.hideToRecall')}
            aria-label={hideRecall ? t('pages.cards.showAll') : t('pages.cards.hideToRecall')}
            className={cn(
              'mynota-print-hide inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
              hideRecall
                ? 'bg-[var(--nb-a,#0f766e)] text-[var(--nb-on-a,#ffffff)]'
                : 'hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)]',
            )}
          >
            {hideRecall ? <Eye size={14} aria-hidden /> : <EyeOff size={14} aria-hidden />}
          </button>
        )}

        {canEdit && (
          <select
            aria-label={t('pages.header.spellcheckLang')}
            title={t('pages.header.spellcheckLang')}
            value={currentLang}
            onChange={(e) => {
              const val = e.target.value as 'en' | 'ar' | 'de'
              if (onLangChange) onLangChange(val)
              else void updateSettings(page.id, { lang: val })
            }}
            className="mynota-print-hide hidden h-7 cursor-pointer rounded border border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_20%,transparent)] bg-transparent px-1 font-mono text-[11px] font-bold text-[var(--nb-ink-muted,#46524f)] uppercase focus:outline-none sm:inline-block"
          >
            <option value="en">EN</option>
            <option value="ar">AR</option>
            <option value="de">DE</option>
          </select>
        )}

        {onZoomChange && (
          <div
            className="mynota-print-hide hidden items-center rounded border border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_18%,transparent)] sm:inline-flex"
            role="group"
            aria-label={t('pages.header.zoom')}
          >
            <button
              type="button"
              disabled={zoom <= ZOOM_MIN}
              onClick={() => onZoomChange(clampZoom(zoom - ZOOM_STEP))}
              aria-label={t('pages.header.zoomOut')}
              title={t('pages.header.zoomOut')}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-s hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)] disabled:cursor-default disabled:opacity-40"
            >
              <Minus size={11} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => onZoomChange(ZOOM_DEFAULT)}
              title={t('pages.header.zoomReset')}
              className="h-6 cursor-pointer px-1.5 font-mono text-[11px] font-bold tabular-nums hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)]"
            >
              {zoom}%
            </button>
            <button
              type="button"
              disabled={zoom >= ZOOM_MAX}
              onClick={() => onZoomChange(clampZoom(zoom + ZOOM_STEP))}
              aria-label={t('pages.header.zoomIn')}
              title={t('pages.header.zoomIn')}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-e hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)] disabled:cursor-default disabled:opacity-40"
            >
              <Plus size={11} aria-hidden />
            </button>
          </div>
        )}

        {onToggleFocus && (
          <button
            type="button"
            onClick={onToggleFocus}
            aria-pressed={focusMode}
            aria-label={t('pages.header.focusMode')}
            title={t('pages.header.focusMode')}
            className={cn(
              'mynota-print-hide inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
              focusMode
                ? 'bg-[var(--nb-a,#0f766e)] text-[var(--nb-on-a,#ffffff)]'
                : 'hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)]',
            )}
          >
            {focusMode ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
          </button>
        )}

        <button
          type="button"
          onClick={() => (onOpenPrint ? onOpenPrint() : window.print())}
          aria-label={t('pages.header.print')}
          title={t('pages.header.print')}
          className="mynota-print-hide hidden size-7 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)] sm:inline-flex"
        >
          <Printer size={14} aria-hidden />
        </button>

        {canEdit && (
          <button
            type="button"
            onClick={() => setAnnTool(annTool === 'arrow' ? 'select' : 'arrow')}
            aria-pressed={annTool === 'arrow'}
            aria-label={t('pages.ann.arrowTool')}
            title={`${t('pages.ann.arrowTool')} (A)`}
            className={cn(
              'mynota-print-hide inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
              annTool === 'arrow'
                ? 'bg-[var(--nb-a,#0f766e)] text-[var(--nb-on-a,#ffffff)]'
                : 'hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)]',
            )}
          >
            <MoveUpRight size={14} aria-hidden />
          </button>
        )}

        {canEdit && onTogglePenOverlay && (
          <button
            type="button"
            onClick={onTogglePenOverlay}
            aria-pressed={penOverlayActive}
            aria-label={t('pages.ink.pen')}
            title={t('pages.ink.pen')}
            className={cn(
              'mynota-print-hide inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
              penOverlayActive
                ? 'bg-[var(--nb-a,#0f766e)] text-[var(--nb-on-a,#ffffff)]'
                : 'hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)]',
            )}
          >
            <PenTool size={14} aria-hidden />
          </button>
        )}

        <button
          type="button"
          onClick={() => setAnnPanelOpen(!annPanelOpen)}
          aria-pressed={annPanelOpen}
          aria-label={t('pages.ann.panelTitle')}
          title={t('pages.ann.panelTitle')}
          className={cn(
            'mynota-print-hide relative inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
            annPanelOpen
              ? 'bg-[var(--nb-a,#0f766e)] text-[var(--nb-on-a,#ffffff)]'
              : 'hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)]',
          )}
        >
          <Layers size={14} aria-hidden />
          {annOrphanCount > 0 ? (
            <span
              className="absolute top-0.5 end-0.5 size-2 rounded-full bg-warning"
              aria-hidden
            />
          ) : annCount > 0 ? (
            <span
              className="absolute top-0.5 end-0.5 size-1.5 rounded-full bg-[var(--nb-a,#0f766e)]"
              aria-hidden
            />
          ) : null}
        </button>

        {onOpenStyle && (
          <button
            type="button"
            onClick={onOpenStyle}
            aria-pressed={styleOpen}
            aria-label={t('pages.header.style')}
            title={t('pages.header.style')}
            className={cn(
              'mynota-print-hide inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-xs font-bold transition-colors',
              styleOpen
                ? 'border-transparent bg-[var(--nb-a,#0f766e)] text-[var(--nb-on-a,#ffffff)]'
                : 'border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_22%,transparent)] text-[var(--nb-ink,#121c1b)] hover:bg-[var(--nb-b,#f2ecdf)]',
            )}
          >
            <Palette size={13} aria-hidden />
            <span className="max-sm:hidden">{t('pages.header.style')}</span>
          </button>
        )}

        {viewers.length > 0 && (
          <div
            className="flex items-center"
            aria-label={t('pages.hereOnPage', { count: viewers.length })}
          >
            {viewers.slice(0, 4).map((h) => {
              const p = people[h.userId]
              return (
                <span
                  key={h.session}
                  title={personName(p)}
                  className="-ms-1.5 rounded-full first:ms-0"
                  style={{
                    boxShadow: `0 0 0 2px ${chapterColor(personColor(h.userId)).strong}`,
                  }}
                >
                  <Avatar
                    name={p?.name ?? ''}
                    username={p?.username ?? '?'}
                    url={p?.avatar_url ?? null}
                    size={22}
                  />
                </span>
              )
            })}
          </div>
        )}

        <div className="mynota-print-hide relative">
          <button
            type="button"
            aria-label={t('pages.tree.actions')}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-[var(--nb-ink-muted,#46524f)] hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)]"
          >
            <MoreHorizontal size={16} aria-hidden />
          </button>

          {menuOpen && (
            <>
              <button
                type="button"
                aria-hidden
                tabIndex={-1}
                onClick={() => setMenuOpen(false)}
                className="fixed inset-0 z-30 cursor-default"
              />
              <div
                role="menu"
                className="absolute end-0 top-8 z-40 w-52 rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow"
              >
                {canEdit && onOpenSendToMap && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenSendToMap()
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                  >
                    <Network size={14} aria-hidden />
                    <span>{t('pages.bridge.sendToMap')}</span>
                  </button>
                )}
                {canEdit && hasAiKey && onOpenAiTools && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenAiTools()
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                  >
                    <Sparkles size={14} aria-hidden />
                    <span>{t('pages.ai.menuItem')}</span>
                  </button>
                )}
                {canEdit && hasAiKey && onOpenAiCards && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenAiCards()
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                  >
                    <Sparkles size={14} aria-hidden />
                    <span>{t('pages.cards.aiMenu')}</span>
                  </button>
                )}
                {canEdit && onOpenSaveTemplate && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenSaveTemplate()
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                  >
                    <LayoutTemplate size={14} aria-hidden />
                    <span>{t('pages.templates.saveAction')}</span>
                  </button>
                )}
                {canEdit && onRestoreSnapshot && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onRestoreSnapshot()
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                  >
                    <RotateCcw size={14} aria-hidden />
                    <span>{t('pages.recovery.restoreAction')}</span>
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleDuplicate()}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                  >
                    <Copy size={14} aria-hidden />
                    <span>{t('pages.tree.duplicate')}</span>
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      setMoveOpen(true)
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                  >
                    <FolderInput size={14} aria-hidden />
                    <span>{t('pages.header.moveTo')}</span>
                  </button>
                )}
                {onOpenExport && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenExport()
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                  >
                    <Download size={14} aria-hidden />
                    <span>{t('pages.export.menuItem')}</span>
                  </button>
                )}
                {onOpenPrint && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenPrint()
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                  >
                    <Printer size={14} aria-hidden />
                    <span>{t('pages.print.menuItem')}</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleCopyLink}
                  className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                >
                  <Link2 size={14} aria-hidden />
                  <span>{t('pages.header.copyLink')}</span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      setDeleteOpen(true)
                    }}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold text-danger hover:bg-danger-soft"
                  >
                    <Trash2 size={14} aria-hidden />
                    <span>{t('ws.delete')}</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <Dialog
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        title={t('pages.header.moveTo')}
        className="max-w-sm"
      >
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => void handleMove(null)}
            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-neo px-2.5 text-start text-sm font-semibold hover:bg-paper-sunken"
          >
            <FileText size={14} aria-hidden />
            <span>{t('pages.header.topLevel')}</span>
          </button>
          {folderOptions.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => void handleMove(f.id)}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-neo px-2.5 text-start text-sm font-semibold hover:bg-paper-sunken"
            >
              <FolderInput size={14} aria-hidden />
              <span dir="auto" className="truncate">
                {f.title.trim() || t('pages.untitled')}
              </span>
            </button>
          ))}
        </div>
      </Dialog>

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('pages.tree.deleteTitle', {
          title: page.title.trim() || t('pages.untitled'),
        })}
        className="max-w-sm"
      >
        <p className="text-sm text-ink-muted">{t('pages.tree.deletePageBody')}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setDeleteOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" size="sm" onClick={() => void handleDelete()}>
            {t('ws.delete')}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
