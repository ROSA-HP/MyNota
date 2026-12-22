import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, Download, RotateCcw, Search, Upload, XCircle } from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Button, toast } from '@/components/ui'
import { cn } from '@/lib/cn'
import {
  SHORTCUT_GROUPS,
  SHORTCUT_REGISTRY,
  bindingFromKeyboardEvent,
  detectShortcutConflicts,
  exportShortcutOverridesJson,
  formatBinding,
  getBrowserReservedWarning,
  getEffectiveBinding,
  importShortcutOverridesJson,
  isMacPlatform,
  loadShortcutOverrides,
  resetShortcutOverrides,
  saveShortcutOverrides,
  type ShortcutOverrides,
} from '@/features/pages/shortcuts/registry'

/**
 * Settings › Notes › Keyboard shortcuts screen:
 * Searchable grouped list, click-to-record (via event.code), conflict detection,
 * browser/OS reserved key warnings, per-command reset/disable, reset all, and JSON import/export.
 * Overrides are persisted locally in `localStorage` (`mynota.notes.shortcutOverrides`).
 */
export function ShortcutsSettingsSection() {
  const { t } = useTranslation()
  const mac = isMacPlatform()
  const fileRef = useRef<HTMLInputElement>(null)
  const [overrides, setOverrides] = useState<ShortcutOverrides>(() => loadShortcutOverrides())
  const [query, setQuery] = useState('')
  const [recordingId, setRecordingId] = useState<string | null>(null)

  const conflicts = useMemo(() => detectShortcutConflicts(overrides, mac), [overrides, mac])

  const commitOverrides = (next: ShortcutOverrides) => {
    setOverrides(next)
    saveShortcutOverrides(next)
  }

  const updateOne = (id: string, binding: string) => {
    const next = { ...overrides, [id]: binding }
    commitOverrides(next)
  }

  const resetOne = (id: string) => {
    const next = Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== id))
    commitOverrides(next)
  }

  const handleResetAll = () => {
    setOverrides({})
    resetShortcutOverrides()
    toast(t('settings.notes.shortcuts.resetDone'), 'success')
  }

  const handleExport = () => {
    const json = exportShortcutOverridesJson(overrides)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'mynota-shortcuts.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return
    try {
      const text = await file.text()
      const parsed = importShortcutOverridesJson(text)
      if (!parsed) {
        toast(t('settings.notes.shortcuts.importInvalid'), 'danger')
        return
      }
      commitOverrides(parsed)
      toast(t('settings.notes.shortcuts.importDone'), 'success')
    } catch {
      toast(t('settings.notes.shortcuts.importInvalid'), 'danger')
    }
  }

  const q = query.trim().toLowerCase()

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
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
          icon={<Download size={13} aria-hidden />}
          onClick={handleExport}
        >
          {t('settings.notes.shortcuts.export')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon={<Upload size={13} aria-hidden />}
          onClick={() => fileRef.current?.click()}
        >
          {t('settings.notes.shortcuts.import')}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            void handleImportFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCcw size={13} aria-hidden />}
          onClick={handleResetAll}
        >
          {t('settings.notes.shortcuts.resetAll')}
        </Button>
      </div>

      <p className="text-[11px] text-ink-faint">
        {t('settings.notes.shortcuts.localHint')}
      </p>

      <div className="max-h-[420px] space-y-4 overflow-y-auto pe-1">
        {SHORTCUT_GROUPS.map((group) => {
          const items = SHORTCUT_REGISTRY.filter((def) => {
            if (def.group !== group) return false
            if (!q) return true
            const label = t(def.labelKey as ParseKeys).toLowerCase()
            const b = formatBinding(getEffectiveBinding(def.id, overrides, mac), mac).toLowerCase()
            const kw = (def.keywords ?? []).join(' ').toLowerCase()
            return label.includes(q) || b.includes(q) || kw.includes(q)
          })
          if (items.length === 0) return null
          return (
            <section key={group}>
              <h3 className="mb-1.5 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
                {t(`pages.shortcuts.group_${group}`)}
              </h3>
              <div className="divide-y divide-line-subtle rounded-neo border border-line-soft bg-paper">
                {items.map((def) => {
                  const effective = getEffectiveBinding(def.id, overrides, mac)
                  const isCustom = Object.prototype.hasOwnProperty.call(overrides, def.id)
                  const isRecording = recordingId === def.id
                  const conflictList = effective ? conflicts.get(effective) : undefined
                  const hasConflict = Boolean(conflictList && conflictList.length > 1)
                  const reserved = getBrowserReservedWarning(effective)

                  return (
                    <div
                      key={def.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-semibold text-ink">
                          <span className="truncate">{t(def.labelKey as ParseKeys)}</span>
                          {hasConflict && (
                            <span
                              title={t('settings.notes.shortcuts.conflictWarning')}
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-danger"
                            >
                              <AlertTriangle size={12} aria-hidden />
                              {t('settings.notes.shortcuts.conflict')}
                            </span>
                          )}
                          {!hasConflict && reserved === 'hard' && (
                            <span
                              title={t('settings.notes.shortcuts.browserReserved')}
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-warning"
                            >
                              <AlertTriangle size={12} aria-hidden />
                              {t('settings.notes.shortcuts.reserved')}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setRecordingId(isRecording ? null : def.id)}
                          onKeyDown={(e) => {
                            if (!isRecording) return
                            e.preventDefault()
                            e.stopPropagation()
                            if (e.key === 'Escape') {
                              setRecordingId(null)
                              return
                            }
                            const bound = bindingFromKeyboardEvent(e)
                            if (bound) {
                              updateOne(def.id, bound)
                              setRecordingId(null)
                            }
                          }}
                          className={cn(
                            'min-w-24 cursor-pointer rounded border px-2 py-1 text-center font-mono text-[11px] font-bold transition-colors',
                            isRecording
                              ? 'border-brand bg-selected text-selected-ink'
                              : hasConflict
                                ? 'border-danger bg-danger-soft text-danger'
                                : 'border-line-soft bg-surface text-ink hover:border-line',
                          )}
                        >
                          {isRecording
                            ? t('settings.notes.shortcuts.pressKeys')
                            : effective
                              ? formatBinding(effective, mac)
                              : t('settings.notes.shortcuts.disabled')}
                        </button>
                        {effective && (
                          <button
                            type="button"
                            onClick={() => updateOne(def.id, '')}
                            title={t('settings.notes.shortcuts.disable')}
                            aria-label={t('settings.notes.shortcuts.disable')}
                            className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-ink-faint hover:bg-paper-sunken hover:text-danger"
                          >
                            <XCircle size={13} aria-hidden />
                          </button>
                        )}
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => resetOne(def.id)}
                            title={t('settings.notes.shortcuts.resetOne')}
                            aria-label={t('settings.notes.shortcuts.resetOne')}
                            className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-ink-faint hover:bg-paper-sunken hover:text-ink"
                          >
                            <RotateCcw size={12} aria-hidden />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
