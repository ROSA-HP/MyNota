import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '@/components/ui'
import { cn } from '@/lib/cn'
import { matchesQuery } from '@/lib/searchText'
import { STICKER_COLORS, StickerSvg, type StickerColor } from '../editor/StickerNode'
import { STICKER_CATALOG, type StickerGroup } from './catalog'

interface StickerPickerProps {
  open: boolean
  onClose: () => void
  onPick: (sticker: { id: string; size: number; color: StickerColor }) => void
  onPlaceOnPage?: (sticker: { id: string; size: number; color: StickerColor }) => void
}

const GROUPS: ReadonlyArray<'all' | StickerGroup> = ['all', 'study', 'science', 'math', 'marks', 'nature']

export function StickerPicker({ open, onClose, onPick, onPlaceOnPage }: StickerPickerProps) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<'all' | StickerGroup>('all')
  const [size, setSize] = useState(1.5)
  const [color, setColor] = useState<StickerColor>('palette')
  const [mode, setMode] = useState<'inline' | 'page'>('inline')

  const lang = (i18n.language?.slice(0, 2) || 'en') as 'en' | 'ar' | 'de'

  const filtered = useMemo(() => {
    const q = query.trim()
    return STICKER_CATALOG.filter((s) => {
      if (group !== 'all' && s.group !== group) return false
      if (!q) return true
      const hay = [
        s.id,
        s.names.en,
        s.names.ar,
        s.names.de,
        ...s.keywords.en,
        ...s.keywords.ar,
        ...s.keywords.de,
      ].join(' ')
      return matchesQuery(hay, q)
    })
  }, [group, query])

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('pages.stickers.title')}
      className="max-w-lg"
    >
      <div className="space-y-3">
        <input
          type="search"
          dir="auto"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('pages.stickers.search')}
          aria-label={t('pages.stickers.search')}
          className="h-9 w-full rounded-neo border-2 border-line bg-input-bg px-3 text-sm text-ink focus:outline-none"
        />

        {onPlaceOnPage && (
          <div className="flex items-center gap-1 rounded-neo border border-line-soft bg-paper-sunken p-0.5">
            <button
              type="button"
              onClick={() => setMode('inline')}
              className={cn(
                'h-7 flex-1 cursor-pointer rounded-md text-xs font-bold transition-colors',
                mode === 'inline' ? 'bg-selected text-selected-ink' : 'text-ink-muted hover:text-ink',
              )}
            >
              {t('pages.stickers.insertInText')}
            </button>
            <button
              type="button"
              onClick={() => setMode('page')}
              className={cn(
                'h-7 flex-1 cursor-pointer rounded-md text-xs font-bold transition-colors',
                mode === 'page' ? 'bg-selected text-selected-ink' : 'text-ink-muted hover:text-ink',
              )}
            >
              {t('pages.stickers.placeOnPage')}
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {GROUPS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroup(g)}
                className={cn(
                  'h-7 cursor-pointer rounded-neo border px-2.5 text-xs font-bold transition-colors',
                  group === g
                    ? 'border-line bg-selected text-selected-ink'
                    : 'border-line-soft bg-paper-sunken text-ink-muted hover:text-ink',
                )}
              >
                {t(`pages.stickers.groups.${g}`)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            {[1, 1.5, 2, 2.5].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSize(s)}
                className={cn(
                  'h-7 cursor-pointer rounded border px-1.5 font-mono text-[11px] font-bold',
                  size === s
                    ? 'border-line bg-selected text-selected-ink'
                    : 'border-line-soft bg-paper-sunken text-ink-muted',
                )}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {STICKER_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-label={c.id}
              onClick={() => setColor(c.id)}
              style={{ backgroundColor: c.css }}
              className={cn(
                'size-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110',
                color === c.id ? 'border-line ring-2 ring-brand' : 'border-line-soft',
              )}
            />
          ))}
        </div>

        {filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-muted">{t('pages.stickers.empty')}</p>
        ) : (
          <div className="grid max-h-[45vh] grid-cols-5 gap-1.5 overflow-y-auto p-0.5 sm:grid-cols-6">
            {filtered.map((s) => {
              const name = s.names[lang] ?? s.names.en
              return (
                <button
                  key={s.id}
                  type="button"
                  title={name}
                  aria-label={name}
                  onClick={() => {
                    if (mode === 'page' && onPlaceOnPage) {
                      onPlaceOnPage({ id: s.id, size, color })
                    } else {
                      onPick({ id: s.id, size, color })
                    }
                    onClose()
                  }}
                  className="flex flex-col items-center justify-center gap-1 rounded-neo border border-line-subtle bg-paper p-2 text-ink transition-colors hover:border-line hover:bg-paper-sunken"
                >
                  <StickerSvg def={s} sizeEm={1.65} color={color} />
                  <span className="w-full truncate text-center text-[10px] font-semibold text-ink-muted">
                    {name}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </Dialog>
  )
}
