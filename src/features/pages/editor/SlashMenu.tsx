import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckSquare,
  ChevronRight,
  Code2,
  Columns2,
  Columns3,
  FileText,
  FlaskConical,
  Hash,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  HelpCircle,
  KeyRound,
  LayoutTemplate,
  Lightbulb,
  List,
  ListOrdered,
  Minus,
  Network,
  PenTool,
  Pilcrow,
  Quote,
  Sigma,
  Smile,
  Sparkles,
  Sticker,
  StickyNote,
  Table,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useWorkspace } from '@/features/workspace/workspaceStore'
import { cn } from '@/lib/cn'
import { matchesQuery, normalizeForSearch } from '@/lib/searchText'
import { formatLocalDateIso, shiftLocalDateIso } from '../daily/dailyPage'
import { usePagesStore } from '../pagesStore'
import { INLINE_EMOJIS } from './icons'
import {
  readRecentSlashIds,
  slashRegistry,
  type SlashGroup,
  type SlashItem,
} from './slashRegistry'
import { suggestionBridge, type SuggestionTriggerState } from './suggestionBridge'
import type { RefPickPayload } from './suggestionExtensions'
import { pageRowDoc } from '../snapshot'

const ICON_MAP: Record<string, LucideIcon> = {
  Pilcrow,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  List,
  ListOrdered,
  CheckSquare,
  ChevronRight,
  Quote,
  Code2,
  Minus,
  Calendar,
  Smile,
  Sticker,
  StickyNote,
  FileText,
  KeyRound,
  LayoutTemplate,
  BookOpen,
  FlaskConical,
  AlertTriangle,
  Lightbulb,
  HelpCircle,
  Sparkles,
  Sigma,
  Table,
  Columns2,
  Columns3,
  ArrowRight,
  Network,
  PenTool,
}

function useIsTouch(): boolean {
  const [touch, setTouch] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)')
    const sync = () => setTouch(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  return touch
}

function useKeyboardBottomOffset(): number {
  const [offset, setOffset] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      const gap = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      setOffset(gap)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
  return offset
}

interface RefOption {
  key: string
  group: 'pages' | 'headings' | 'nodes' | 'equations'
  label: string
  subtitle?: string
  payload: RefPickPayload
}

export function SuggestionPopover() {
  const { t, i18n } = useTranslation()
  const [trigger, setTrigger] = useState<SuggestionTriggerState | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [customDate, setCustomDate] = useState(() => formatLocalDateIso())
  const listRef = useRef<HTMLDivElement>(null)
  const isTouch = useIsTouch()
  const kbOffset = useKeyboardBottomOffset()

  const pages = usePagesStore((s) => s.pages)
  const nodes = useWorkspace((s) => s.nodes)

  useEffect(() => {
    return suggestionBridge.subscribe((next) => {
      setTrigger(next)
      setActiveIndex(0)
    })
  }, [])

  const slashItems = useMemo<SlashItem[]>(() => {
    if (trigger?.kind !== 'slash') return []
    const recent = readRecentSlashIds()
    return slashRegistry.filter(trigger.query, trigger.editor, recent)
  }, [trigger])

  const emojiItems = useMemo(() => {
    if (trigger?.kind !== 'emoji') return []
    const q = trigger.query.trim()
    if (!q) return INLINE_EMOJIS
    return INLINE_EMOJIS.filter((e) =>
      matchesQuery(`${e.name} ${e.keywords.join(' ')}`, q),
    )
  }, [trigger])

  const refItems = useMemo<RefOption[]>(() => {
    if (trigger?.kind !== 'ref') return []
    const q = trigger.query.trim()
    const normQ = normalizeForSearch(q)
    const out: RefOption[] = []

    const pageRows = Object.values(pages).filter((p) => p.kind !== 'folder')
    const matchedPages = pageRows
      .filter((p) => !q || matchesQuery(`${p.title} ${p.body_text.slice(0, 200)}`, q))
      .sort((a, b) => {
        const at = normalizeForSearch(a.title)
        const bt = normalizeForSearch(b.title)
        const ar = normQ && at.startsWith(normQ) ? 0 : 1
        const br = normQ && bt.startsWith(normQ) ? 0 : 1
        return ar - br || a.title.localeCompare(b.title)
      })
      .slice(0, 6)

    for (const p of matchedPages) {
      const title = p.title.trim() || t('pages.untitled')
      out.push({
        key: `page:${p.id}`,
        group: 'pages',
        label: title,
        payload: { kind: 'page', id: p.id, uid: '', label: title },
      })
    }

    const headings: RefOption[] = []
    for (const p of pageRows) {
      const pTitle = p.title.trim() || t('pages.untitled')
      for (const h of p.outline) {
        if (!h.uid) continue
        if (!q || matchesQuery(`${pTitle} ${h.text}`, q)) {
          headings.push({
            key: `heading:${p.id}:${h.uid}`,
            group: 'headings',
            label: `${pTitle} › ${h.text}`,
            payload: {
              kind: 'heading',
              id: p.id,
              uid: h.uid,
              label: `${pTitle} › ${h.text}`,
            },
          })
        }
        if (headings.length >= 8) break
      }
      if (headings.length >= 8) break
    }
    out.push(...headings)

    // Reuse the same search matching as the map's "Link to…" dialog.
    const nodeList = Object.values(nodes).filter((n) => n.parent_id !== null)
    const matchedNodes = nodeList
      .filter((n) => !q || matchesQuery(`${n.title} ${n.summary}`, q))
      .sort((a, b) => {
        const at = normalizeForSearch(a.title)
        const bt = normalizeForSearch(b.title)
        const ar = normQ && at.startsWith(normQ) ? 0 : normQ && at.includes(normQ) ? 1 : 2
        const br = normQ && bt.startsWith(normQ) ? 0 : normQ && bt.includes(normQ) ? 1 : 2
        return ar - br || a.title.localeCompare(b.title)
      })
      .slice(0, 8)

    for (const n of matchedNodes) {
      const title = n.title.trim() || t('pages.untitled')
      out.push({
        key: `node:${n.id}`,
        group: 'nodes',
        label: title,
        subtitle: n.summary.slice(0, 80) || undefined,
        payload: { kind: 'node', id: n.id, uid: '', label: title },
      })
    }

    // 4th group: Equations (`mathBlock` nodes across pages)
    const equations: RefOption[] = []
    for (const p of pageRows) {
      const pTitle = p.title.trim() || t('pages.untitled')
      let eqCounter = 0
      const walk = (node: unknown) => {
        if (!node || typeof node !== 'object') return
        const n = node as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }
        if (n.type === 'mathBlock') {
          const isLabelled = Boolean(n.attrs?.label)
          if (isLabelled) eqCounter += 1
          const eqUid = typeof n.attrs?.uid === 'string' ? n.attrs.uid : ''
          const latex = typeof n.attrs?.latex === 'string' ? n.attrs.latex.trim() : ''
          if (eqUid && latex) {
            const numPrefix = isLabelled ? `(${eqCounter}) ` : ''
            const searchHay = `${pTitle} ${numPrefix} ${latex.replace(/\\/g, ' ')}`
            if (!q || matchesQuery(searchHay, q)) {
              equations.push({
                key: `eq:${p.id}:${eqUid}`,
                group: 'equations',
                label: `${numPrefix}${latex}`.slice(0, 64),
                subtitle: pTitle,
                payload: {
                  kind: 'equation',
                  id: p.id,
                  uid: eqUid,
                  label: `${numPrefix}${latex}`.slice(0, 64),
                },
              })
            }
          }
        }
        if (Array.isArray(n.content) && equations.length < 8) {
          for (const child of n.content) walk(child)
        }
      }
      walk(pageRowDoc(p))
      if (equations.length >= 8) break
    }
    out.push(...equations)

    return out
  }, [trigger, pages, nodes, t])

  const dateItems = useMemo(() => {
    if (trigger?.kind !== 'date') return []
    const today = formatLocalDateIso()
    const yesterday = shiftLocalDateIso(today, -1)
    const tomorrow = shiftLocalDateIso(today, 1)
    const nextWeek = shiftLocalDateIso(today, 7)
    const formatPretty = (iso: string) => {
      try {
        return new Intl.DateTimeFormat(i18n.language || undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }).format(new Date(`${iso}T12:00:00`))
      } catch {
        return iso
      }
    }
    const base = [
      { id: 'today', iso: today, label: t('pages.daily.today'), sub: formatPretty(today) },
      { id: 'tomorrow', iso: tomorrow, label: t('pages.daily.tomorrow'), sub: formatPretty(tomorrow) },
      { id: 'yesterday', iso: yesterday, label: t('pages.daily.yesterday'), sub: formatPretty(yesterday) },
      { id: 'nextWeek', iso: nextWeek, label: t('pages.daily.nextWeek'), sub: formatPretty(nextWeek) },
    ]
    const q = trigger.query.trim()
    if (!q) return base
    const isoTyped = /^\d{4}-\d{2}-\d{2}$/.test(q)
      ? [{ id: 'typed', iso: q, label: formatPretty(q), sub: q }]
      : []
    const filtered = base.filter((item) => matchesQuery(`${item.label} ${item.iso} ${item.sub}`, q))
    return [...isoTyped, ...filtered]
  }, [trigger, t, i18n.language])

  const totalCount =
    trigger?.kind === 'slash'
      ? slashItems.length
      : trigger?.kind === 'emoji'
        ? emojiItems.length
        : trigger?.kind === 'date'
          ? dateItems.length
          : refItems.length

  const selectIndex = (idx: number) => {
    if (!trigger) return
    if (trigger.kind === 'slash') {
      const item = slashItems[idx]
      if (item) trigger.command(item)
    } else if (trigger.kind === 'emoji') {
      const item = emojiItems[idx]
      if (item) trigger.command(item.emoji)
    } else if (trigger.kind === 'date') {
      const item = dateItems[idx]
      if (item) trigger.command(item.iso)
    } else if (trigger.kind === 'ref') {
      const item = refItems[idx]
      if (item) trigger.command(item.payload)
    }
  }

  useEffect(() => {
    if (!trigger) {
      suggestionBridge.registerKeyHandler(null)
      return
    }
    suggestionBridge.registerKeyHandler({
      onKeyDown: (event) => {
        if (totalCount === 0) return false
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          setActiveIndex((cur) => (cur + 1) % totalCount)
          return true
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          setActiveIndex((cur) => (cur - 1 + totalCount) % totalCount)
          return true
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          event.preventDefault()
          selectIndex(Math.min(activeIndex, totalCount - 1))
          return true
        }
        return false
      },
    })
    return () => suggestionBridge.registerKeyHandler(null)
  })

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>('[data-active="true"]')
    active?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  if (!trigger) return null

  const rect = trigger.clientRect
  const desktopStyle: React.CSSProperties = rect
    ? {
        position: 'fixed',
        top: Math.min(rect.bottom + 6, window.innerHeight - 340),
        left: Math.min(Math.max(12, rect.left), window.innerWidth - 320),
        zIndex: 60,
      }
    : {
        position: 'fixed',
        top: 120,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 60,
      }

  const sheetStyle: React.CSSProperties = {
    position: 'fixed',
    left: 0,
    right: 0,
    bottom: kbOffset,
    zIndex: 60,
  }

  const groupLabels: Record<SlashGroup, string> = {
    basic: t('pages.slash.groups.basic'),
    lists: t('pages.slash.groups.lists'),
    text: t('pages.slash.groups.text'),
    insert: t('pages.slash.groups.insert'),
  }

  const refGroupLabels = {
    pages: t('pages.ref.groups.pages'),
    headings: t('pages.ref.groups.headings'),
    nodes: t('pages.ref.groups.nodes'),
    equations: t('pages.ref.groups.equations'),
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label={
        trigger.kind === 'slash'
          ? t('pages.slash.label')
          : trigger.kind === 'emoji'
            ? t('pages.slash.emoji')
            : trigger.kind === 'date'
              ? t('pages.slash.date')
              : t('pages.ref.label')
      }
      style={isTouch ? sheetStyle : desktopStyle}
      className={cn(
        'overflow-y-auto border-2 border-line bg-surface-overlay text-ink neo-shadow-lg',
        isTouch
          ? 'max-h-[46vh] rounded-t-neo-lg border-b-0 p-2 pb-4'
          : 'max-h-[340px] w-[300px] rounded-neo-lg p-1.5',
      )}
    >
      {trigger.kind === 'slash' &&
        (slashItems.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-ink-muted">{t('pages.slash.empty')}</p>
        ) : (
          slashItems.map((item, idx) => {
            const Icon = ICON_MAP[item.icon] ?? Pilcrow
            const prevGroup = idx > 0 ? slashItems[idx - 1]?.group : null
            const showHeader = !trigger.query.trim() && item.group !== prevGroup
            const isActive = idx === activeIndex
            return (
              <div key={item.id}>
                {showHeader && (
                  <div className="px-2.5 pt-2 pb-1 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
                    {groupLabels[item.group]}
                  </div>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  data-active={isActive}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectIndex(idx)}
                  className={cn(
                    'flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-neo px-2.5 py-1.5 text-start transition-colors',
                    isActive ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-md border',
                      isActive
                        ? 'border-white/25 bg-white/15'
                        : 'border-line-soft bg-paper-sunken text-ink',
                    )}
                  >
                    <Icon size={15} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">
                      {(t as (k: string, o: { defaultValue: string }) => string)(item.labelKey, {
                        defaultValue: item.id,
                      })}
                    </span>
                    <span
                      className={cn(
                        'block truncate text-xs',
                        isActive ? 'opacity-80' : 'text-ink-muted',
                      )}
                    >
                      {(t as (k: string, o: { defaultValue: string }) => string)(item.hintKey, {
                        defaultValue: '',
                      })}
                    </span>
                  </span>
                </button>
              </div>
            )
          })
        ))}

      {trigger.kind === 'emoji' &&
        (emojiItems.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-ink-muted">{t('pages.slash.empty')}</p>
        ) : (
          <div className="grid grid-cols-4 gap-1 p-1">
            {emojiItems.map((e, idx) => {
              const isActive = idx === activeIndex
              return (
                <button
                  key={e.name}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  data-active={isActive}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectIndex(idx)}
                  title={e.name}
                  className={cn(
                    'flex h-11 cursor-pointer items-center justify-center rounded-neo text-xl transition-colors',
                    isActive ? 'bg-selected' : 'hover:bg-paper-sunken',
                  )}
                >
                  {e.emoji}
                </button>
              )
            })}
          </div>
        ))}

      {trigger.kind === 'ref' &&
        (refItems.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-ink-muted">{t('pages.ref.empty')}</p>
        ) : (
          refItems.map((item, idx) => {
            const prevGroup = idx > 0 ? refItems[idx - 1]?.group : null
            const showHeader = item.group !== prevGroup
            const isActive = idx === activeIndex
            const Icon =
              item.group === 'pages'
                ? FileText
                : item.group === 'headings'
                  ? Hash
                  : item.group === 'equations'
                    ? Sigma
                    : Network
            return (
              <div key={item.key}>
                {showHeader && (
                  <div className="px-2.5 pt-2 pb-1 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
                    {refGroupLabels[item.group]}
                  </div>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  data-active={isActive}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectIndex(idx)}
                  className={cn(
                    'flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-neo px-2.5 py-1.5 text-start transition-colors',
                    isActive ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
                  )}
                >
                  <Icon size={14} aria-hidden className="shrink-0 opacity-75" />
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block truncate text-sm font-semibold">
                      {item.label}
                    </span>
                    {item.subtitle && (
                      <span
                        dir="auto"
                        className={cn(
                          'block truncate text-xs',
                          isActive ? 'opacity-80' : 'text-ink-muted',
                        )}
                      >
                        {item.subtitle}
                      </span>
                    )}
                  </span>
                </button>
              </div>
            )
          })
        ))}

      {trigger.kind === 'date' && (
        <div className="space-y-1">
          {dateItems.map((item, idx) => {
            const isActive = idx === activeIndex
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={isActive}
                data-active={isActive}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => selectIndex(idx)}
                className={cn(
                  'flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-neo px-2.5 py-1.5 text-start transition-colors',
                  isActive ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
                )}
              >
                <span className="inline-flex items-center gap-2 text-sm font-bold">
                  <Calendar size={14} aria-hidden />
                  <span>{item.label}</span>
                </span>
                <span className={cn('font-mono text-xs', isActive ? 'opacity-85' : 'text-ink-muted')}>
                  {item.sub}
                </span>
              </button>
            )
          })}
          <div className="mt-1 border-t border-line-subtle px-2 pt-2 pb-1">
            <label className="mb-1 block text-[11px] font-bold text-ink-faint uppercase">
              {t('pages.daily.pickDate')}
            </label>
            <input
              type="date"
              value={customDate}
              onChange={(e) => {
                const v = e.target.value
                setCustomDate(v)
                if (/^\d{4}-\d{2}-\d{2}$/.test(v)) trigger.command(v)
              }}
              className="h-9 w-full rounded-neo border-2 border-line bg-input-bg px-2 text-sm font-semibold text-ink focus:outline-none"
            />
          </div>
        </div>
      )}
    </div>
  )
}
