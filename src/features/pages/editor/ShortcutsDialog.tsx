import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '@/components/ui'
import { matchesQuery } from '@/lib/searchText'

const SHORTCUTS = [
  { keys: '/', descKey: 'pages.shortcuts.slash' },
  { keys: '[[ / @', descKey: 'pages.shortcuts.ref' },
  { keys: '##tag', descKey: 'pages.shortcuts.tag' },
  { keys: ':', descKey: 'pages.shortcuts.emoji' },
  { keys: 'Tab / Shift+Tab', descKey: 'pages.shortcuts.indent' },
  { keys: 'Alt + ↑ / ↓', descKey: 'pages.shortcuts.moveBlock' },
  { keys: 'Ctrl + Alt + 1–4', descKey: 'pages.shortcuts.headings' },
  { keys: 'Ctrl + Enter', descKey: 'pages.shortcuts.toggleTodo' },
  { keys: 'Ctrl + F', descKey: 'pages.shortcuts.find' },
  { keys: 'Ctrl + Z / Y', descKey: 'pages.shortcuts.undo' },
  { keys: 'Ctrl + /', descKey: 'pages.shortcuts.openDialog' },
] as const

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')

  const items = useMemo(() => {
    const q = query.trim()
    if (!q) return SHORTCUTS
    return SHORTCUTS.filter((s) => matchesQuery(`${s.keys} ${t(s.descKey)}`, q))
  }, [query, t])

  return (
    <Dialog open={open} onClose={onClose} title={t('pages.shortcuts.title')} className="max-w-md">
      <input
        type="search"
        dir="auto"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('pages.shortcuts.search')}
        className="mb-3 h-10 w-full rounded-neo border-2 border-line bg-input-bg px-3 text-sm focus:outline-none"
      />
      <ul className="max-h-72 space-y-1 overflow-y-auto">
        {items.map((item) => (
          <li
            key={item.keys}
            className="flex items-center justify-between gap-3 rounded-md px-2 py-2 text-sm hover:bg-paper-sunken"
          >
            <span className="text-ink">{t(item.descKey)}</span>
            <kbd
              dir="ltr"
              className="shrink-0 rounded border border-line-soft bg-paper-sunken px-2 py-0.5 font-mono text-xs font-semibold text-ink-muted"
            >
              {item.keys}
            </kbd>
          </li>
        ))}
        {items.length === 0 && (
          <li className="py-6 text-center text-xs text-ink-muted">{t('pages.slash.empty')}</li>
        )}
      </ul>
    </Dialog>
  )
}
