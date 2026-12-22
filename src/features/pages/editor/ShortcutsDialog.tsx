import { useMemo, useState } from 'react'
import { Copy, Printer, Search } from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, toast } from '@/components/ui'
import {
  SHORTCUT_GROUPS,
  SHORTCUT_REGISTRY,
  formatBinding,
  generateShortcutsMarkdown,
  getEffectiveBinding,
  isMacPlatform,
  loadShortcutOverrides,
  type ShortcutOverrides,
} from '../shortcuts/registry'

interface ShortcutsDialogProps {
  open: boolean
  overrides?: ShortcutOverrides
  onClose: () => void
}

/**
 * Searchable, printable keyboard cheat sheet generated directly from `SHORTCUT_REGISTRY`
 * and the user's active rebindings, with one-click Markdown copy.
 */
export function ShortcutsDialog({ open, overrides, onClose }: ShortcutsDialogProps) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const mac = isMacPlatform()
  const activeOverrides = useMemo(
    () => overrides ?? (open ? loadShortcutOverrides() : {}),
    [overrides, open],
  )

  const q = query.trim().toLowerCase()

  const groups = useMemo(() => {
    const out: Array<{ group: string; items: Array<{ id: string; label: string; keys: string }> }> = []
    for (const group of SHORTCUT_GROUPS) {
      const items: Array<{ id: string; label: string; keys: string }> = []
      for (const def of SHORTCUT_REGISTRY) {
        if (def.group !== group) continue
        const binding = getEffectiveBinding(def.id, activeOverrides, mac)
        if (!binding) continue
        const label = t(def.labelKey as ParseKeys)
        const keys = formatBinding(binding, mac)
        if (q) {
          const hay = [label, keys, ...(def.keywords ?? [])].join(' ').toLowerCase()
          if (!hay.includes(q)) continue
        }
        items.push({ id: def.id, label, keys })
      }
      if (items.length > 0) out.push({ group, items })
    }
    return out
  }, [activeOverrides, mac, q, t])

  const handleCopyMarkdown = () => {
    const md = generateShortcutsMarkdown((k) => t(k as ParseKeys), activeOverrides, mac)
    void navigator.clipboard?.writeText(md).then(() => {
      toast(t('pages.shortcuts.copiedMarkdown'), 'success')
    })
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('pages.shortcuts.title')}
      className="max-w-lg"
    >
      <div className="mb-3 flex flex-wrap items-center gap-2 mynota-print-hide">
        <div className="flex min-w-44 flex-1 items-center gap-2 rounded-neo border border-line-soft bg-input-bg px-2.5 py-1.5">
          <Search size={14} className="shrink-0 text-ink-faint" aria-hidden />
          <input
            type="text"
            dir="auto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('pages.shortcuts.searchPlaceholder')}
            className="min-w-0 flex-1 bg-transparent text-xs text-ink placeholder:text-ink-faint focus:outline-none"
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<Copy size={13} aria-hidden />}
          onClick={handleCopyMarkdown}
        >
          {t('pages.shortcuts.copyMarkdown')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon={<Printer size={13} aria-hidden />}
          onClick={() => window.print()}
        >
          {t('pages.header.print')}
        </Button>
      </div>

      <div className="max-h-[60vh] space-y-4 overflow-y-auto pe-1">
        {groups.length === 0 ? (
          <p className="py-6 text-center text-xs text-ink-faint">{t('pages.format.noCommands')}</p>
        ) : (
          groups.map(({ group, items }) => (
            <section key={group}>
              <h3 className="mb-1.5 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
                {t(`pages.shortcuts.group_${group}` as ParseKeys)}
              </h3>
              <div className="divide-y divide-line-subtle rounded-neo border border-line-soft bg-paper px-3">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 py-2 text-xs"
                  >
                    <span className="font-medium text-ink">{item.label}</span>
                    <kbd
                      dir="ltr"
                      className="shrink-0 rounded border border-line-soft bg-surface px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink"
                    >
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      <p className="mt-3 text-[11px] text-ink-faint">
        {t('pages.shortcuts.rebindHint')}
      </p>
    </Dialog>
  )
}
