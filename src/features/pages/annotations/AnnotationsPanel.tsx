import { AlertTriangle, Eye, EyeOff, Layers, MoveUpRight, StickyNote, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useAnnotationUi, type AnnotationTool } from './annStore'

interface AnnotationsPanelProps {
  canEdit: boolean
  onDelete: (id: string) => void
  onAddNote: () => void
  onSelectTool: (tool: AnnotationTool) => void
}

export function AnnotationsPanel({
  canEdit,
  onDelete,
  onAddNote,
  onSelectTool,
}: AnnotationsPanelProps) {
  const { t } = useTranslation()
  const open = useAnnotationUi((s) => s.panelOpen)
  const setOpen = useAnnotationUi((s) => s.setPanelOpen)
  const items = useAnnotationUi((s) => s.items)
  const orphanIds = useAnnotationUi((s) => s.orphanIds)
  const hidden = useAnnotationUi((s) => s.hidden)
  const setHidden = useAnnotationUi((s) => s.setHidden)
  const selectedId = useAnnotationUi((s) => s.selectedId)
  const setSelectedId = useAnnotationUi((s) => s.setSelectedId)
  const setReattachId = useAnnotationUi((s) => s.setReattachId)

  if (!open) return null

  const orphans = new Set(orphanIds)

  return (
    <>
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={() => setOpen(false)}
        className="mynota-print-hide fixed inset-0 z-[var(--z-toolbar,30)] bg-scrim sm:bg-transparent"
      />
      <aside
        aria-label={t('pages.ann.panelTitle')}
        className="mynota-print-hide fixed inset-y-0 end-0 z-[var(--z-popover,40)] flex w-full max-w-[320px] flex-col border-s-2 border-line bg-surface text-ink neo-shadow-lg max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[80dvh] max-sm:max-w-none max-sm:rounded-t-neo-lg max-sm:border-s-0 max-sm:border-t-2"
      >
        <div className="flex items-center justify-between border-b-2 border-line-subtle px-4 py-3">
          <div className="flex items-center gap-2">
            <Layers size={16} aria-hidden className="text-brand" />
            <h2 className="text-sm font-bold">{t('pages.ann.panelTitle')}</h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setHidden(!hidden)}
              title={hidden ? t('pages.ann.showLayer') : t('pages.ann.hideLayer')}
              aria-label={hidden ? t('pages.ann.showLayer') : t('pages.ann.hideLayer')}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-neo text-ink-muted hover:bg-paper-sunken hover:text-ink"
            >
              {hidden ? <Eye size={15} aria-hidden /> : <EyeOff size={15} aria-hidden />}
            </button>
            <button
              type="button"
              aria-label={t('common.close')}
              onClick={() => setOpen(false)}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-neo text-ink-muted hover:bg-paper-sunken hover:text-ink"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        </div>

        {canEdit && (
          <div className="flex flex-wrap gap-2 border-b border-line-subtle px-3 py-2.5">
            <Button
              size="sm"
              variant="secondary"
              icon={<MoveUpRight size={14} aria-hidden />}
              onClick={() => {
                onSelectTool('arrow')
                setOpen(false)
              }}
            >
              {t('pages.ann.arrowTool')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<StickyNote size={14} aria-hidden />}
              onClick={onAddNote}
            >
              {t('pages.ann.addNote')}
            </Button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-3">
          {items.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-muted">{t('pages.ann.empty')}</p>
          ) : (
            <ul className="space-y-1.5">
              {items.map((it) => {
                const isOrphan = orphans.has(it.id)
                const isSelected = selectedId === it.id
                const typeLabel =
                  it.type === 'ink'
                    ? t('pages.ink.strokeLabel')
                    : t(`pages.ann.types.${it.type}`)
                const summary = it.label || it.text || it.stickerId || typeLabel
                return (
                  <li
                    key={it.id}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-neo border p-2 text-xs',
                      isSelected ? 'border-brand bg-brand-soft' : 'border-line-subtle bg-paper',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(it.id)}
                      className="flex min-w-0 flex-1 cursor-pointer flex-col items-start text-start"
                    >
                      <span dir="auto" className="w-full truncate font-bold">
                        {summary}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] text-ink-muted">
                        <span>{typeLabel}</span>
                        {isOrphan && (
                          <span className="inline-flex items-center gap-0.5 font-bold text-warning">
                            <AlertTriangle size={11} aria-hidden />
                            {t('pages.ann.notAttached')}
                          </span>
                        )}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {canEdit && isOrphan && (
                        <button
                          type="button"
                          onClick={() => {
                            setReattachId(it.id)
                            setOpen(false)
                          }}
                          className="cursor-pointer rounded border border-line-soft bg-surface px-1.5 py-1 text-[10px] font-bold hover:bg-paper-sunken"
                        >
                          {t('pages.ann.reattach')}
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          aria-label={t('ws.delete')}
                          onClick={() => onDelete(it.id)}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-danger hover:bg-danger-soft"
                        >
                          <Trash2 size={13} aria-hidden />
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </aside>
    </>
  )
}
