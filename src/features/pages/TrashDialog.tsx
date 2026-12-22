import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RotateCcw, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { usePagesStore } from './pagesStore'
import { daysUntilPurge } from './trashRules'
import { toast } from '@/components/ui/toast'

interface TrashDialogProps {
  open: boolean
  onClose: () => void
  onRestored?: (pageId: string) => void
}

export function TrashDialog({ open, onClose, onRestored }: TrashDialogProps) {
  const { t } = useTranslation()
  const trashPages = usePagesStore((s) => s.trashPages)
  const loadTrash = usePagesStore((s) => s.loadTrash)
  const restoreEntry = usePagesStore((s) => s.restoreEntry)
  const deleteForever = usePagesStore((s) => s.deleteForever)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [wasOpen, setWasOpen] = useState(open)

  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setLoaded(false)
  }

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void loadTrash().finally(() => {
      if (!cancelled) setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [open, loadTrash])

  const loading = open && !loaded

  const handleRestore = async (id: string) => {
    setBusyId(id)
    try {
      const ok = await restoreEntry([id])
      if (ok) {
        toast(t('pages.trash.restored'), 'success')
        onRestored?.(id)
      }
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteForever = async (id: string) => {
    setBusyId(id)
    try {
      const ok = await deleteForever(id)
      if (ok) toast(t('pages.trash.deletedForever'), 'info')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={t('pages.trash.title')}>
      <p className="mb-3 text-sm text-ink-muted">{t('pages.trash.hint')}</p>
      {loading && trashPages.length === 0 ? (
        <div className="py-8 text-center text-sm text-ink-muted">{t('common.loading')}</div>
      ) : trashPages.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-neo border-2 border-dashed border-line-soft py-10 text-center">
          <Trash2 size={28} aria-hidden className="text-ink-faint" />
          <p className="text-sm font-medium text-ink-muted">{t('pages.trash.empty')}</p>
        </div>
      ) : (
        <ul className="max-h-[55vh] space-y-2 overflow-y-auto pe-1">
          {trashPages.map((item) => {
            const days = daysUntilPurge(item.deleted_at)
            const busy = busyId === item.id
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-neo border-2 border-line bg-surface px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-ink">
                    {item.title || t('pages.untitled')}
                  </div>
                  <div className="text-xs text-ink-muted">
                    {t('pages.trash.daysLeft', { count: days })}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    icon={<RotateCcw size={15} aria-hidden />}
                    onClick={() => void handleRestore(item.id)}
                  >
                    {t('pages.trash.restore')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    className="text-danger"
                    onClick={() => void handleDeleteForever(item.id)}
                  >
                    {t('pages.trash.deleteForever')}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Dialog>
  )
}
