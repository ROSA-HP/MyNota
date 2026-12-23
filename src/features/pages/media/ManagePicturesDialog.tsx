import { useCallback, useEffect, useState } from 'react'
import { ImageOff, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { toast } from '@/components/ui/toast'
import { megabytes } from '@/lib/fileSize'
import type { MediaOverview } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'
import { MEDIA_BUCKET, useMediaUrl } from './mediaClient'

function Thumb({ id }: { id: string }) {
  const media = useMediaUrl(id)
  return (
    <span className="grid h-16 w-20 shrink-0 place-items-center overflow-hidden rounded-md border-2 border-line-subtle bg-surface-muted">
      {media.status === 'ready' ? (
        <img src={media.url} alt="" className="size-full object-contain" />
      ) : (
        <ImageOff size={18} aria-hidden className="text-ink-faint" />
      )}
    </span>
  )
}

function Meter({ label, used, quota }: { label: string; used: number; quota: number }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold">
      {label}
      <progress value={Math.min(used, quota)} max={quota} className="h-2 w-full" />
    </label>
  )
}

/** All pictures of a map: how much space they take, where they are used, and deleting them. */
export function ManagePicturesDialog({ mapId, canEdit, onClose }: { mapId: string; canEdit: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const [data, setData] = useState<MediaOverview | null>(null)
  const [failed, setFailed] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data: next, error } = await supabase.rpc('media_overview', { p_map: mapId })
    setFailed(Boolean(error))
    if (!error) setData(next)
  }, [mapId])
  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  const remove = async (id: string) => {
    setBusy(true)
    const { data: path, error } = await supabase.rpc('media_delete', { p_id: id })
    // The row is gone either way; a file left behind is collected by the clean-up.
    if (!error && path) await supabase.storage.from(MEDIA_BUCKET).remove([path])
    if (error) toast(t('pages.img.problems.failed'), 'danger')
    setConfirming(null)
    setBusy(false)
    await load()
  }

  const mb = megabytes
  return (
    <Dialog open onClose={onClose} title={t('pages.img.manage')} className="w-[min(94vw,40rem)]">
      <p className="mb-3 text-sm text-ink-muted">{t('pages.img.manageHint')}</p>
      {failed && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span role="alert">{t('pages.img.loadFailed')}</span>
          <Button size="sm" onClick={() => void load()}>
            {t('pages.img.retry')}
          </Button>
        </div>
      )}
      {data && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Meter
              label={t('pages.img.usageUser', { used: mb(data.user_used), quota: mb(data.user_quota) })}
              used={data.user_used}
              quota={data.user_quota}
            />
            <Meter
              label={t('pages.img.usageMap', { used: mb(data.map_used), quota: mb(data.map_quota) })}
              used={data.map_used}
              quota={data.map_quota}
            />
          </div>
          {data.images.length === 0 && <p className="text-sm">{t('pages.img.noImages')}</p>}
          <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
            {data.images.map((img) => {
              const pages = img.pages.map((p) => p.title || t('pages.untitled')).join(', ')
              return (
                <li key={img.id} className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-line-subtle p-2">
                  <Thumb id={img.id} />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-semibold">
                      {mb(img.bytes)} · <span dir="ltr">{`${img.width} × ${img.height}`}</span>
                    </p>
                    <p dir="auto" className="truncate text-ink-muted">
                      {pages ? t('pages.img.usedOn', { pages }) : t('pages.img.unused')}
                    </p>
                  </div>
                  {canEdit && confirming !== img.id && (
                    <Button
                      size="sm"
                      aria-label={t('pages.img.deleteImage')}
                      title={t('pages.img.deleteImage')}
                      onClick={() => setConfirming(img.id)}
                    >
                      <Trash2 size={15} aria-hidden />
                    </Button>
                  )}
                  {confirming === img.id && (
                    <div className="flex w-full flex-wrap items-center justify-end gap-2 text-sm">
                      <p className="flex-1" role="alert">
                        {t('pages.img.deleteConfirm')}
                      </p>
                      <Button size="sm" onClick={() => setConfirming(null)}>
                        {t('common.cancel')}
                      </Button>
                      <Button size="sm" variant="danger" disabled={busy} onClick={() => void remove(img.id)}>
                        {t('pages.img.deleteImage')}
                      </Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      <p className="mt-3 text-xs text-ink-muted">{t('pages.img.exifHint')}</p>
    </Dialog>
  )
}
