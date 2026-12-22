import { useEffect, useMemo, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { Search } from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { PortalPopover } from '../components/PortalPopover'
import {
  SHORTCUT_REGISTRY,
  formatBinding,
  getEffectiveBinding,
  getRecentCommandIds,
  isMacPlatform,
  loadShortcutOverrides,
  pushRecentCommandId,
  type ShortcutContext,
  type ShortcutDefinition,
  type ShortcutOverrides,
} from './registry'

interface FormatCommandBarProps {
  open: boolean
  editor: Editor | null
  anchorRect: DOMRect | null
  context: ShortcutContext
  overrides?: ShortcutOverrides
  onClose: () => void
}

/**
 * Pure filter/sort helper exported for unit testing.
 * Ranks exact prefix matches first, then recent commands, then group order.
 */
export function filterFormatCommands(
  query: string,
  t: (key: string) => string,
  recentIds: string[] = [],
  registry: readonly ShortcutDefinition[] = SHORTCUT_REGISTRY,
): ShortcutDefinition[] {
  const q = query.trim().toLowerCase()
  const recentRank = new Map(recentIds.map((id, i) => [id, i]))
  const available = registry.filter((def) => def.inCommandBar !== false)

  if (!q) {
    return [...available].sort((a, b) => {
      const ra = recentRank.get(a.id) ?? 999
      const rb = recentRank.get(b.id) ?? 999
      if (ra !== rb) return ra - rb
      return 0
    })
  }

  const scored: Array<{ def: ShortcutDefinition; score: number }> = []
  for (const def of available) {
    const label = t(def.labelKey).toLowerCase()
    const kw = (def.keywords ?? []).map((k) => k.toLowerCase())
    let score = 0
    if (label === q) score = 100
    else if (label.startsWith(q)) score = 80
    else if (label.includes(q)) score = 60
    else if (kw.some((k) => k === q)) score = 75
    else if (kw.some((k) => k.startsWith(q))) score = 55
    else if (kw.some((k) => k.includes(q))) score = 40
    else if (def.id.toLowerCase().includes(q)) score = 20

    if (score > 0) {
      const rank = recentRank.get(def.id)
      if (rank !== undefined) score += 10 - rank
      scored.push({ def, score })
    }
  }

  return scored.sort((a, b) => b.score - a.score).map((x) => x.def)
}

/**
 * Compact `Mod+/` Format Command Bar anchored at the active selection or caret.
 * Built directly from `SHORTCUT_REGISTRY` and searchable across EN, AR, and DE.
 */
export function FormatCommandBar({
  open,
  editor,
  anchorRect,
  context,
  overrides,
  onClose,
}: FormatCommandBarProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [prevOpen, setPrevOpen] = useState(open)
  const mac = isMacPlatform()

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setQuery('')
      setActiveIndex(0)
    }
  }

  const activeOverrides = useMemo(
    () => overrides ?? (open ? loadShortcutOverrides() : {}),
    [overrides, open],
  )
  const recentIds = useMemo(() => (open ? getRecentCommandIds() : []), [open])

  const results = useMemo(
    () => filterFormatCommands(query, (k) => t(k as ParseKeys), recentIds),
    [query, t, recentIds],
  )

  const clampedIndex = results.length === 0 ? 0 : Math.min(activeIndex, results.length - 1)

  useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [open])

  useEffect(() => {
    if (!open) return
    const el = listRef.current?.querySelector(`[data-cmd-idx="${clampedIndex}"]`) as HTMLElement | null
    el?.scrollIntoView({ block: 'nearest' })
  }, [clampedIndex, open])

  const runCommand = (def: ShortcutDefinition) => {
    if (!editor || editor.isDestroyed) {
      onClose()
      return
    }
    pushRecentCommandId(def.id)
    onClose()
    requestAnimationFrame(() => {
      def.run(editor, context)
      editor.commands.focus()
    })
  }

  return (
    <PortalPopover
      open={open}
      anchorRect={anchorRect}
      onClose={() => {
        onClose()
        editor?.commands.focus()
      }}
      align="start"
      role="dialog"
      ariaLabel={t('pages.format.commandBar')}
      className="w-[300px] max-w-[92vw] overflow-hidden rounded-neo-lg border-2 border-line bg-surface-overlay text-ink neo-shadow-lg"
    >
      <div className="flex items-center gap-2 border-b border-line-subtle px-2.5 py-2">
        <Search size={14} className="shrink-0 text-ink-faint" aria-hidden />
        <input
          ref={inputRef}
          type="text"
          dir="auto"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActiveIndex((i) => (results.length ? (i + 1) % results.length : 0))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActiveIndex((i) => (results.length ? (i - 1 + results.length) % results.length : 0))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              const cmd = results[clampedIndex]
              if (cmd) runCommand(cmd)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              onClose()
              editor?.commands.focus()
            }
          }}
          placeholder={t('pages.format.commandBarPlaceholder')}
          className="min-w-0 flex-1 bg-transparent text-xs font-medium text-ink placeholder:text-ink-faint focus:outline-none"
        />
      </div>

      <div ref={listRef} role="listbox" className="max-h-64 overflow-y-auto p-1">
        {results.length === 0 ? (
          <p className="px-2.5 py-3 text-center text-xs text-ink-faint">
            {t('pages.format.noCommands')}
          </p>
        ) : (
          results.slice(0, 40).map((def, idx) => {
            const binding = getEffectiveBinding(def.id, activeOverrides, mac)
            const keyLabel = formatBinding(binding, mac)
            const isRecent = !query && recentIds.includes(def.id)
            return (
              <button
                key={def.id}
                type="button"
                role="option"
                data-cmd-idx={idx}
                aria-selected={idx === clampedIndex}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => runCommand(def)}
                className={cn(
                  'flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-xs font-semibold transition-colors',
                  idx === clampedIndex
                    ? 'bg-selected text-selected-ink'
                    : 'text-ink hover:bg-paper-sunken',
                )}
              >
                {def.swatch ? (
                  <span
                    aria-hidden
                    className={cn(
                      'size-3.5 shrink-0 rounded-sm border border-line-soft',
                      def.swatch.kind === 'text' ? 'flex items-center justify-center text-[10px] font-bold' : '',
                    )}
                    style={
                      def.swatch.kind === 'highlight'
                        ? { backgroundColor: def.swatch.css }
                        : { color: def.swatch.css, backgroundColor: 'var(--paper)' }
                    }
                  >
                    {def.swatch.kind === 'text' ? 'A' : null}
                  </span>
                ) : (
                  <span className="size-3.5 shrink-0" aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate">{t(def.labelKey as ParseKeys)}</span>
                {isRecent && (
                  <span className="text-[10px] font-medium opacity-60">•</span>
                )}
                {keyLabel && (
                  <kbd className="shrink-0 rounded border border-line-soft bg-paper-sunken px-1 py-0.5 font-mono text-[10px] font-bold text-ink-muted">
                    {keyLabel}
                  </kbd>
                )}
              </button>
            )
          })
        )}
      </div>
    </PortalPopover>
  )
}
