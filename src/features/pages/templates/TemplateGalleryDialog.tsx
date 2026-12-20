import { useEffect, useMemo, useState } from 'react'
import { Check, Pencil, Search, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, Spinner, toast } from '@/components/ui'
import { controlClasses } from '@/components/ui/Field'
import { useAuth } from '@/features/auth/authStore'
import { cn } from '@/lib/cn'
import type { PageJsonContent, PageSettings, PageTemplateRow } from '@/lib/database.types'
import { matchesQuery } from '@/lib/searchText'
import {
  BUILT_IN_TEMPLATES,
  type BuiltInTemplate,
  type TemplateGroup,
  type TemplateLang,
} from './builtInTemplates'
import { deleteMyTemplate, listMyTemplates, renameMyTemplate } from './templatesRepo'

type CategoryTab = 'all' | TemplateGroup | 'mine'

export interface TemplateApplyPayload {
  title: string
  settings: Partial<PageSettings>
  contentJson: PageJsonContent
}

interface TemplateGalleryDialogProps {
  open: boolean
  mode: 'create' | 'insert'
  onClose: () => void
  onApply: (payload: TemplateApplyPayload) => void
}

function TemplatePreviewSvg({ kind }: { kind: BuiltInTemplate['previewKind'] | 'custom' }) {
  return (
    <svg
      viewBox="0 0 120 76"
      className="h-[68px] w-full rounded border border-line-soft bg-paper"
      aria-hidden="true"
    >
      {kind === 'blank' && (
        <>
          <rect x="14" y="14" width="54" height="5" rx="2" fill="currentColor" opacity="0.22" />
          <line x1="14" y1="28" x2="106" y2="28" stroke="currentColor" strokeOpacity="0.12" />
          <line x1="14" y1="40" x2="106" y2="40" stroke="currentColor" strokeOpacity="0.12" />
          <line x1="14" y1="52" x2="88" y2="52" stroke="currentColor" strokeOpacity="0.12" />
        </>
      )}
      {kind === 'cornell' && (
        <>
          <rect x="8" y="8" width="104" height="12" rx="2" fill="currentColor" opacity="0.12" />
          <line x1="38" y1="22" x2="38" y2="54" stroke="#d97706" strokeWidth="1.5" strokeOpacity="0.7" />
          <line x1="8" y1="54" x2="112" y2="54" stroke="currentColor" strokeOpacity="0.25" />
          <rect x="12" y="26" width="20" height="4" rx="1.5" fill="currentColor" opacity="0.3" />
          <rect x="12" y="34" width="16" height="4" rx="1.5" fill="currentColor" opacity="0.2" />
          <rect x="44" y="26" width="60" height="4" rx="1.5" fill="currentColor" opacity="0.22" />
          <rect x="44" y="35" width="52" height="4" rx="1.5" fill="currentColor" opacity="0.16" />
          <rect x="12" y="60" width="90" height="5" rx="2" fill="#0f766e" opacity="0.25" />
        </>
      )}
      {(kind === 'lecture' || kind === 'summary' || kind === 'book') && (
        <>
          <rect x="10" y="10" width="44" height="5" rx="2" fill="currentColor" opacity="0.32" />
          <circle cx="14" cy="23" r="2" fill="currentColor" opacity="0.3" />
          <rect x="20" y="21" width="70" height="3.5" rx="1.5" fill="currentColor" opacity="0.18" />
          <circle cx="14" cy="31" r="2" fill="currentColor" opacity="0.3" />
          <rect x="20" y="29" width="58" height="3.5" rx="1.5" fill="currentColor" opacity="0.18" />
          <rect x="10" y="42" width="100" height="22" rx="4" fill="#0f766e" opacity="0.14" stroke="#0f766e" strokeOpacity="0.45" />
          <rect x="16" y="49" width="64" height="4" rx="1.5" fill="currentColor" opacity="0.25" />
        </>
      )}
      {kind === 'columns3' && (
        <>
          <rect x="8" y="10" width="32" height="56" rx="3" fill="currentColor" opacity="0.08" />
          <rect x="44" y="10" width="32" height="56" rx="3" fill="currentColor" opacity="0.08" />
          <rect x="80" y="10" width="32" height="56" rx="3" fill="currentColor" opacity="0.08" />
          <rect x="12" y="15" width="22" height="4" rx="1.5" fill="currentColor" opacity="0.3" />
          <rect x="48" y="15" width="22" height="4" rx="1.5" fill="currentColor" opacity="0.3" />
          <rect x="84" y="15" width="22" height="4" rx="1.5" fill="currentColor" opacity="0.3" />
        </>
      )}
      {(kind === 'formula' || kind === 'problem') && (
        <>
          <rect x="12" y="10" width="42" height="5" rx="2" fill="currentColor" opacity="0.28" />
          <rect x="12" y="21" width="96" height="24" rx="4" fill="#0284c7" opacity="0.12" stroke="#0284c7" strokeOpacity="0.5" />
          <text x="60" y="37" textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor" opacity="0.65">
            F = m · a
          </text>
          <rect x="12" y="52" width="68" height="3.5" rx="1.5" fill="currentColor" opacity="0.18" />
          <rect x="12" y="60" width="54" height="3.5" rx="1.5" fill="currentColor" opacity="0.18" />
        </>
      )}
      {(kind === 'vocab' || kind === 'lab') && (
        <>
          <rect x="10" y="10" width="100" height="10" rx="2" fill="currentColor" opacity="0.16" />
          <rect x="10" y="22" width="100" height="34" rx="2" fill="none" stroke="currentColor" strokeOpacity="0.22" />
          <line x1="43" y1="10" x2="43" y2="56" stroke="currentColor" strokeOpacity="0.18" />
          <line x1="76" y1="10" x2="76" y2="56" stroke="currentColor" strokeOpacity="0.18" />
          <line x1="10" y1="33" x2="110" y2="33" stroke="currentColor" strokeOpacity="0.15" />
          <line x1="10" y1="45" x2="110" y2="45" stroke="currentColor" strokeOpacity="0.15" />
        </>
      )}
      {(kind === 'cause' || kind === 'timeline') && (
        <>
          <rect x="10" y="18" width="26" height="16" rx="4" fill="#f59e0b" opacity="0.22" stroke="#d97706" strokeOpacity="0.55" />
          <line x1="36" y1="26" x2="46" y2="26" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" />
          <rect x="47" y="18" width="26" height="16" rx="4" fill="#0f766e" opacity="0.2" stroke="#0f766e" strokeOpacity="0.55" />
          <line x1="73" y1="26" x2="83" y2="26" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" />
          <rect x="84" y="18" width="26" height="16" rx="4" fill="#6366f1" opacity="0.2" stroke="#6366f1" strokeOpacity="0.55" />
          <rect x="10" y="45" width="100" height="20" rx="2" fill="currentColor" opacity="0.08" />
        </>
      )}
      {kind === 'plan' && (
        <>
          {[14, 26, 38].map((y, idx) => (
            <g key={y}>
              <rect x="14" y={y} width="8" height="8" rx="1.5" fill={idx === 0 ? '#0f766e' : 'none'} stroke="currentColor" strokeOpacity="0.45" />
              <rect x="28" y={y + 2} width="66" height="4" rx="1.5" fill="currentColor" opacity="0.22" />
            </g>
          ))}
          <rect x="14" y="52" width="92" height="14" rx="2" fill="currentColor" opacity="0.1" />
        </>
      )}
      {kind === 'custom' && (
        <>
          <rect x="12" y="12" width="52" height="6" rx="2" fill="#0f766e" opacity="0.35" />
          <rect x="12" y="25" width="96" height="18" rx="3" fill="currentColor" opacity="0.09" />
          <rect x="12" y="49" width="76" height="4" rx="1.5" fill="currentColor" opacity="0.22" />
          <rect x="12" y="58" width="60" height="4" rx="1.5" fill="currentColor" opacity="0.15" />
        </>
      )}
    </svg>
  )
}

export function TemplateGalleryDialog({ open, mode, onClose, onApply }: TemplateGalleryDialogProps) {
  const { t, i18n } = useTranslation()
  const userId = useAuth((s) => s.session?.user.id)
  const lang = (i18n.language?.slice(0, 2) || 'en') as TemplateLang
  const safeLang: TemplateLang = lang === 'ar' || lang === 'de' ? lang : 'en'

  const [tab, setTab] = useState<CategoryTab>('all')
  const [query, setQuery] = useState('')
  const [fetchedMine, setFetchedMine] = useState<{ key: string; rows: PageTemplateRow[] }>({
    key: '',
    rows: [],
  })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')

  const activeFetchKey = open && userId ? userId : ''
  const myTemplates = useMemo(
    () => (activeFetchKey && fetchedMine.key === activeFetchKey ? fetchedMine.rows : []),
    [activeFetchKey, fetchedMine],
  )
  const loadingMine = Boolean(activeFetchKey && fetchedMine.key !== activeFetchKey)

  useEffect(() => {
    if (!activeFetchKey) return
    let cancelled = false
    void listMyTemplates()
      .then((rows) => {
        if (!cancelled) setFetchedMine({ key: activeFetchKey, rows })
      })
      .catch(() => {
        if (!cancelled) setFetchedMine({ key: activeFetchKey, rows: [] })
      })
    return () => {
      cancelled = true
    }
  }, [activeFetchKey])

  const filteredBuiltIns = useMemo(() => {
    if (tab === 'mine') return []
    return BUILT_IN_TEMPLATES.filter((tpl) => {
      if (tab !== 'all' && tpl.group !== tab) return false
      if (!query.trim()) return true
      const hay = `${tpl.names.en} ${tpl.names.ar} ${tpl.names.de} ${tpl.descriptions[safeLang]}`
      return matchesQuery(hay, query)
    })
  }, [tab, query, safeLang])

  const filteredMine = useMemo(() => {
    if (tab !== 'all' && tab !== 'mine') return []
    return myTemplates.filter((tpl) => {
      if (!query.trim()) return true
      const desc =
        typeof tpl.settings?.templateDescription === 'string' ? tpl.settings.templateDescription : ''
      return matchesQuery(`${tpl.title} ${desc}`, query)
    })
  }, [tab, myTemplates, query])

  const pickBuiltIn = (tpl: BuiltInTemplate) => {
    const built = tpl.build(safeLang)
    onApply(built)
    onClose()
  }

  const pickCustom = (tpl: PageTemplateRow) => {
    onApply({
      title: tpl.title,
      settings: tpl.settings ?? {},
      contentJson: tpl.content_json ?? { type: 'doc', content: [{ type: 'paragraph' }] },
    })
    onClose()
  }

  const handleRename = async (id: string) => {
    const next = editingName.trim()
    setEditingId(null)
    if (!next) return
    try {
      await renameMyTemplate(id, next)
      setFetchedMine((cur) => ({
        ...cur,
        rows: cur.rows.map((r) => (r.id === id ? { ...r, title: next } : r)),
      }))
    } catch {
      toast(t('pages.tree.actionFailed'), 'danger')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await deleteMyTemplate(id)
      setFetchedMine((cur) => ({
        ...cur,
        rows: cur.rows.filter((r) => r.id !== id),
      }))
      toast(t('pages.templates.deleted'), 'success')
    } catch {
      toast(t('pages.tree.actionFailed'), 'danger')
    }
  }

  const tabs: Array<{ id: CategoryTab; label: string }> = [
    { id: 'all', label: t('pages.templates.tabs.all') },
    { id: 'study', label: t('pages.templates.tabs.study') },
    { id: 'science', label: t('pages.templates.tabs.science') },
    { id: 'languages', label: t('pages.templates.tabs.languages') },
    { id: 'planning', label: t('pages.templates.tabs.planning') },
    { id: 'mine', label: t('pages.templates.tabs.mine') },
  ]

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'insert' ? t('pages.templates.insertTitle') : t('pages.templates.title')}
      className="max-w-3xl"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-44 flex-1">
            <Search
              size={14}
              aria-hidden
              className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-ink-faint"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('pages.templates.search')}
              aria-label={t('pages.templates.search')}
              className={cn(controlClasses(), 'min-h-9 py-1.5 ps-8 text-sm')}
            />
          </div>
          <div className="flex flex-wrap gap-1" role="tablist">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  'h-8 cursor-pointer rounded-neo border px-2.5 text-xs font-bold transition-colors',
                  tab === item.id
                    ? 'border-line bg-selected text-selected-ink'
                    : 'border-line-soft bg-surface text-ink-muted hover:bg-paper-sunken hover:text-ink',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[58vh] overflow-y-auto pe-1">
          {filteredMine.length > 0 && (
            <div className="mb-4">
              <p className="mb-2 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
                {t('pages.templates.tabs.mine')}
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredMine.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="group relative flex flex-col rounded-neo border-2 border-line bg-surface p-2.5 transition-transform hover:-translate-y-0.5 hover:neo-shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() => pickCustom(tpl)}
                      className="cursor-pointer text-start"
                    >
                      <TemplatePreviewSvg kind="custom" />
                    </button>
                    <div className="mt-2 flex items-start justify-between gap-1">
                      {editingId === tpl.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault()
                            void handleRename(tpl.id)
                          }}
                          className="flex flex-1 items-center gap-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            className={cn(controlClasses(), 'min-h-7 h-7 px-2 text-xs')}
                          />
                          <Button type="submit" size="sm" aria-label={t('common.save')}>
                            <Check size={12} aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditingId(null)}
                            aria-label={t('common.cancel')}
                          >
                            <X size={12} aria-hidden />
                          </Button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => pickCustom(tpl)}
                            className="min-w-0 flex-1 cursor-pointer text-start"
                          >
                            <div dir="auto" className="truncate text-sm font-bold text-ink">
                              {tpl.title}
                            </div>
                            {typeof tpl.settings?.templateDescription === 'string' &&
                              tpl.settings.templateDescription && (
                                <div dir="auto" className="line-clamp-2 text-xs text-ink-muted">
                                  {tpl.settings.templateDescription}
                                </div>
                              )}
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={t('pages.tree.rename')}
                              onClick={() => {
                                setEditingId(tpl.id)
                                setEditingName(tpl.title)
                              }}
                              className="inline-flex size-7 cursor-pointer items-center justify-center rounded hover:bg-paper-sunken"
                            >
                              <Pencil size={12} aria-hidden />
                            </button>
                            <button
                              type="button"
                              aria-label={t('ws.delete')}
                              onClick={() => void handleDelete(tpl.id)}
                              className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-danger hover:bg-danger-soft"
                            >
                              <Trash2 size={12} aria-hidden />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'mine' && loadingMine && (
            <div className="flex justify-center py-8">
              <Spinner size={22} />
            </div>
          )}

          {tab === 'mine' && !loadingMine && filteredMine.length === 0 && (
            <p className="py-8 text-center text-sm text-ink-muted">{t('pages.templates.emptyMine')}</p>
          )}

          {filteredBuiltIns.length > 0 && (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredBuiltIns.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => pickBuiltIn(tpl)}
                  className="flex cursor-pointer flex-col rounded-neo border-2 border-line bg-surface p-2.5 text-start transition-transform hover:-translate-y-0.5 hover:neo-shadow-sm"
                >
                  <TemplatePreviewSvg kind={tpl.previewKind} />
                  <span dir="auto" className="mt-2 block text-sm font-bold text-ink">
                    {tpl.names[safeLang]}
                  </span>
                  <span dir="auto" className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
                    {tpl.descriptions[safeLang]}
                  </span>
                </button>
              ))}
            </div>
          )}

          {tab !== 'mine' && filteredBuiltIns.length === 0 && filteredMine.length === 0 && (
            <p className="py-8 text-center text-sm text-ink-muted">{t('pages.templates.noMatch')}</p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
