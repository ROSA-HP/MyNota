import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, toast } from '@/components/ui'
import { controlClasses } from '@/components/ui/Field'
import { useAuth } from '@/features/auth/authStore'
import type { PageJsonContent, PageRow } from '@/lib/database.types'
import { saveMyTemplate } from './templatesRepo'

interface SaveTemplateDialogProps {
  open: boolean
  page: PageRow
  contentJson: PageJsonContent | null
  onClose: () => void
}

export function SaveTemplateDialog({ open, page, contentJson, onClose }: SaveTemplateDialogProps) {
  const { t } = useTranslation()
  const userId = useAuth((s) => s.session?.user.id)
  const [name, setName] = useState(page.title.trim() || t('pages.untitled'))
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId || !name.trim() || saving) return
    setSaving(true)
    try {
      await saveMyTemplate({
        ownerId: userId,
        name: name.trim(),
        description: description.trim(),
        settings: page.settings,
        contentJson,
      })
      toast(t('pages.templates.saved'), 'success')
      onClose()
    } catch {
      toast(t('pages.tree.actionFailed'), 'danger')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={t('pages.templates.saveTitle')} className="max-w-sm">
      <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-bold text-ink" htmlFor="tpl-name">
            {t('pages.templates.nameLabel')}
          </label>
          <input
            id="tpl-name"
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('pages.templates.namePlaceholder')}
            className={controlClasses()}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-ink" htmlFor="tpl-desc">
            {t('pages.templates.descLabel')}
          </label>
          <input
            id="tpl-desc"
            type="text"
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('pages.templates.descPlaceholder')}
            className={controlClasses()}
          />
        </div>
        <p className="text-xs text-ink-muted">{t('pages.templates.sanitizeHint')}</p>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" size="sm" disabled={saving || !name.trim()}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
