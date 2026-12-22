import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import {
  MATH_TEMPLATES,
  SYMBOL_CATALOG,
  SYMBOL_CATEGORIES,
  readRecentSymbolIds,
  recordRecentSymbolId,
  searchSymbols,
  type SymbolCategory,
  type SymbolEntry,
} from './symbolMap'

interface SymbolPaletteProps {
  open: boolean
  /** `'text'` inserts Unicode glyphs (or inline math for templates); `'latex'` inserts LaTeX strings. */
  mode?: 'text' | 'latex'
  onClose: () => void
  onPickSymbol: (entry: SymbolEntry) => void
  onPickTemplate?: (snippet: string) => void
}

export function SymbolPalette({
  open,
  mode = 'text',
  onClose,
  onPickSymbol,
  onPickTemplate,
}: SymbolPaletteProps) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<SymbolCategory | 'all' | 'templates'>('all')
  const [recentIds, setRecentIds] = useState<string[]>(() => readRecentSymbolIds())
  const searchRef = useRef<HTMLInputElement>(null)
  const lang = (i18n.language?.slice(0, 2) as 'en' | 'ar' | 'de') || 'en'

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      setRecentIds(readRecentSymbolIds())
      searchRef.current?.focus()
    }, 20)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open, onClose])

  const recentEntries = useMemo(() => {
    if (query.trim()) return []
    const map = new Map(SYMBOL_CATALOG.map((s) => [s.id, s]))
    return recentIds.map((id) => map.get(id)).filter((x): x is SymbolEntry => Boolean(x))
  }, [recentIds, query])

  const filteredSymbols = useMemo(() => {
    if (category === 'templates') return []
    return searchSymbols(query, category)
  }, [query, category])

  const filteredTemplates = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return [...MATH_TEMPLATES]
    return MATH_TEMPLATES.filter(
      (tpl) =>
        tpl.id.includes(q) ||
        tpl.keywords.some((k) => k.toLowerCase().includes(q)) ||
        t(tpl.labelKey as ParseKeys).toLowerCase().includes(q),
    )
  }, [query, t])

  if (!open) return null

  const handleSelectSymbol = (entry: SymbolEntry) => {
    setRecentIds(recordRecentSymbolId(entry.id))
    onPickSymbol(entry)
  }

  return (
    <>
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={onClose}
        className="mynota-print-hide fixed inset-0 z-[var(--z-dialog,50)] bg-scrim sm:bg-transparent"
      />
      <div
        role="dialog"
        aria-label={t('pages.math.symbolsTitle')}
        className="mynota-print-hide fixed inset-x-0 bottom-0 z-[var(--z-dialog,50)] flex max-h-[76vh] flex-col rounded-t-neo-lg border-2 border-line bg-surface text-ink neo-shadow-lg sm:inset-auto sm:end-6 sm:bottom-6 sm:max-h-[480px] sm:w-[390px] sm:rounded-neo-lg"
      >
        {/* Header + Search */}
        <div className="flex items-center gap-2 border-b-2 border-line-subtle px-3 py-2.5">
          <div className="relative flex-1">
            <Search
              size={14}
              aria-hidden
              className="pointer-events-none absolute top-1/2 start-2.5 -translate-y-1/2 text-ink-muted"
            />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('pages.math.searchSymbols')}
              aria-label={t('pages.math.searchSymbols')}
              className="h-9 w-full rounded-neo border-2 border-line-soft bg-input-bg ps-8 pe-2.5 text-xs font-semibold text-ink focus:border-line focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-neo text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        {/* Category Tabs */}
        <div
          role="tablist"
          aria-label={t('pages.math.symbolsTitle')}
          className="flex gap-1 overflow-x-auto border-b border-line-subtle bg-paper-sunken px-2.5 py-1.5 [scrollbar-width:none]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={category === 'all'}
            onClick={() => setCategory('all')}
            className={cn(
              'h-7 shrink-0 cursor-pointer rounded-neo px-2.5 text-[11px] font-bold transition-colors',
              category === 'all'
                ? 'bg-selected text-selected-ink'
                : 'text-ink-muted hover:bg-surface hover:text-ink',
            )}
          >
            {t('pages.math.categories.all')}
          </button>
          {onPickTemplate && (
            <button
              type="button"
              role="tab"
              aria-selected={category === 'templates'}
              onClick={() => setCategory('templates')}
              className={cn(
                'h-7 shrink-0 cursor-pointer rounded-neo px-2.5 text-[11px] font-bold transition-colors',
                category === 'templates'
                  ? 'bg-selected text-selected-ink'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              {t('pages.math.categories.templates')}
            </button>
          )}
          {SYMBOL_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={category === cat}
              onClick={() => setCategory(cat)}
              className={cn(
                'h-7 shrink-0 cursor-pointer rounded-neo px-2.5 text-[11px] font-bold transition-colors',
                category === cat
                  ? 'bg-selected text-selected-ink'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              {t(`pages.math.categories.${cat}` as ParseKeys)}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          {recentEntries.length > 0 && category !== 'templates' && (
            <div>
              <div className="mb-1.5 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
                {t('pages.math.recent')}
              </div>
              <div className="grid grid-cols-6 gap-1">
                {recentEntries.map((entry) => (
                  <button
                    key={`recent:${entry.id}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelectSymbol(entry)}
                    title={`${entry.names[lang] ?? entry.names.en} (${mode === 'latex' ? entry.latex : entry.glyph})`}
                    className="flex h-10 cursor-pointer items-center justify-center rounded-neo border border-line-soft bg-paper text-base font-semibold hover:border-line hover:bg-selected hover:text-selected-ink"
                  >
                    <span dir="ltr">{entry.glyph}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {onPickTemplate && (category === 'all' || category === 'templates') && filteredTemplates.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
                {t('pages.math.categories.templates')}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {filteredTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onPickTemplate(tpl.snippet)}
                    className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-neo border border-line-soft bg-paper px-2.5 py-1.5 text-start hover:border-line hover:bg-selected hover:text-selected-ink"
                  >
                    <span className="truncate text-xs font-bold">
                      {t(tpl.labelKey as ParseKeys)}
                    </span>
                    <code dir="ltr" className="shrink-0 font-mono text-[10px] opacity-75">
                      {tpl.snippet.replace('|', '□')}
                    </code>
                  </button>
                ))}
              </div>
            </div>
          )}

          {category !== 'templates' && (
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold tracking-wide text-ink-faint uppercase">
                <span>{t('pages.math.symbolsList')}</span>
                <span>{mode === 'latex' ? 'LaTeX' : t('pages.math.plainGlyph')}</span>
              </div>
              {filteredSymbols.length === 0 ? (
                <p className="py-6 text-center text-xs text-ink-muted">{t('pages.slash.empty')}</p>
              ) : (
                <div className="grid grid-cols-6 gap-1">
                  {filteredSymbols.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectSymbol(entry)}
                      title={`${entry.names[lang] ?? entry.names.en} · ${entry.latex}${entry.shortcut ? ` (\\${entry.shortcut})` : ''}`}
                      className="flex h-10 cursor-pointer flex-col items-center justify-center rounded-neo border border-line-soft bg-paper hover:border-line hover:bg-selected hover:text-selected-ink"
                    >
                      <span dir="ltr" className="text-base leading-none font-semibold">
                        {entry.glyph}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
