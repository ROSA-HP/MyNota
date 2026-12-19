import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight,
  Copy,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, toast } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { PageRow } from '@/lib/database.types'
import {
  buildPageTree,
  canMovePage,
  collectPageDescendants,
  depthUnderParent,
  orderedSiblings,
  usePagesStore,
} from './pagesStore'
import { MAX_PAGE_DEPTH, MAX_PAGE_TITLE, type PageTreeNode } from './types'

const DEPTH_PAD = ['ps-2', 'ps-5', 'ps-8', 'ps-11', 'ps-14', 'ps-[68px]']

type DropSpot = 'before' | 'inside' | 'after'

interface PageTreeProps {
  activePageId: string | null
  canEdit: boolean
  onSelectPage: (pageId: string) => void
  onNavigate?: () => void
}

export function PageTree({ activePageId, canEdit, onSelectPage, onNavigate }: PageTreeProps) {
  const { t } = useTranslation()
  const pages = usePagesStore((s) => s.pages)
  const createEntry = usePagesStore((s) => s.createEntry)
  const renameEntry = usePagesStore((s) => s.renameEntry)
  const moveEntry = usePagesStore((s) => s.moveEntry)
  const duplicateEntry = usePagesStore((s) => s.duplicateEntry)
  const deleteEntry = usePagesStore((s) => s.deleteEntry)

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [expandedForId, setExpandedForId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [menuId, setMenuId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<PageRow | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: string; spot: DropSpot } | null>(null)
  const [rootDrop, setRootDrop] = useState(false)

  const tree = useMemo(() => buildPageTree(Object.values(pages)), [pages])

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
    if (changed) setCollapsed(next)
  }

  const toggleFolder = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleNew = async (kind: 'page' | 'folder', parentId: string | null = null) => {
    if (!canEdit) return
    if (depthUnderParent(pages, parentId) > MAX_PAGE_DEPTH) {
      toast(t('pages.tree.depthLimit', { max: MAX_PAGE_DEPTH }), 'info')
      return
    }
    const created = await createEntry({
      kind,
      parentId,
      title: kind === 'folder' ? t('pages.tree.defaultFolder') : '',
    })
    if (!created) {
      toast(t('pages.tree.actionFailed'), 'danger')
      return
    }
    if (parentId) {
      setCollapsed((prev) => {
        const next = new Set(prev)
        next.delete(parentId)
        return next
      })
    }
    if (created.kind === 'folder') {
      setRenamingId(created.id)
      setRenameValue(created.title)
    } else {
      onSelectPage(created.id)
      onNavigate?.()
    }
  }

  const commitRename = async (id: string) => {
    const trimmed = renameValue.trim().slice(0, MAX_PAGE_TITLE)
    setRenamingId(null)
    const row = pages[id]
    if (!row) return
    const nextTitle = row.kind === 'folder' && !trimmed ? row.title : trimmed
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

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return
    const target = confirmDelete
    setConfirmDelete(null)
    const removedIds = new Set(collectPageDescendants(pages, target.id))
    const ok = await deleteEntry(target.id)
    if (!ok) {
      toast(t('pages.tree.actionFailed'), 'danger')
      return
    }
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

  const deleteDescendantCount = confirmDelete
    ? collectPageDescendants(pages, confirmDelete.id).length - 1
    : 0

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b-2 border-line-subtle px-3 py-2.5">
        <span className="text-xs font-bold tracking-wide text-ink-muted uppercase">
          {t('pages.tree.title')}
        </span>
        {canEdit && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleNew('page')}
              aria-label={t('pages.tree.newPage')}
              title={t('pages.tree.newPage')}
              className="inline-flex h-8 min-w-8 cursor-pointer items-center gap-1 rounded-neo border-2 border-line bg-surface px-2 text-xs font-bold text-ink neo-btn neo-shadow-sm hover:bg-paper-sunken"
            >
              <FilePlus2 size={14} aria-hidden />
              <span>{t('pages.tree.newPageShort')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleNew('folder')}
              aria-label={t('pages.tree.newFolder')}
              title={t('pages.tree.newFolder')}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-neo border-2 border-line bg-surface text-ink neo-btn neo-shadow-sm hover:bg-paper-sunken"
            >
              <FolderPlus size={14} aria-hidden />
            </button>
          </div>
        )}
      </div>

      {menuId && (
        <button
          type="button"
          aria-hidden
          tabIndex={-1}
          onClick={() => setMenuId(null)}
          className="fixed inset-0 z-30 cursor-default"
        />
      )}

      <nav
        aria-label={t('pages.tree.title')}
        className="flex-1 overflow-y-auto px-2 py-2"
      >
        {tree.length === 0 ? (
          <p className="px-2 py-4 text-xs text-ink-muted">{t('pages.tree.empty')}</p>
        ) : (
          <ul role="tree" className="space-y-0.5">
            {tree.map((node) => (
              <TreeItem
                key={node.row.id}
                node={node}
                pages={pages}
                activePageId={activePageId}
                canEdit={canEdit}
                collapsed={collapsed}
                renamingId={renamingId}
                renameValue={renameValue}
                menuId={menuId}
                draggingId={draggingId}
                dropTarget={dropTarget}
                onToggleFolder={toggleFolder}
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
                onDelete={(row) => {
                  setMenuId(null)
                  setConfirmDelete(row)
                }}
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

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title={t('pages.tree.deleteTitle', {
          title: confirmDelete?.title.trim() || t('pages.untitled'),
        })}
        className="max-w-sm"
      >
        <p className="text-sm text-ink-muted">
          {deleteDescendantCount > 0
            ? t('pages.tree.deleteFolderBody', { count: deleteDescendantCount })
            : t('pages.tree.deletePageBody')}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(null)}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" size="sm" onClick={() => void handleConfirmDelete()}>
            {t('ws.delete')}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

interface TreeItemProps {
  node: PageTreeNode
  pages: Record<string, PageRow>
  activePageId: string | null
  canEdit: boolean
  collapsed: Set<string>
  renamingId: string | null
  renameValue: string
  menuId: string | null
  draggingId: string | null
  dropTarget: { id: string; spot: DropSpot } | null
  onToggleFolder: (id: string) => void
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
    pages,
    activePageId,
    canEdit,
    collapsed,
    renamingId,
    renameValue,
    menuId,
    draggingId,
    dropTarget,
    onToggleFolder,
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
  const { row, depth, children } = node
  const isFolder = row.kind === 'folder'
  const isCollapsed = collapsed.has(row.id)
  const isActive = !isFolder && row.id === activePageId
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
        className={cn(
          'group relative flex min-h-9 items-center gap-1 rounded-neo pe-1 text-sm transition-colors',
          padClass,
          isActive
            ? 'bg-selected font-bold text-selected-ink'
            : 'text-ink hover:bg-paper-sunken',
          activeDrop === 'inside' && 'bg-brand-soft ring-2 ring-brand',
          activeDrop === 'before' && 'border-t-2 border-brand',
          activeDrop === 'after' && 'border-b-2 border-brand',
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
            onClick={() => (isFolder ? onToggleFolder(row.id) : onSelectPage(row.id))}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1.5 text-start"
          >
            {isFolder ? (
              isCollapsed ? (
                <Folder size={15} className="shrink-0 text-ink-muted" aria-hidden />
              ) : (
                <FolderOpen size={15} className="shrink-0 text-ink-muted" aria-hidden />
              )
            ) : (
              <FileText
                size={15}
                className={cn('shrink-0', isActive ? 'text-selected-ink' : 'text-ink-muted')}
                aria-hidden
              />
            )}
            <span dir="auto" className="truncate font-semibold">
              {row.title.trim() || t('pages.untitled')}
            </span>
          </button>
        )}

        {canEdit && !isRenaming && (
          <button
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

        {menuOpen && (
          <div
            role="menu"
            className="absolute end-1 top-9 z-40 w-44 rounded-neo border-2 border-line bg-surface-overlay p-1 text-ink neo-shadow"
          >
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
          </div>
        )}
      </div>

      {isFolder && !isCollapsed && children.length > 0 && (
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
