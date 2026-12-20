import { useEffect, useRef } from 'react'
import type { Editor } from '@tiptap/core'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import type { FindState } from './findExtension'

interface FindBarProps {
  editor: Editor
  open: boolean
  state: FindState
  onClose: () => void
}

export function FindBar({ editor, open, state, onClose }: FindBarProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [open])

  if (!open) return null

  const close = () => {
    editor.commands.clearFind()
    onClose()
    editor.commands.focus()
  }

  return (
    <div
      role="search"
      aria-label={t('pages.find.label')}
      className="mb-3 flex flex-wrap items-center gap-1.5 rounded-neo border-2 border-[#121c1b] bg-[#faf6ee] px-2.5 py-1.5 text-[#121c1b] neo-shadow-sm focus-within:ring-2 focus-within:ring-brand-ring"
    >
      <input
        ref={inputRef}
        type="search"
        dir="auto"
        value={state.query}
        placeholder={t('pages.find.placeholder')}
        onChange={(e) => editor.commands.setFindQuery(e.target.value, state.caseSensitive)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            close()
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (e.shiftKey) editor.commands.findPrev()
            else editor.commands.findNext()
          }
        }}
        className="h-8 min-w-[140px] flex-1 border-0 bg-transparent px-1 text-sm text-[#121c1b] placeholder:text-[#5c6865] shadow-none outline-none focus:border-0 focus:ring-0 focus:outline-none focus-visible:outline-none"
      />

      <span className="font-mono text-xs font-semibold tabular-nums text-ink-muted">
        {state.total > 0 ? `${state.activeIndex + 1}/${state.total}` : state.query ? '0/0' : ''}
      </span>

      <button
        type="button"
        aria-label={t('pages.find.caseSensitive')}
        aria-pressed={state.caseSensitive}
        title={t('pages.find.caseSensitive')}
        onClick={() => editor.commands.setFindQuery(state.query, !state.caseSensitive)}
        className={cn(
          'inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded px-1.5 font-mono text-xs font-bold',
          state.caseSensitive
            ? 'bg-selected text-selected-ink'
            : 'text-ink-muted hover:bg-paper-sunken',
        )}
      >
        Aa
      </button>

      <button
        type="button"
        aria-label={t('pages.find.prev')}
        disabled={state.total === 0}
        onClick={() => editor.commands.findPrev()}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-ink-muted hover:bg-paper-sunken disabled:opacity-35"
      >
        <ChevronUp size={15} aria-hidden />
      </button>

      <button
        type="button"
        aria-label={t('pages.find.next')}
        disabled={state.total === 0}
        onClick={() => editor.commands.findNext()}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-ink-muted hover:bg-paper-sunken disabled:opacity-35"
      >
        <ChevronDown size={15} aria-hidden />
      </button>

      <button
        type="button"
        aria-label={t('common.close')}
        onClick={close}
        className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-ink-muted hover:bg-paper-sunken"
      >
        <X size={15} aria-hidden />
      </button>
    </div>
  )
}
