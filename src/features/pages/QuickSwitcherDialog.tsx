import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileText, PenTool, Search } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import type { PageRow } from '@/lib/database.types'
import { readRecentPages } from './layoutPrefs'

interface QuickSwitcherDialogProps {
  open: boolean
  mapId: string
  pages: Record<string, PageRow>
  onClose: () => void
  onSelect: (pageId: string) => void
}

function fuzzyScore(title: string, query: string): number {
  if (!query) return 1
  const t = title.toLowerCase()
  const q = query.toLowerCase()
  if (t === q) return 100
  if (t.startsWith(q)) return 80
  if (t.includes(q)) return 50
  let ti = 0
  let qi = 0
  while (ti < t.length && qi < q.length) {
    if (t[ti] === q[qi]) qi += 1
    ti += 1
  }
  return qi === q.length ? 20 : 0
}

export function QuickSwitcherDialog({
  open,
  mapId,
  pages,
  onClose,
  onSelect,
}: QuickSwitcherDialogProps) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  const inputRef = useRef<HTMLInputElement>(null)

  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setQuery('')
      setActiveIdx(0)
    }
  }

  useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [open])

  const results = useMemo(() => {
    const recentIds = readRecentPages(mapId)
    const recentRank = new Map(recentIds.map((id, i) => [id, i]))
    const leaves = Object.values(pages).filter((p) => p.kind !== 'folder')
    const q = query.trim()
    const scored = leaves
      .map((p) => {
        const title = p.title || t('pages.untitled')
        const score = q ? fuzzyScore(title, q) : recentRank.has(p.id) ? 100 - (recentRank.get(p.id) ?? 0) : 1
        return { row: p, title, score }
      })
      .filter((x) => x.score > 0)
    scored.sort((a, b) => b.score - a.score || b.row.updated_at.localeCompare(a.row.updated_at))
    return scored.slice(0, 30)
  }, [pages, mapId, query, t])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => Math.min(results.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      const target = results[activeIdx]
      if (target) {
        e.preventDefault()
        onSelect(target.row.id)
        onClose()
      }
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={t('pages.quickSwitcher.title')}>
      <div className="flex items-center gap-2 rounded-neo border-2 border-line bg-paper px-3 py-2">
        <Search size={16} aria-hidden className="shrink-0 text-ink-muted" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActiveIdx(0)
          }}
          onKeyDown={handleKeyDown}
          placeholder={t('pages.quickSwitcher.placeholder')}
          className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
        />
      </div>
      <ul className="mt-3 max-h-[45vh] space-y-1 overflow-y-auto" role="listbox">
        {results.length === 0 ? (
          <li className="py-6 text-center text-sm text-ink-muted">
            {t('pages.quickSwitcher.empty')}
          </li>
        ) : (
          results.map((item, idx) => (
            <li key={item.row.id} role="option" aria-selected={idx === activeIdx}>
              <button
                type="button"
                onClick={() => {
                  onSelect(item.row.id)
                  onClose()
                }}
                className={`flex w-full items-center gap-2 rounded-neo px-2.5 py-2 text-start text-sm transition-colors ${
                  idx === activeIdx
                    ? 'bg-brand-soft text-ink font-semibold'
                    : 'text-ink hover:bg-surface'
                }`}
              >
                {item.row.kind === 'sketch' ? (
                  <PenTool size={15} aria-hidden className="shrink-0 opacity-75" />
                ) : (
                  <FileText size={15} aria-hidden className="shrink-0 opacity-75" />
                )}
                <span className="truncate">{item.title}</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </Dialog>
  )
}
