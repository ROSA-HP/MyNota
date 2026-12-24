import { createElement, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight,
  Copy,
  Download,
  FileInput,
  Eye,
  EyeOff,
  FileText,
  FolderInput,
  Images,
  Keyboard,
  LayoutTemplate,
  Layers,
  Link2,
  ListTree,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  MoveUpRight,
  Network,
  Palette,
  PenTool,
  Printer,
  RotateCcw,
  Search,
  SmilePlus,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Avatar } from '@/app/Avatar'
import { Dialog, toast } from '@/components/ui'
import { useAiKey } from '@/features/settings/aiKeyStore'
import { useDeck } from '@/features/study/deckStore'
import { chapterColor } from '@/features/workspace/canvas/visuals'
import { personName } from '@/features/workspace/live/LivePresence'
import { personColor } from '@/features/workspace/live/presence'
import { pagePeople, usePresence } from '@/features/workspace/live/presenceStore'
import { cn } from '@/lib/cn'
import type { PageRow } from '@/lib/database.types'
import { useAnnotationUi } from './annotations/annStore'
import { PortalPopover } from './components/PortalPopover'
import { getPageLucideIcon, PAGE_EMOJIS, PAGE_LUCIDE_ICONS } from './editor/icons'
import { computeHeaderSlots } from './headerCollapse'
import { canMovePage, collectPageDescendants, usePagesStore } from './pagesStore'
import { MAX_PAGE_TITLE } from './types'
import { WRITING_MODES, writingMode, type WritingMode } from './notebook/settings'

interface PageHeaderProps {
  page: PageRow
  canEdit: boolean
  focusMode?: boolean
  onToggleFocus?: () => void
  styleOpen?: boolean
  onOpenStyle?: () => void
  hasOutline?: boolean
  outlineCollapsed?: boolean
  onToggleOutline?: () => void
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
  onOpenPictures?: () => void
  onAddFromSource?: () => void
  onOpenFind?: () => void
  onOpenShortcuts?: () => void
  onRestoreSnapshot?: () => void
  linkedRootNodeId?: string | null
  onLangChange?: (lang: 'en' | 'ar' | 'de') => void
  onChangeMode?: (mode: WritingMode) => void
  onSelectPage?: (pageId: string) => void
  onDeleted?: () => void
}

function PageHeaderIcon({ icon }: { icon: string | null }) {
  const Icon = getPageLucideIcon(icon)
  if (Icon) {
    return createElement(Icon, {
      size: 16,
      className: 'text-[var(--nb-ink,#121c1b)]',
      'aria-hidden': true,
    })
  }
  if (icon) return <span className="leading-none">{icon}</span>
  return <SmilePlus size={15} className="opacity-65" aria-hidden />
}

/**
 * Single compact non-wrapping (~44px) header bar for a Page.
 * Priority-collapses secondary items cleanly using ResizeObserver, with everything else
 * housed inside the portalled `⋯` menu. Save state & word count live outside the header.
 */
export function PageHeader({
  page,
  canEdit,
  focusMode = false,
  onToggleFocus,
  styleOpen = false,
  onOpenStyle,
  hasOutline = false,
  outlineCollapsed = true,
  onToggleOutline,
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
  onOpenPictures,
  onAddFromSource,
  onOpenFind,
  onOpenShortcuts,
  onRestoreSnapshot,
  linkedRootNodeId,
  onLangChange,
  onChangeMode,
  onSelectPage,
  onDeleted,
}: PageHeaderProps) {
  const { t, i18n } = useTranslation()
  const pages = usePagesStore((s) => s.pages)
  const updateIcon = usePagesStore((s) => s.updateIcon)
  const updateSettings = usePagesStore((s) => s.updateSettings)
  const renameEntry = usePagesStore((s) => s.renameEntry)
  const duplicateEntry = usePagesStore((s) => s.duplicateEntry)
  const moveEntry = usePagesStore((s) => s.moveEntry)
  const softDeleteEntry = usePagesStore((s) => s.softDeleteEntry)
  const restoreEntry = usePagesStore((s) => s.restoreEntry)

  const here = usePresence((s) => s.here)
  const people = usePresence((s) => s.people)
  const viewers = pagePeople(here, page.id)

  const headerRef = useRef<HTMLDivElement>(null)
  const iconBtnRef = useRef<HTMLButtonElement>(null)
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)

  const [headerWidth, setHeaderWidth] = useState(900)
  const [iconOpen, setIconOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [renameDraft, setRenameDraft] = useState('')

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

  useEffect(() => {
    const el = headerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    setHeaderWidth(el.clientWidth || 900)
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (typeof w === 'number' && w > 0) setHeaderWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (renaming) {
      renameInputRef.current?.focus()
      renameInputRef.current?.select()
    }
  }, [renaming])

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

  const slots = computeHeaderSlots({
    availableWidth: headerWidth,
    hasStudy: pageCardStats.total > 0,
    hasViewers: viewers.length > 0,
    hasLink: Boolean(linkedRootNodeId),
  })

  const currentLang = (page.settings?.lang ?? i18n.language?.slice(0, 2) ?? 'en') as
    | 'en'
    | 'ar'
    | 'de'

  const studyLabel =
    pageCardStats.due > 0
      ? `${t('pages.cards.cardCount', { count: pageCardStats.total })} · ${t('pages.cards.dueCount', { count: pageCardStats.due })}`
      : t('pages.cards.cardCount', { count: pageCardStats.total })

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

  const handleSoftDelete = async () => {
    setMenuOpen(false)
    const removedIds = new Set(collectPageDescendants(pages, page.id))
    const removedRows = await softDeleteEntry(page.id)
    if (!removedRows) {
      toast(t('pages.tree.actionFailed'), 'danger')
      return
    }
    const label = page.title.trim() || t('pages.untitled')
    toast(t('pages.trash.movedToTrash', { title: label }), 'info', {
      durationMs: 10_000,
      action: {
        label: t('study.undo'),
        onClick: () => {
          void restoreEntry(removedRows.map((r) => r.id)).then((ok) => {
            if (ok && onSelectPage) onSelectPage(page.id)
          })
        },
      },
    })
    if (removedIds.has(page.id)) onDeleted?.()
  }

  const commitRename = async () => {
    const trimmed = renameDraft.trim().slice(0, MAX_PAGE_TITLE)
    setRenaming(false)
    if (!trimmed || trimmed === page.title) return
    const ok = await renameEntry(page.id, trimmed)
    if (!ok) toast(t('pages.tree.actionFailed'), 'danger')
  }

  return (
    <div
      ref={headerRef}
      className="mb-3 flex h-11 min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_12%,transparent)] pb-1.5 text-xs text-[var(--nb-ink-muted,#5c6865)]"
    >
      {/* Start: Icon picker + compact breadcrumb / click-to-rename title */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <button
          ref={iconBtnRef}
          type="button"
          disabled={!canEdit}
          onClick={() => setIconOpen((o) => !o)}
          aria-label={t('pages.header.pickIcon')}
          title={t('pages.header.pickIcon')}
          className={cn(
            'inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-transparent text-base transition-colors',
            canEdit &&
              'cursor-pointer hover:border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_20%,transparent)] hover:bg-[var(--nb-b,#f2ecdf)]',
          )}
        >
          <PageHeaderIcon icon={page.icon} />
        </button>

        <PortalPopover
          open={iconOpen && canEdit}
          anchorRef={iconBtnRef}
          onClose={() => setIconOpen(false)}
          align="start"
          role="dialog"
          ariaLabel={t('pages.header.pickIcon')}
          className="w-64 rounded-neo-lg border-2 border-line bg-surface-overlay p-2.5 text-ink neo-shadow-lg"
        >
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
                className="flex h-8 cursor-pointer items-center justify-center rounded text-lg hover:bg-paper-sunken"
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
        </PortalPopover>

        <nav
          aria-label={t('pages.header.breadcrumb')}
          className="flex min-w-0 items-center gap-1 overflow-hidden"
        >
          {folderPath.length > 0 && headerWidth >= 520 && (
            <span className="hidden shrink-0 items-center gap-1 opacity-75 sm:inline-flex">
              <span dir="auto" className="max-w-28 truncate font-medium">
                {folderPath.at(-1)?.title.trim() || t('pages.untitled')}
              </span>
              <ChevronRight size={12} aria-hidden className="shrink-0 opacity-60 rtl:-scale-x-100" />
            </span>
          )}
          {renaming ? (
            <input
              ref={renameInputRef}
              type="text"
              dir="auto"
              value={renameDraft}
              maxLength={MAX_PAGE_TITLE}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => void commitRename()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void commitRename()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  setRenaming(false)
                }
              }}
              className="min-w-0 flex-1 rounded border border-line bg-input-bg px-1.5 py-0.5 text-xs font-bold text-ink focus:outline-none"
            />
          ) : (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => {
                if (!canEdit) return
                setRenameDraft(page.title)
                setRenaming(true)
              }}
              title={canEdit ? t('pages.tree.rename') : undefined}
              className={cn(
                'min-w-0 truncate font-bold text-[var(--nb-ink,#121c1b)]',
                canEdit && 'cursor-text rounded px-1 py-0.5 hover:bg-[var(--nb-b,#f2ecdf)]',
              )}
            >
              <span dir="auto" className="truncate">
                {page.title.trim() || t('pages.untitled')}
              </span>
            </button>
          )}
        </nav>
      </div>

      {/* End: Viewers -> Map link -> Study chip -> Style -> `⋯` */}
      <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
        {slots.showViewers && (
          <div
            className="flex shrink-0 items-center"
            aria-label={t('pages.hereOnPage', { count: viewers.length })}
          >
            {viewers.slice(0, 3).map((h) => {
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

        {slots.showLinkChip && linkedRootNodeId && (
          <Link
            to={`/maps/${page.map_id}?node=${encodeURIComponent(linkedRootNodeId)}`}
            title={t('pages.bridge.onTheMap')}
            className="mynota-print-hide inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_18%,transparent)] bg-[var(--nb-b,#f2ecdf)] px-2 text-[11px] font-bold text-[var(--nb-ink,#121c1b)] hover:bg-[var(--nb-hl,#fde68a)]"
          >
            <Network size={12} aria-hidden />
            <span>{t('pages.bridge.onTheMap')}</span>
          </Link>
        )}

        {slots.showStudyChip && (
          <Link
            to={`/maps/${page.map_id}/study?page=${encodeURIComponent(page.id)}`}
            title={studyLabel}
            aria-label={studyLabel}
            className="mynota-print-hide inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_20%,transparent)] px-2 text-xs font-semibold text-[var(--nb-ink,#121c1b)] hover:bg-[var(--nb-b,#f2ecdf)]"
          >
            <Layers size={13} aria-hidden />
            {slots.showStudyText && <span className="tabular-nums">{studyLabel}</span>}
          </Link>
        )}

        {onOpenStyle && (
          <button
            type="button"
            onClick={onOpenStyle}
            aria-pressed={styleOpen}
            aria-label={t('pages.header.style')}
            title={t('pages.header.style')}
            className={cn(
              'mynota-print-hide inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-2 text-xs font-bold transition-colors',
              styleOpen
                ? 'border-transparent bg-[var(--nb-a,#0f766e)] text-[var(--nb-on-a,#ffffff)]'
                : 'border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_20%,transparent)] text-[var(--nb-ink,#121c1b)] hover:bg-[var(--nb-b,#f2ecdf)]',
            )}
          >
            <Palette size={13} aria-hidden />
            {slots.showStyleText && <span>{t('pages.header.style')}</span>}
          </button>
        )}

        {hasOutline && onToggleOutline && (
          <button
            type="button"
            onClick={onToggleOutline}
            aria-pressed={!outlineCollapsed}
            aria-label={t('pages.outline.title')}
            title={t('pages.outline.title')}
            className={cn(
              'mynota-print-hide inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors',
              !outlineCollapsed
                ? 'border-transparent bg-[var(--nb-a,#0f766e)] text-[var(--nb-on-a,#ffffff)]'
                : 'border-[color-mix(in_srgb,var(--nb-ink,#121c1b)_20%,transparent)] text-[var(--nb-ink,#121c1b)] hover:bg-[var(--nb-b,#f2ecdf)]',
            )}
          >
            <ListTree size={14} aria-hidden />
          </button>
        )}

        <button
          ref={menuBtnRef}
          type="button"
          aria-label={t('pages.tree.actions')}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
          className="mynota-print-hide relative inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--nb-ink-muted,#46524f)] hover:bg-[var(--nb-b,#f2ecdf)] hover:text-[var(--nb-ink,#121c1b)]"
        >
          <MoreHorizontal size={16} aria-hidden />
          {annOrphanCount > 0 && (
            <span
              className="absolute top-0.5 end-0.5 size-1.5 rounded-full bg-warning"
              aria-hidden
            />
          )}
        </button>

        <PortalPopover
          open={menuOpen}
          anchorRef={menuBtnRef}
          onClose={() => setMenuOpen(false)}
          align="end"
          ariaLabel={t('pages.tree.actions')}
          className="max-h-[75vh] w-60 overflow-y-auto rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow"
        >
          {/* Language row */}
          {canEdit && (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5">
              <span className="text-[11px] font-bold text-ink-faint uppercase">
                {t('pages.header.spellcheckLang')}
              </span>
              <div className="inline-flex overflow-hidden rounded border border-line-soft">
                {(['en', 'ar', 'de'] as const).map((lng) => (
                  <button
                    key={lng}
                    type="button"
                    onClick={() => {
                      if (onLangChange) onLangChange(lng)
                      else void updateSettings(page.id, { lang: lng })
                    }}
                    className={cn(
                      'cursor-pointer px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase',
                      currentLang === lng
                        ? 'bg-selected text-selected-ink'
                        : 'text-ink-muted hover:bg-paper-sunken',
                    )}
                  >
                    {lng}
                  </button>
                ))}
              </div>
            </div>
          )}

          {canEdit && onChangeMode && (
            <div className="px-2 py-1.5">
              <div className="mb-1 text-[11px] font-bold text-ink-faint uppercase">
                {t('pages.mode.title')}
              </div>
              <div className="flex overflow-hidden rounded border border-line-soft">
                {WRITING_MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="menuitemradio"
                    aria-checked={writingMode(page.settings) === m}
                    onClick={() => {
                      setMenuOpen(false)
                      onChangeMode(m)
                    }}
                    className={cn(
                      'min-h-7 flex-1 cursor-pointer px-1 text-[11px] font-bold',
                      writingMode(page.settings) === m
                        ? 'bg-selected text-selected-ink'
                        : 'text-ink-muted hover:bg-paper-sunken',
                    )}
                  >
                    {t(`pages.mode.${m}`)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Mode toggles */}
          <div className="my-1 h-px bg-line-subtle" />
          {onToggleFocus && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                onToggleFocus()
              }}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              {focusMode ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
              <span>{t('pages.header.focusMode')}</span>
            </button>
          )}
          {canEdit && onTogglePenOverlay && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                onTogglePenOverlay()
              }}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <PenTool size={14} aria-hidden />
              <span>{penOverlayActive ? t('pages.ink.closePen') : t('pages.ink.pen')}</span>
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                setAnnTool(annTool === 'arrow' ? 'select' : 'arrow')
              }}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <MoveUpRight size={14} aria-hidden />
              <span>{t('pages.ann.arrowTool')}</span>
              <span className="ms-auto font-mono text-[10px] text-ink-faint">A</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false)
              setAnnPanelOpen(!annPanelOpen)
            }}
            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
          >
            <Layers size={14} aria-hidden />
            <span>{t('pages.ann.panelTitle')}</span>
            {annCount > 0 && (
              <span className="ms-auto font-mono text-[10px] text-ink-faint">{annCount}</span>
            )}
          </button>
          {pageCardStats.total > 0 && onToggleHideRecall && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                onToggleHideRecall()
              }}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              {hideRecall ? <Eye size={14} aria-hidden /> : <EyeOff size={14} aria-hidden />}
              <span>{hideRecall ? t('pages.cards.showAll') : t('pages.cards.hideToRecall')}</span>
            </button>
          )}

          {/* Find & Shortcuts */}
          {(onOpenFind || onOpenShortcuts) && (
            <>
              <div className="my-1 h-px bg-line-subtle" />
              {onOpenFind && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onOpenFind()
                  }}
                  className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                >
                  <Search size={14} aria-hidden />
                  <span>{t('pages.find.label')}</span>
                  <span className="ms-auto font-mono text-[10px] text-ink-faint">Ctrl+F</span>
                </button>
              )}
              {onOpenShortcuts && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onOpenShortcuts()
                  }}
                  className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
                >
                  <Keyboard size={14} aria-hidden />
                  <span>{t('pages.shortcuts.title')}</span>
                  <span className="ms-auto font-mono text-[10px] text-ink-faint">?</span>
                </button>
              )}
            </>
          )}

          {/* Bridge / AI / Templates */}
          {(onOpenSendToMap || (hasAiKey && (onOpenAiTools || onOpenAiCards)) || onOpenSaveTemplate || onRestoreSnapshot) && (
            <div className="my-1 h-px bg-line-subtle" />
          )}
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

          {/* File actions */}
          <div className="my-1 h-px bg-line-subtle" />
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
          {onAddFromSource && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                onAddFromSource()
              }}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <FileInput size={14} aria-hidden />
              <span>{t('pages.build.menuAppend')}</span>
            </button>
          )}
          {onOpenPictures && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                onOpenPictures()
              }}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <Images size={14} aria-hidden />
              <span>{t('pages.img.manage')}</span>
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
            <>
              <div className="my-1 h-px bg-line-subtle" />
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleSoftDelete()}
                className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold text-danger hover:bg-danger-soft"
              >
                <Trash2 size={14} aria-hidden />
                <span>{t('ws.delete')}</span>
              </button>
            </>
          )}
        </PortalPopover>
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
    </div>
  )
}
