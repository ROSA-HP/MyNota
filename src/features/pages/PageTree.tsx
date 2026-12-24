import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Copy,
  FileInput,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  LayoutTemplate,
  Layers,
  MoreHorizontal,
  PanelLeftClose,
  PenTool,
  Pencil,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from '@/components/ui'
import { chapterColor } from '@/features/workspace/canvas/visuals'
import { personName } from '@/features/workspace/live/LivePresence'
import { personColor, type Here } from '@/features/workspace/live/presence'
import { pagePeople, usePresence, type PersonInfo } from '@/features/workspace/live/presenceStore'
import { cn } from '@/lib/cn'
import type { PageRow } from '@/lib/database.types'
import { PortalPopover } from './components/PortalPopover'
import { nextDefaultTitle } from './defaultNames'
import { getPageLucideIcon } from './editor/icons'
import {
  readCollapsedFolders,
  readFavoritePages,
  readRecentPages,
  writeCollapsedFolders,
  writeFavoritePages,
} from './layoutPrefs'
import { useBuildStore } from './build/buildStore'
import {
  buildPageTree,
  canMovePage,
  collectPageDescendants,
  depthUnderParent,
  orderedSiblings,
  usePagesStore,
} from './pagesStore'
import { extractPageRefs, pageRowDoc } from './snapshot'
import { TemplateGalleryDialog, type TemplateApplyPayload } from './templates/TemplateGalleryDialog'
import { TrashDialog } from './TrashDialog'
import { MAX_PAGE_DEPTH, MAX_PAGE_TITLE, type PageTreeNode } from './types'

const DEPTH_PAD = ['ps-2', 'ps-5', 'ps-8', 'ps-11', 'ps-14', 'ps-[68px]']
const TREE_WINDOW_THRESHOLD = 60
const TREE_ROW_HEIGHT = 36
const TREE_OVERSCAN = 8

/** Flattens a hierarchical `PageTreeNode[]` in depth-first visible order, respecting collapsed folders. */
export function flattenVisibleTree(
  nodes: PageTreeNode[],
  collapsed: Set<string>,
): PageTreeNode[] {
  const out: PageTreeNode[] = []
  const walk = (list: PageTreeNode[]) => {
    for (const n of list) {
      out.push(n)
      if (n.row.kind === 'folder' && !collapsed.has(n.row.id) && n.children.length > 0) {
        walk(n.children)
      }
    }
  }
  walk(nodes)
  return out
}

type DropSpot = 'before' | 'inside' | 'after'

interface PageTreeProps {
  activePageId: string | null
  canEdit: boolean
  onSelectPage: (pageId: string) => void
  onOpenToday?: () => void
  onNavigate?: () => void
  onCollapseSidebar?: () => void
}

export function PageTree({
  activePageId,
  canEdit,
  onSelectPage,
  onOpenToday,
  onNavigate,
  onCollapseSidebar,
}: PageTreeProps) {
  const { t } = useTranslation()
  const pages = usePagesStore((s) => s.pages)
  const mapId = usePagesStore((s) => s.mapId)
  const createEntry = usePagesStore((s) => s.createEntry)
  const renameEntry = usePagesStore((s) => s.renameEntry)
  const moveEntry = usePagesStore((s) => s.moveEntry)
  const duplicateEntry = usePagesStore((s) => s.duplicateEntry)
  const softDeleteEntry = usePagesStore((s) => s.softDeleteEntry)
  const restoreEntry = usePagesStore((s) => s.restoreEntry)

  const here = usePresence((s) => s.here)
  const people = usePresence((s) => s.people)
  const navRef = useRef<HTMLElement>(null)
  const splitBtnRef = useRef<HTMLButtonElement>(null)

  const [collapsed, setCollapsed] = useState<Set<string>>(() =>
    mapId ? readCollapsedFolders(mapId) : new Set(),
  )
  const [favorites, setFavorites] = useState<Set<string>>(() =>
    mapId ? readFavoritePages(mapId) : new Set(),
  )
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    mapId ? readRecentPages(mapId) : [],
  )
  const [expandedForId, setExpandedForId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [menuId, setMenuId] = useState<string | null>(null)
  const [newMenuOpen, setNewMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [trashOpen, setTrashOpen] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: string; spot: DropSpot } | null>(null)
  const [rootDrop, setRootDrop] = useState(false)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportH, setViewportH] = useState(480)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const [prevMapId, setPrevMapId] = useState(mapId)
  const [prevActiveId, setPrevActiveId] = useState(activePageId)

  if (mapId !== prevMapId) {
    setPrevMapId(mapId)
    setPrevActiveId(activePageId)
    if (mapId) {
      setCollapsed(readCollapsedFolders(mapId))
      setFavorites(readFavoritePages(mapId))
      setRecentIds(readRecentPages(mapId))
    }
  } else if (activePageId !== prevActiveId) {
    setPrevActiveId(activePageId)
    if (activePageId && mapId) {
      setRecentIds(readRecentPages(mapId))
    }
  }

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus())
    }
  }, [searchOpen])

  const allRows = useMemo(() => Object.values(pages), [pages])
  const trimmedQuery = searchQuery.trim().toLowerCase()
  const filteredRows = useMemo(() => {
    if (!trimmedQuery) return allRows
    const matches = new Set<string>()
    for (const r of allRows) {
      if ((r.title || t('pages.untitled')).toLowerCase().includes(trimmedQuery)) {
        matches.add(r.id)
        let cur = r.parent_id
        const guard = new Set<string>()
        while (cur && !guard.has(cur)) {
          guard.add(cur)
          matches.add(cur)
          cur = pages[cur]?.parent_id ?? null
        }
      }
    }
    return allRows.filter((r) => matches.has(r.id))
  }, [allRows, trimmedQuery, pages, t])

  const tree = useMemo(() => buildPageTree(filteredRows), [filteredRows])
  const visibleFlat = useMemo(
    () => flattenVisibleTree(tree, trimmedQuery ? new Set() : collapsed),
    [tree, collapsed, trimmedQuery],
  )
  const useWindowing =
    visibleFlat.length > TREE_WINDOW_THRESHOLD && !menuId && !renamingId && !trimmedQuery

  const favoriteRows = useMemo(
    () =>
      [...favorites]
        .map((id) => pages[id])
        .filter((r): r is PageRow => Boolean(r && r.kind !== 'folder')),
    [favorites, pages],
  )

  const recentRows = useMemo(
    () =>
      recentIds
        .map((id) => pages[id])
        .filter((r): r is PageRow => Boolean(r && r.kind !== 'folder' && !favorites.has(r.id)))
        .slice(0, 5),
    [recentIds, pages, favorites],
  )

  useEffect(() => {
    const el = navRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    setViewportH(el.clientHeight || 480)
    const ro = new ResizeObserver(() => {
      setViewportH(el.clientHeight || 480)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const backlinkCounts = useMemo(() => {
    const counts = new Map<string, Set<string>>()
    for (const p of allRows) {
      if (p.kind === 'folder') continue
      for (const ref of extractPageRefs(pageRowDoc(p))) {
        if ((ref.target_kind === 'page' || ref.target_kind === 'heading') && ref.target_id !== p.id) {
          let set = counts.get(ref.target_id)
          if (!set) {
            set = new Set()
            counts.set(ref.target_id, set)
          }
          set.add(p.id)
        }
      }
    }
    const out: Record<string, number> = {}
    for (const [id, set] of counts) out[id] = set.size
    return out
  }, [allRows])

  // Auto-expand ancestor folders of the active page so deep links always show the current row.
  if (activePageId && pages[activePageId] && expandedForId !== activePageId) {
    setExpandedForId(activePageId)
    let changed = false
    const next = new Set(collapsed)
    let cur = pages[activePageId]?.parent_id ?? null
    const seen = new Set<string>()
    while (cur && !seen.has(cur)) {
      seen.add(cur)
      if (next.delete(cur)) changed = true
      cur = pages[cur]?.parent_id ?? null
    }
    if (changed) {
      setCollapsed(next)
      if (mapId) writeCollapsedFolders(mapId, next)
    }
  }

  const toggleFolder = useCallback(
    (id: string) => {
      setCollapsed((prev) => {
        const next = new Set(prev)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        if (mapId) writeCollapsedFolders(mapId, next)
        return next
      })
    },
    [mapId],
  )

  const toggleFavorite = useCallback(
    (id: string) => {
      setFavorites((prev) => {
        const next = new Set(prev)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        if (mapId) writeFavoritePages(mapId, next)
        return next
      })
    },
    [mapId],
  )

  const openBuild = useBuildStore((s) => s.open)
  const handleNew = async (kind: 'page' | 'folder' | 'sketch', parentId: string | null = null) => {
    if (!canEdit) return
    setNewMenuOpen(false)
    if (depthUnderParent(pages, parentId) > MAX_PAGE_DEPTH) {
      toast(t('pages.tree.depthLimit', { max: MAX_PAGE_DEPTH }), 'info')
      return
    }
    const existingTitles = allRows.map((r) => r.title)
    const base =
      kind === 'folder'
        ? t('pages.tree.defaultFolder')
        : kind === 'sketch'
          ? t('pages.ink.sketchTitle')
          : t('pages.untitled')
    const title = nextDefaultTitle(existingTitles, base)
    const created = await createEntry({
      kind,
      parentId,
      title,
    })
    if (!created) {
      toast(t('pages.tree.actionFailed'), 'danger')
      return
    }
    if (parentId) {
      setCollapsed((prev) => {
        const next = new Set(prev)
        next.delete(parentId)
        if (mapId) writeCollapsedFolders(mapId, next)
        return next
      })
    }
    if (created.kind !== 'folder') {
      onSelectPage(created.id)
      onNavigate?.()
    }
    // Start in rename mode for quick naming of new pages, sketches, and folders.
    setRenamingId(created.id)
    setRenameValue(created.title)
  }

  const handleCreateFromTemplate = async (payload: TemplateApplyPayload) => {
    if (!canEdit) return
    const created = await createEntry({
      kind: 'page',
      parentId: null,
      title: payload.title,
      settings: payload.settings,
      contentJson: payload.contentJson,
    })
    if (!created) {
      toast(t('pages.tree.actionFailed'), 'danger')
      return
    }
    onSelectPage(created.id)
    onNavigate?.()
  }

  const commitRename = async (id: string) => {
    const trimmed = renameValue.trim().slice(0, MAX_PAGE_TITLE)
    setRenamingId(null)
    const row = pages[id]
    if (!row) return
    const nextTitle = !trimmed ? row.title : trimmed
    const ok = await renameEntry(id, nextTitle)
    if (!ok) toast(t('pages.tree.actionFailed'), 'danger')
  }

  const handleDuplicate = async (id: string) => {
    setMenuId(null)
    const copy = await duplicateEntry(id, t('pages.copySuffix'))
    if (!copy) {
      toast(t('pages.tree.actionFailed'), 'danger')
      return
    }
    if (copy.kind !== 'folder') {
      onSelectPage(copy.id)
      onNavigate?.()
    }
  }

  const handleSoftDelete = async (target: PageRow) => {
    setMenuId(null)
    const removedIds = new Set(collectPageDescendants(pages, target.id))
    const removedRows = await softDeleteEntry(target.id)
    if (!removedRows) {
      toast(t('pages.tree.actionFailed'), 'danger')
      return
    }
    const label = target.title.trim() || t('pages.untitled')
    toast(t('pages.trash.movedToTrash', { title: label }), 'info', {
      durationMs: 10_000,
      action: {
        label: t('study.undo'),
        onClick: () => {
          void restoreEntry(removedRows.map((r) => r.id)).then((ok) => {
            if (ok && target.kind !== 'folder') onSelectPage(target.id)
          })
        },
      },
    })
    if (activePageId && removedIds.has(activePageId)) {
      const remaining = Object.values(usePagesStore.getState().pages)
      const fallback = buildPageTree(remaining)
      const findFirst = (nodes: PageTreeNode[]): string | null => {
        for (const n of nodes) {
          if (n.row.kind !== 'folder') return n.row.id
          const k = findFirst(n.children)
          if (k) return k
        }
        return null
      }
      const nextId = findFirst(fallback)
      if (nextId) onSelectPage(nextId)
    }
  }

  const handleDropOnNode = async (target: PageRow, spot: DropSpot) => {
    if (!draggingId || draggingId === target.id) {
      setDraggingId(null)
      setDropTarget(null)
      return
    }
    const targetParentId = spot === 'inside' && target.kind === 'folder' ? target.id : target.parent_id
    if (!canMovePage(pages, draggingId, targetParentId)) {
      toast(t('pages.tree.moveBlocked', { max: MAX_PAGE_DEPTH }), 'info')
      setDraggingId(null)
      setDropTarget(null)
      return
    }
    const siblings = orderedSiblings(pages, targetParentId).filter((s) => s.id !== draggingId)
    let index = siblings.length
    if (spot !== 'inside') {
      const targetIdx = siblings.findIndex((s) => s.id === target.id)
      if (targetIdx >= 0) index = spot === 'before' ? targetIdx : targetIdx + 1
    }
    setDraggingId(null)
    setDropTarget(null)
    const ok = await moveEntry(draggingId, targetParentId, index)
    if (!ok) toast(t('pages.tree.actionFailed'), 'danger')
    else if (spot === 'inside' && target.kind === 'folder') {
      setCollapsed((prev) => {
        const next = new Set(prev)
        next.delete(target.id)
        if (mapId) writeCollapsedFolders(mapId, next)
        return next
      })
    }
  }

  const handleDropRoot = async () => {
    setRootDrop(false)
    if (!draggingId) return
    const id = draggingId
    setDraggingId(null)
    if (!canMovePage(pages, id, null)) return
    const siblings = orderedSiblings(pages, null).filter((s) => s.id !== id)
    const ok = await moveEntry(id, null, siblings.length)
    if (!ok) toast(t('pages.tree.actionFailed'), 'danger')
  }

  const handleTreeKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (renamingId || menuId || e.target instanceof HTMLInputElement) return
    const buttons = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-tree-row="true"]'),
    )
    if (!buttons.length) return
    const idx = buttons.findIndex((b) => b === document.activeElement)
    const isRtl = document.documentElement.dir === 'rtl'
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      buttons[Math.min(buttons.length - 1, idx + 1)]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      buttons[Math.max(0, idx <= 0 ? 0 : idx - 1)]?.focus()
    } else if (e.key === 'F2' && canEdit && activePageId && pages[activePageId]) {
      e.preventDefault()
      const row = pages[activePageId]
      setRenamingId(row.id)
      setRenameValue(row.title)
    } else if (idx >= 0) {
      const id = buttons[idx]?.dataset.pageId
      const row = id ? pages[id] : undefined
      if (row?.kind === 'folder') {
        const expandKey = isRtl ? 'ArrowLeft' : 'ArrowRight'
        const collapseKey = isRtl ? 'ArrowRight' : 'ArrowLeft'
        if (e.key === expandKey && collapsed.has(row.id)) {
          e.preventDefault()
          toggleFolder(row.id)
        } else if (e.key === collapseKey && !collapsed.has(row.id)) {
          e.preventDefault()
          toggleFolder(row.id)
        }
      }
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-muted">
      {/* Row 1: Title + Filter + Trash + Collapse */}
      <div className="flex flex-col gap-2 border-b border-line-subtle px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold tracking-wide text-ink-muted uppercase">
            {t('pages.tree.title')}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((o) => {
                  if (o) setSearchQuery('')
                  return !o
                })
              }}
              aria-label={t('pages.tree.filter')}
              title={t('pages.tree.filter')}
              aria-pressed={searchOpen}
              className={cn(
                'inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
                searchOpen
                  ? 'bg-selected text-selected-ink'
                  : 'text-ink-muted hover:bg-paper-sunken hover:text-ink',
              )}
            >
              <Search size={14} aria-hidden />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setTrashOpen(true)}
                aria-label={t('pages.trash.title')}
                title={t('pages.trash.title')}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-paper-sunken hover:text-ink"
              >
                <Trash2 size={14} aria-hidden />
              </button>
            )}
            {onCollapseSidebar && (
              <button
                type="button"
                onClick={onCollapseSidebar}
                aria-label={t('pages.tree.collapsePanel')}
                title={t('pages.tree.collapsePanel')}
                className="hidden size-7 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-paper-sunken hover:text-ink lg:inline-flex"
              >
                <PanelLeftClose size={14} className="rtl:-scale-x-100" aria-hidden />
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Single primary split button `New page ▾` */}
        {canEdit && (
          <div className="flex w-full overflow-hidden rounded-neo border-2 border-line bg-surface neo-shadow-sm">
            <button
              type="button"
              onClick={() => void handleNew('page')}
              className="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 px-2.5 text-xs font-bold text-ink transition-colors hover:bg-paper-sunken"
            >
              <FilePlus2 size={14} aria-hidden />
              <span className="truncate">{t('pages.tree.newPage')}</span>
            </button>
            <button
              ref={splitBtnRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={newMenuOpen}
              aria-label={t('pages.tree.moreNewOptions')}
              onClick={() => setNewMenuOpen((o) => !o)}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border-s border-line-soft text-ink transition-colors hover:bg-paper-sunken"
            >
              <ChevronDown size={14} aria-hidden />
            </button>
          </div>
        )}

        {/* Inline search filter */}
        {searchOpen && (
          <div className="flex items-center gap-1.5 rounded-md border border-line-soft bg-input-bg px-2 py-1">
            <Search size={13} className="shrink-0 text-ink-faint" aria-hidden />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('pages.tree.filterPlaceholder')}
              className="min-w-0 flex-1 bg-transparent text-xs text-ink placeholder:text-ink-faint focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={() => setSearchQuery('')}
                className="cursor-pointer text-ink-faint hover:text-ink"
              >
                <X size={12} aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>

      <PortalPopover
        open={newMenuOpen}
        anchorRef={splitBtnRef}
        onClose={() => setNewMenuOpen(false)}
        align="end"
        ariaLabel={t('pages.tree.moreNewOptions')}
        className="w-52 rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow"
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => void handleNew('page')}
          className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-start text-xs font-semibold hover:bg-paper-sunken"
        >
          <FilePlus2 size={14} aria-hidden />
          <span>{t('pages.tree.newPage')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => void handleNew('folder')}
          className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-start text-xs font-semibold hover:bg-paper-sunken"
        >
          <FolderPlus size={14} aria-hidden />
          <span>{t('pages.tree.newFolder')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => void handleNew('sketch')}
          className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-start text-xs font-semibold hover:bg-paper-sunken"
        >
          <PenTool size={14} aria-hidden />
          <span>{t('pages.tree.newSketch')}</span>
        </button>
        <div className="my-1 h-px bg-line-subtle" />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setNewMenuOpen(false)
            setTemplateOpen(true)
          }}
          className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-start text-xs font-semibold hover:bg-paper-sunken"
        >
          <LayoutTemplate size={14} aria-hidden />
          <span>{t('pages.templates.fromTemplate')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setNewMenuOpen(false)
            openBuild({ target: { kind: 'new', parentId: null } })
            onNavigate?.()
          }}
          className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-start text-xs font-semibold hover:bg-paper-sunken"
        >
          <FileInput size={14} aria-hidden />
          <span>{t('pages.build.menu')}</span>
        </button>
        {onOpenToday && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setNewMenuOpen(false)
              onOpenToday()
              onNavigate?.()
            }}
            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-start text-xs font-semibold hover:bg-paper-sunken"
          >
            <Calendar size={14} aria-hidden />
            <span>{t('pages.daily.todayButton')}</span>
          </button>
        )}
        <div className="my-1 h-px bg-line-subtle" />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setNewMenuOpen(false)
            setTrashOpen(true)
          }}
          className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-start text-xs font-semibold text-ink-muted hover:bg-paper-sunken hover:text-ink"
        >
          <Trash2 size={14} aria-hidden />
          <span>{t('pages.trash.title')}</span>
        </button>
      </PortalPopover>

      <nav
        ref={navRef}
        onKeyDown={handleTreeKeyDown}
        onScroll={(e) => {
          if (visibleFlat.length > TREE_WINDOW_THRESHOLD) {
            setScrollTop(e.currentTarget.scrollTop)
          }
        }}
        aria-label={t('pages.tree.title')}
        className="mynota-pages-scroll flex-1 overflow-y-auto px-2 py-2"
      >
        {/* Favourites group */}
        {!trimmedQuery && favoriteRows.length > 0 && (
          <div className="mb-3">
            <div className="mb-1 px-2 text-[10px] font-bold tracking-wide text-ink-faint uppercase">
              {t('pages.tree.favorites')}
            </div>
            <ul data-buddy-avoid="soft" className="space-y-0.5">
              {favoriteRows.map((row) => (
                <li key={`fav:${row.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPage(row.id)
                      onNavigate?.()
                    }}
                    className={cn(
                      'flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-neo px-2 text-start text-xs font-semibold transition-colors',
                      row.id === activePageId
                        ? 'bg-selected text-selected-ink'
                        : 'text-ink hover:bg-paper-sunken',
                    )}
                  >
                    <Star size={12} className="shrink-0 fill-current opacity-80" aria-hidden />
                    <span dir="auto" className="truncate">
                      {row.title.trim() || t('pages.untitled')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Recent group */}
        {!trimmedQuery && recentRows.length > 0 && allRows.length > 3 && (
          <div className="mb-3">
            <div className="mb-1 px-2 text-[10px] font-bold tracking-wide text-ink-faint uppercase">
              {t('pages.tree.recent')}
            </div>
            <ul data-buddy-avoid="soft" className="space-y-0.5">
              {recentRows.map((row) => (
                <li key={`rec:${row.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPage(row.id)
                      onNavigate?.()
                    }}
                    className={cn(
                      'flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-neo px-2 text-start text-xs font-semibold transition-colors',
                      row.id === activePageId
                        ? 'bg-selected text-selected-ink'
                        : 'text-ink-muted hover:bg-paper-sunken hover:text-ink',
                    )}
                  >
                    {row.kind === 'sketch' ? (
                      <PenTool size={12} className="shrink-0 opacity-75" aria-hidden />
                    ) : (
                      <FileText size={12} className="shrink-0 opacity-75" aria-hidden />
                    )}
                    <span dir="auto" className="truncate">
                      {row.title.trim() || t('pages.untitled')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tree.length === 0 ? (
          trimmedQuery ? (
            <p className="px-2 py-4 text-xs text-ink-muted">{t('pages.tree.noMatches')}</p>
          ) : (
            <div className="flex flex-col items-center gap-2.5 px-3 py-8 text-center">
              <p className="text-xs text-ink-muted">{t('pages.tree.empty')}</p>
              {canEdit && (
                <div className="flex w-full flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleNew('page')}
                    className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-neo border-2 border-line bg-surface px-3 text-xs font-bold text-ink neo-shadow-sm hover:bg-paper-sunken"
                  >
                    <FilePlus2 size={14} aria-hidden />
                    <span>{t('pages.tree.newPage')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTemplateOpen(true)}
                    className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-neo border border-line-soft bg-paper px-3 text-xs font-semibold text-ink-muted hover:border-line hover:text-ink"
                  >
                    <LayoutTemplate size={13} aria-hidden />
                    <span>{t('pages.templates.fromTemplate')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openBuild({ target: { kind: 'new', parentId: null } })}
                    className="inline-flex min-h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-neo border border-line-soft bg-paper px-3 text-xs font-semibold text-ink-muted hover:border-line hover:text-ink"
                  >
                    <FileInput size={13} aria-hidden />
                    <span>{t('pages.build.menu')}</span>
                  </button>
                </div>
              )}
            </div>
          )
        ) : useWindowing ? (() => {
          const start = Math.max(0, Math.floor(scrollTop / TREE_ROW_HEIGHT) - TREE_OVERSCAN)
          const visibleCount = Math.ceil(viewportH / TREE_ROW_HEIGHT) + TREE_OVERSCAN * 2
          const end = Math.min(visibleFlat.length, start + visibleCount)
          const slice = visibleFlat.slice(start, end)
          const topPad = start * TREE_ROW_HEIGHT
          const bottomPad = Math.max(0, (visibleFlat.length - end) * TREE_ROW_HEIGHT)
          return (
            <ul role="tree" data-buddy-avoid="soft" className="space-y-0.5">
              {topPad > 0 && <li aria-hidden style={{ height: topPad }} />}
              {slice.map((node) => (
                <TreeItem
                  key={node.row.id}
                  node={node}
                  flatMode
                  mapId={mapId}
                  pages={pages}
                  backlinkCounts={backlinkCounts}
                  here={here}
                  people={people}
                  activePageId={activePageId}
                  canEdit={canEdit}
                  collapsed={collapsed}
                  favorites={favorites}
                  renamingId={renamingId}
                  renameValue={renameValue}
                  menuId={menuId}
                  draggingId={draggingId}
                  dropTarget={dropTarget}
                  onToggleFolder={toggleFolder}
                  onToggleFavorite={toggleFavorite}
                  onSelectPage={(id) => {
                    onSelectPage(id)
                    onNavigate?.()
                  }}
                  onStartRename={(row) => {
                    setMenuId(null)
                    setRenamingId(row.id)
                    setRenameValue(row.title)
                  }}
                  onRenameChange={setRenameValue}
                  onCommitRename={(id) => void commitRename(id)}
                  onCancelRename={() => setRenamingId(null)}
                  onMenuToggle={(id) => setMenuId((cur) => (cur === id ? null : id))}
                  onNewPageIn={(folderId) => {
                    setMenuId(null)
                    void handleNew('page', folderId)
                  }}
                  onDuplicate={(id) => void handleDuplicate(id)}
                  onDelete={(row) => void handleSoftDelete(row)}
                  onDragStart={setDraggingId}
                  onDragEnd={() => {
                    setDraggingId(null)
                    setDropTarget(null)
                    setRootDrop(false)
                  }}
                  onDragSpot={setDropTarget}
                  onDrop={(row, spot) => void handleDropOnNode(row, spot)}
                />
              ))}
              {bottomPad > 0 && <li aria-hidden style={{ height: bottomPad }} />}
            </ul>
          )
        })() : (
          <ul role="tree" data-buddy-avoid="soft" className="space-y-0.5">
            {tree.map((node) => (
              <TreeItem
                key={node.row.id}
                node={node}
                mapId={mapId}
                pages={pages}
                backlinkCounts={backlinkCounts}
                here={here}
                people={people}
                activePageId={activePageId}
                canEdit={canEdit}
                collapsed={trimmedQuery ? new Set() : collapsed}
                favorites={favorites}
                renamingId={renamingId}
                renameValue={renameValue}
                menuId={menuId}
                draggingId={draggingId}
                dropTarget={dropTarget}
                onToggleFolder={toggleFolder}
                onToggleFavorite={toggleFavorite}
                onSelectPage={(id) => {
                  onSelectPage(id)
                  onNavigate?.()
                }}
                onStartRename={(row) => {
                  setMenuId(null)
                  setRenamingId(row.id)
                  setRenameValue(row.title)
                }}
                onRenameChange={setRenameValue}
                onCommitRename={(id) => void commitRename(id)}
                onCancelRename={() => setRenamingId(null)}
                onMenuToggle={(id) => setMenuId((cur) => (cur === id ? null : id))}
                onNewPageIn={(folderId) => {
                  setMenuId(null)
                  void handleNew('page', folderId)
                }}
                onDuplicate={(id) => void handleDuplicate(id)}
                onDelete={(row) => void handleSoftDelete(row)}
                onDragStart={setDraggingId}
                onDragEnd={() => {
                  setDraggingId(null)
                  setDropTarget(null)
                  setRootDrop(false)
                }}
                onDragSpot={setDropTarget}
                onDrop={(row, spot) => void handleDropOnNode(row, spot)}
              />
            ))}
          </ul>
        )}

        {canEdit && draggingId && (
          <div
            onDragOver={(e) => {
              if (!canMovePage(pages, draggingId, null)) return
              e.preventDefault()
              setRootDrop(true)
            }}
            onDragLeave={() => setRootDrop(false)}
            onDrop={(e) => {
              e.preventDefault()
              void handleDropRoot()
            }}
            className={cn(
              'mt-2 rounded-neo border-2 border-dashed px-3 py-2 text-center text-xs font-semibold transition-colors',
              rootDrop
                ? 'border-brand bg-brand-soft text-ink'
                : 'border-line-soft text-ink-muted',
            )}
          >
            {t('pages.tree.dropRoot')}
          </div>
        )}
      </nav>

      <TemplateGalleryDialog
        open={templateOpen}
        mode="create"
        onClose={() => setTemplateOpen(false)}
        onApply={(payload) => void handleCreateFromTemplate(payload)}
      />

      <TrashDialog
        open={trashOpen}
        onClose={() => setTrashOpen(false)}
        onRestored={(pageId) => {
          const row = usePagesStore.getState().pages[pageId]
          if (row && row.kind !== 'folder') onSelectPage(pageId)
        }}
      />
    </div>
  )
}

interface TreeItemProps {
  node: PageTreeNode
  flatMode?: boolean
  mapId: string | null
  pages: Record<string, PageRow>
  backlinkCounts: Record<string, number>
  here: Here[]
  people: Record<string, PersonInfo>
  activePageId: string | null
  canEdit: boolean
  collapsed: Set<string>
  favorites: Set<string>
  renamingId: string | null
  renameValue: string
  menuId: string | null
  draggingId: string | null
  dropTarget: { id: string; spot: DropSpot } | null
  onToggleFolder: (id: string) => void
  onToggleFavorite: (id: string) => void
  onSelectPage: (id: string) => void
  onStartRename: (row: PageRow) => void
  onRenameChange: (val: string) => void
  onCommitRename: (id: string) => void
  onCancelRename: () => void
  onMenuToggle: (id: string) => void
  onNewPageIn: (folderId: string) => void
  onDuplicate: (id: string) => void
  onDelete: (row: PageRow) => void
  onDragStart: (id: string) => void
  onDragEnd: () => void
  onDragSpot: (target: { id: string; spot: DropSpot } | null) => void
  onDrop: (row: PageRow, spot: DropSpot) => void
}

const TreeItem = memo(function TreeItem(props: TreeItemProps) {
  const {
    node,
    flatMode = false,
    mapId,
    pages,
    backlinkCounts,
    here,
    people,
    activePageId,
    canEdit,
    collapsed,
    favorites,
    renamingId,
    renameValue,
    menuId,
    draggingId,
    dropTarget,
    onToggleFolder,
    onToggleFavorite,
    onSelectPage,
    onStartRename,
    onRenameChange,
    onCommitRename,
    onCancelRename,
    onMenuToggle,
    onNewPageIn,
    onDuplicate,
    onDelete,
    onDragStart,
    onDragEnd,
    onDragSpot,
    onDrop,
  } = props

  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { row, depth, children } = node
  const isFolder = row.kind === 'folder'
  const isCollapsed = collapsed.has(row.id)
  const isActive = !isFolder && row.id === activePageId
  const isFavorite = favorites.has(row.id)
  const isRenaming = renamingId === row.id
  const menuOpen = menuId === row.id
  const activeDrop = dropTarget?.id === row.id ? dropTarget.spot : null
  const padClass = DEPTH_PAD[Math.min(Math.max(depth - 1, 0), DEPTH_PAD.length - 1)]

  useEffect(() => {
    if (isRenaming) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [isRenaming])

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current)
    }
  }, [])

  const computeSpot = (e: React.DragEvent<HTMLDivElement>): DropSpot => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientY - rect.top) / Math.max(rect.height, 1)
    if (isFolder) {
      if (ratio < 0.25) return 'before'
      if (ratio > 0.75) return 'after'
      return 'inside'
    }
    return ratio < 0.5 ? 'before' : 'after'
  }

  return (
    <li role="treeitem" aria-expanded={isFolder ? !isCollapsed : undefined}>
      <div
        draggable={canEdit && !isRenaming}
        onDragStart={(e) => {
          if (!canEdit || isRenaming) return
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/plain', row.id)
          onDragStart(row.id)
        }}
        onDragEnd={onDragEnd}
        onDragOver={(e) => {
          if (!canEdit || !draggingId || draggingId === row.id) return
          const spot = computeSpot(e)
          const targetParent = spot === 'inside' && isFolder ? row.id : row.parent_id
          if (!canMovePage(pages, draggingId, targetParent)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          if (dropTarget?.id !== row.id || dropTarget.spot !== spot) {
            onDragSpot({ id: row.id, spot })
          }
        }}
        onDragLeave={() => {
          if (dropTarget?.id === row.id) onDragSpot(null)
        }}
        onDrop={(e) => {
          if (!canEdit || !draggingId || draggingId === row.id) return
          e.preventDefault()
          onDrop(row, computeSpot(e))
        }}
        onContextMenu={(e) => {
          if (!canEdit) return
          e.preventDefault()
          onMenuToggle(row.id)
        }}
        onPointerDown={(e) => {
          if (!canEdit || e.pointerType !== 'touch' || isRenaming) return
          if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current)
          longPressTimerRef.current = setTimeout(() => {
            onMenuToggle(row.id)
          }, 520)
        }}
        onPointerUp={() => {
          if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current)
            longPressTimerRef.current = null
          }
        }}
        onPointerMove={() => {
          if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current)
            longPressTimerRef.current = null
          }
        }}
        className={cn(
          'group relative flex min-h-9 items-center gap-1 rounded-neo pe-1 text-sm transition-colors',
          padClass,
          isActive
            ? 'bg-selected font-bold text-selected-ink'
            : 'text-ink hover:bg-paper-sunken',
          activeDrop === 'inside' && 'bg-brand-soft ring-2 ring-brand',
          activeDrop === 'before' && 'before:pointer-events-none before:absolute before:inset-x-2 before:top-0 before:h-0.5 before:bg-brand',
          activeDrop === 'after' && 'after:pointer-events-none after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-brand',
        )}
      >
        {isFolder ? (
          <button
            type="button"
            aria-label={isCollapsed ? t('pages.tree.expand') : t('pages.tree.collapse')}
            onClick={() => onToggleFolder(row.id)}
            className={cn(
              'inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded',
              isActive ? 'text-selected-ink' : 'text-ink-muted hover:text-ink',
            )}
          >
            <ChevronRight
              size={14}
              className={cn('transition-transform rtl:-scale-x-100', !isCollapsed && 'rotate-90 rtl:-rotate-90')}
              aria-hidden
            />
          </button>
        ) : (
          <span aria-hidden className="inline-block w-3 shrink-0" />
        )}

        {isRenaming ? (
          <input
            ref={inputRef}
            type="text"
            dir="auto"
            value={renameValue}
            maxLength={MAX_PAGE_TITLE}
            onChange={(e) => onRenameChange(e.target.value)}
            onBlur={() => onCommitRename(row.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                onCommitRename(row.id)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                onCancelRename()
              }
            }}
            className="min-w-0 flex-1 rounded border-2 border-line bg-input-bg px-1.5 py-0.5 text-sm font-semibold text-ink focus:outline-none"
          />
        ) : (
          <button
            type="button"
            data-tree-row="true"
            data-page-id={row.id}
            onClick={() => (isFolder ? onToggleFolder(row.id) : onSelectPage(row.id))}
            onDoubleClick={(e) => {
              if (!canEdit) return
              e.stopPropagation()
              onStartRename(row)
            }}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1.5 text-start"
          >
            {isFolder ? (
              isCollapsed ? (
                <Folder size={15} className="shrink-0 text-ink-muted" aria-hidden />
              ) : (
                <FolderOpen size={15} className="shrink-0 text-ink-muted" aria-hidden />
              )
            ) : (() => {
              const CustomIcon = getPageLucideIcon(row.icon)
              if (CustomIcon) {
                return (
                  <CustomIcon
                    size={15}
                    className={cn('shrink-0', isActive ? 'text-selected-ink' : 'text-ink-muted')}
                    aria-hidden
                  />
                )
              }
              if (row.icon) {
                return <span className="shrink-0 text-sm leading-none">{row.icon}</span>
              }
              if (row.kind === 'sketch') {
                return (
                  <PenTool
                    size={15}
                    className={cn('shrink-0', isActive ? 'text-selected-ink' : 'text-ink-muted')}
                    aria-hidden
                  />
                )
              }
              return (
                <FileText
                  size={15}
                  className={cn('shrink-0', isActive ? 'text-selected-ink' : 'text-ink-muted')}
                  aria-hidden
                />
              )
            })()}
            <span dir="auto" className="truncate font-semibold">
              {row.title.trim() || t('pages.untitled')}
            </span>
            {!isFolder && (() => {
              const viewers = pagePeople(here, row.id)
              if (viewers.length === 0) return null
              return (
                <span className="flex shrink-0 items-center -space-x-1 rtl:space-x-reverse">
                  {viewers.slice(0, 3).map((v) => {
                    const color = chapterColor(personColor(v.userId)).strong
                    return (
                      <span
                        key={v.session}
                        title={personName(people[v.userId])}
                        className="size-2.5 rounded-full border border-surface"
                        style={{ backgroundColor: color }}
                      />
                    )
                  })}
                </span>
              )
            })()}
            {!isFolder && (backlinkCounts[row.id] ?? 0) > 0 && (
              <span
                title={t('pages.backlinks.title')}
                className={cn(
                  'ms-auto shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums',
                  isActive ? 'bg-white/20 text-selected-ink' : 'bg-paper-sunken text-ink-faint',
                )}
              >
                {backlinkCounts[row.id]}
              </span>
            )}
          </button>
        )}

        {canEdit && !isRenaming && (
          <button
            ref={menuBtnRef}
            type="button"
            aria-label={t('pages.tree.actions')}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation()
              onMenuToggle(row.id)
            }}
            className={cn(
              'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded transition-opacity',
              menuOpen
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-lg:opacity-75',
              isActive ? 'text-selected-ink hover:bg-white/15' : 'text-ink-muted hover:text-ink',
            )}
          >
            <MoreHorizontal size={15} aria-hidden />
          </button>
        )}

        <PortalPopover
          open={menuOpen}
          anchorRef={menuBtnRef}
          onClose={() => onMenuToggle(row.id)}
          align="end"
          ariaLabel={t('pages.tree.actions')}
          className="w-48 rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow"
        >
          {!isFolder && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onToggleFavorite(row.id)
                onMenuToggle(row.id)
              }}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <Star size={14} className={cn(isFavorite && 'fill-current text-brand')} aria-hidden />
              <span>{isFavorite ? t('pages.tree.unfavorite') : t('pages.tree.favorite')}</span>
            </button>
          )}
          {isFolder && depth < MAX_PAGE_DEPTH && (
            <button
              type="button"
              role="menuitem"
              onClick={() => onNewPageIn(row.id)}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <FilePlus2 size={14} aria-hidden />
              <span>{t('pages.tree.newPageInside')}</span>
            </button>
          )}
          {isFolder && depth < MAX_PAGE_DEPTH && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onMenuToggle(row.id)
                useBuildStore.getState().open({ target: { kind: 'new', parentId: row.id } })
              }}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <FileInput size={14} aria-hidden />
              <span>{t('pages.build.menu')}</span>
            </button>
          )}
          {isFolder && mapId && (
            <Link
              role="menuitem"
              to={`/maps/${mapId}/study?folder=${encodeURIComponent(row.id)}`}
              onClick={() => onMenuToggle(row.id)}
              className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
            >
              <Layers size={14} aria-hidden />
              <span>{t('pages.tree.studyFolder')}</span>
            </Link>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => onStartRename(row)}
            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
          >
            <Pencil size={14} aria-hidden />
            <span>{t('pages.tree.rename')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => onDuplicate(row.id)}
            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold hover:bg-paper-sunken"
          >
            <Copy size={14} aria-hidden />
            <span>{t('pages.tree.duplicate')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => onDelete(row)}
            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold text-danger hover:bg-danger-soft"
          >
            <Trash2 size={14} aria-hidden />
            <span>{t('ws.delete')}</span>
          </button>
        </PortalPopover>
      </div>

      {!flatMode && isFolder && !isCollapsed && children.length > 0 && (
        <ul role="group" className="space-y-0.5">
          {children.map((child) => (
            <TreeItem
              key={child.row.id}
              {...props}
              node={child}
            />
          ))}
        </ul>
      )}
    </li>
  )
})
