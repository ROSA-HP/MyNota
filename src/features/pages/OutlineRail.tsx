import type { TableOfContentData } from '@tiptap/extension-table-of-contents'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

interface OutlineRailProps {
  items: TableOfContentData
  onJump: (dom: HTMLElement) => void
  className?: string
}

const LEVEL_PAD: Record<number, string> = {
  1: 'ps-2',
  2: 'ps-4',
  3: 'ps-6',
  4: 'ps-8',
}

/**
 * Calm right-side outline rail driven by @tiptap/extension-table-of-contents.
 * Shows headings on this page only (no folders or other pages).
 */
export function OutlineRail({ items, onJump, className }: OutlineRailProps) {
  const { t } = useTranslation()
  if (items.length === 0) {
    return (
      <div className={cn('px-3 py-4 text-xs text-ink-faint', className)}>
        {t('pages.outline.empty')}
      </div>
    )
  }

  return (
    <nav aria-label={t('pages.outline.title')} className={cn('py-3', className)}>
      <div className="mb-2 px-2 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
        {t('pages.outline.title')}
      </div>
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={`${item.id}:${item.pos}`}>
            <button
              type="button"
              dir="auto"
              title={item.textContent}
              onClick={() => onJump(item.dom)}
              className={cn(
                'flex min-h-8 w-full cursor-pointer items-center truncate rounded-md pe-2 text-start text-xs transition-colors',
                LEVEL_PAD[item.originalLevel] ?? 'ps-2',
                item.isActive
                  ? 'bg-brand-soft font-bold text-ink'
                  : 'text-ink-muted hover:bg-paper-sunken hover:text-ink',
              )}
            >
              <span className="truncate">{item.textContent}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
