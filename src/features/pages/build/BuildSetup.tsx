import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Camera, FileText, FileUp, Image as ImageIcon, Images, RotateCw, ScanText, Sparkles, Trash2, Type } from 'lucide-react'
import { Link } from 'react-router'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useTranslation } from 'react-i18next'
import { Alert, Button, IconButton, SelectField, Spinner, TextField } from '@/components/ui'
import { ExtractError } from '@/ai/pipeline/extract'
import { PROVIDERS } from '@/ai/providers'
import { ModelSelect } from '@/features/new-map/options'
import { useAiKey } from '@/features/settings/aiKeyStore'
import { cn } from '@/lib/cn'
import type { AiProvider } from '@/lib/database.types'
import { usePagesStore } from '../pagesStore'
import { NOTEBOOK_LOOKS } from '../notebook/looks'
import { deleteDraft, listDrafts, type BuildTarget, type DraftSummary } from './draft'
import { estimateRequests } from './pipeline'
import { MAX_BUILD_PAGES, MAX_BUILD_PHOTOS, openBuildPdf, parsePageRange } from './readSource'
import { hasStructure, segmentsFromHtml, segmentsFromText } from './segments'
import { BUILD_MODES, PICTURE_MARKS, SCAN_READERS, type BuildSettings, type PictureMarks, type ScanReader } from './types'

export interface PhotoItem {
  id: string
  file: File
  url: string
  turns: number
}

/** What Step A holds; it is kept while the preview is open, so "Back" loses nothing. */
export interface SetupState {
  tab: 'text' | 'pdf' | 'photos'
  text: string
  /** The pasted formatting, as long as the text was not changed afterwards. */
  html: string | null
  pdf: { name: string; doc: PDFDocumentProxy; range: string } | null
  photos: PhotoItem[]
  title: string
  target: BuildTarget
  language: 'auto' | 'en' | 'ar' | 'de'
  look: string
  settings: BuildSettings
  provider: AiProvider | null
}

export const segmentsOfSetup = (s: Pick<SetupState, 'text' | 'html'>) =>
  s.html ? segmentsFromHtml(s.html) : segmentsFromText(s.text)

const SETTINGS = ['cards', 'keywordGaps', 'takeaways', 'keepNumbers', 'figures'] as const
/** What is left to choose when no AI arranges the page. */
const WITHOUT_AI: readonly string[] = ['cards', 'figures']
const MODE_ICON = { organise: Sparkles, extract: ScanText, pictures: Images } as const

export function BuildSetup({
  state,
  onChange,
  appendPage,
  userId,
  mapId,
  onStart,
  onOpenDraft,
  error,
}: {
  state: SetupState
  onChange: (patch: Partial<SetupState>) => void
  /** The page that is open, when text can be added to it. */
  appendPage: { id: string; title: string } | null
  userId: string
  mapId: string
  onStart: () => void
  onOpenDraft: (id: string) => void
  error: string | null
}) {
  const { t, i18n } = useTranslation()
  const pages = usePagesStore((s) => s.pages)
  const keys = useAiKey((s) => s.keys)
  const defaultKey = useAiKey((s) => s.key)
  const [drafts, setDrafts] = useState<DraftSummary[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const pdfInput = useRef<HTMLInputElement>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    void listDrafts(userId, mapId).then((d) => alive && setDrafts(d))
    return () => {
      alive = false
    }
  }, [userId, mapId])

  const problemText = (e: unknown) => (e instanceof ExtractError ? t(`pages.build.problem.${e.kind}`) : t('pages.build.problem.unreadable'))

  const openPdfFile = async (file: File | undefined) => {
    if (!file) return
    setProblem(null)
    setReading(true)
    try {
      const doc = await openBuildPdf(file)
      onChange({
        tab: 'pdf',
        pdf: { name: file.name, doc, range: doc.numPages === 1 ? '1' : `1-${Math.min(doc.numPages, MAX_BUILD_PAGES)}` },
      })
    } catch (e) {
      setProblem(problemText(e))
    } finally {
      setReading(false)
    }
  }
  const addPhotos = (files: readonly File[]) => {
    setProblem(null)
    const good = files.filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type))
    if (good.length < files.length) setProblem(t('pages.build.problem.bad_type'))
    const room = MAX_BUILD_PHOTOS - state.photos.length
    if (good.length > room) setProblem(t('pages.build.problem.too_many_photos', { max: MAX_BUILD_PHOTOS }))
    if (!good.length) return
    onChange({
      tab: 'photos',
      photos: [...state.photos, ...good.slice(0, room).map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), turns: 0 }))],
    })
  }
  const takeFiles = (files: readonly File[]) => {
    const pdf = files.find((f) => f.type === 'application/pdf')
    const images = files.filter((f) => f.type.startsWith('image/'))
    if (pdf) void openPdfFile(pdf)
    if (images.length) addPhotos(images)
    if (!pdf && !images.length && files.length) setProblem(t('pages.build.problem.bad_type'))
  }

  const range = state.pdf ? parsePageRange(state.pdf.range, state.pdf.doc.numPages) : null
  const segments = useMemo(() => segmentsOfSetup({ text: state.text, html: state.html }), [state.text, state.html])
  const tooMany = (range?.length ?? 0) > MAX_BUILD_PAGES
  const pageCount = (range?.length ?? 0) + state.photos.length
  const { mode } = state.settings
  const withAi = mode === 'organise'
  const set = (patch: Partial<BuildSettings>) => onChange({ settings: { ...state.settings, ...patch } })
  const ready = (mode === 'pictures' ? pageCount > 0 : segments.length > 0 || pageCount > 0) && !(state.pdf && (!range || tooMany))
  const estimate = estimateRequests({ segments: segments.length, pages: pageCount, scans: state.photos.length, settings: state.settings })
  const active = (state.provider && keys[state.provider]) || defaultKey
  const configured = PROVIDERS.filter((p) => keys[p])
  const move = (i: number, by: number) => {
    const next = [...state.photos]
    const [item] = next.splice(i, 1)
    if (item) next.splice(i + by, 0, item)
    onChange({ photos: next })
  }
  const folders = Object.values(pages).filter((p) => p.kind === 'folder' && !p.deleted_at)
  const targetValue = state.target.kind === 'append' ? 'append' : (state.target.parentId ?? 'root')

  const tabs = [
    { id: 'text', icon: Type, count: segments.length ? 1 : 0 },
    { id: 'pdf', icon: FileText, count: range?.length ?? 0 },
    { id: 'photos', icon: ImageIcon, count: state.photos.length },
  ] as const

  return (
    <div
      className="mx-auto grid w-full max-w-5xl gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        takeFiles([...e.dataTransfer.files])
      }}
    >
      <section className="flex min-w-0 flex-col gap-3">
        <div role="tablist" aria-label={t('pages.build.source')} className="flex gap-1 rounded-neo border-2 border-line p-0.5">
          {tabs.map(({ id, icon: Icon, count }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={state.tab === id}
              onClick={() => onChange({ tab: id })}
              className={cn(
                'flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[7px] text-sm font-bold',
                state.tab === id ? 'bg-selected text-selected-ink' : 'hover:bg-paper-sunken',
              )}
            >
              <Icon size={17} aria-hidden />
              {t(`pages.build.tab.${id}`)}
              {count > 0 && id !== 'text' ? <span className="tabular-nums">({count})</span> : null}
            </button>
          ))}
        </div>

        {state.tab === 'text' && (
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {t('pages.build.pasteLabel')}
            <textarea
              dir="auto"
              value={state.text}
              placeholder={t('pages.build.pastePlaceholder')}
              onChange={(e) => onChange({ text: e.target.value, html: null })}
              onPaste={(e) => {
                if (e.clipboardData.files.length && !e.clipboardData.getData('text/plain')) {
                  e.preventDefault()
                  takeFiles([...e.clipboardData.files])
                  return
                }
                const html = e.clipboardData.getData('text/html')
                // Only a paste into the empty box keeps its formatting: mixed text has two sources.
                if (html && !state.text.trim() && hasStructure(html)) {
                  e.preventDefault()
                  onChange({ html, text: segmentsFromHtml(html).map((s) => s.text).filter(Boolean).join('\n') })
                }
              }}
              className="min-h-72 w-full resize-y rounded-neo border-2 border-line bg-input-bg p-3 text-[15px] leading-relaxed font-normal"
            />
            {state.html ? <span className="text-xs text-ink-muted">{t('pages.build.formattingKept')}</span> : null}
          </label>
        )}

        {state.tab === 'pdf' && (
          <div className="flex flex-col gap-3 rounded-neo border-2 border-dashed border-line-soft p-5">
            <Button variant="secondary" loading={reading} icon={<FileUp size={18} aria-hidden />} onClick={() => pdfInput.current?.click()}>
              {state.pdf ? t('pages.build.otherPdf') : t('pages.build.choosePdf')}
            </Button>
            {state.pdf ? (
              <>
                <p dir="auto" className="flex items-center gap-2 text-sm font-semibold">
                  <span className="min-w-0 truncate">{state.pdf.name}</span>
                  <span className="shrink-0 text-ink-muted">{t('pages.build.pdfPages', { count: state.pdf.doc.numPages })}</span>
                  <IconButton bordered={false} label={t('pages.build.removePdf')} onClick={() => onChange({ pdf: null })}>
                    <Trash2 size={16} />
                  </IconButton>
                </p>
                <TextField
                  label={t('pages.build.range')}
                  hint={t('pages.build.rangeHint', { max: MAX_BUILD_PAGES })}
                  dir="ltr"
                  value={state.pdf.range}
                  error={!range ? t('pages.build.rangeBad', { total: state.pdf.doc.numPages }) : tooMany ? t('pages.build.rangeTooMany', { max: MAX_BUILD_PAGES }) : null}
                  onChange={(e) => state.pdf && onChange({ pdf: { ...state.pdf, range: e.target.value } })}
                />
              </>
            ) : (
              <p className="text-center text-sm text-ink-muted">{t('pages.build.pdfHint')}</p>
            )}
          </div>
        )}

        {state.tab === 'photos' && (
          <div className="flex flex-col gap-3 rounded-neo border-2 border-dashed border-line-soft p-5">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={<ImageIcon size={18} aria-hidden />} onClick={() => photoInput.current?.click()}>
                {t('pages.build.choosePhotos')}
              </Button>
              <Button variant="secondary" icon={<Camera size={18} aria-hidden />} onClick={() => cameraInput.current?.click()}>
                {t('pages.build.takePhoto')}
              </Button>
            </div>
            {state.photos.length ? (
              <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {state.photos.map((p, i) => (
                  <li key={p.id} className="rounded-neo border-2 border-line bg-surface p-1.5">
                    <div className="flex h-32 items-center justify-center overflow-hidden">
                      <img src={p.url} alt={t('pages.build.photo', { n: i + 1 })} className="max-h-full max-w-full object-contain" style={{ transform: `rotate(${p.turns * 90}deg)` }} />
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="ps-1 text-xs font-bold tabular-nums">{i + 1}</span>
                      <span className="flex">
                        <IconButton bordered={false} label={t('pages.build.earlier')} disabled={i === 0} onClick={() => move(i, -1)}>
                          <ArrowUp size={15} />
                        </IconButton>
                        <IconButton bordered={false} label={t('pages.build.later')} disabled={i === state.photos.length - 1} onClick={() => move(i, 1)}>
                          <ArrowDown size={15} />
                        </IconButton>
                        <IconButton
                          bordered={false}
                          label={t('pages.build.rotate')}
                          onClick={() => onChange({ photos: state.photos.map((x) => (x.id === p.id ? { ...x, turns: (x.turns + 1) % 4 } : x)) })}
                        >
                          <RotateCw size={15} />
                        </IconButton>
                        <IconButton
                          bordered={false}
                          label={t('common.delete')}
                          onClick={() => {
                            URL.revokeObjectURL(p.url)
                            onChange({ photos: state.photos.filter((x) => x.id !== p.id) })
                          }}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-center text-sm text-ink-muted">{t('pages.build.photosHint')}</p>
            )}
          </div>
        )}
        {problem ? <Alert tone="danger">{problem}</Alert> : null}

        <input ref={pdfInput} type="file" accept="application/pdf" hidden onChange={(e) => { void openPdfFile(e.target.files?.[0]); e.target.value = '' }} />
        <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { addPhotos([...(e.target.files ?? [])]); e.target.value = '' }} />
        <input ref={cameraInput} type="file" accept="image/png,image/jpeg,image/webp" capture="environment" hidden onChange={(e) => { addPhotos([...(e.target.files ?? [])]); e.target.value = '' }} />

        {drafts.length ? (
          <div className="mt-2">
            <h3 className="mb-1.5 text-sm font-bold">{t('pages.build.drafts')}</h3>
            <ul className="flex flex-col gap-1.5">
              {drafts.map((d) => (
                <li key={d.id} className="flex items-center gap-2 rounded-neo border border-line-soft px-3 py-1.5">
                  <button type="button" onClick={() => onOpenDraft(d.id)} className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-start text-sm font-semibold hover:underline">
                    <span dir="auto" className="truncate">{d.title}</span>
                    <span className="shrink-0 text-xs font-normal text-ink-muted">
                      {new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(d.updatedAt)}
                    </span>
                  </button>
                  <IconButton
                    bordered={false}
                    label={t('pages.build.deleteDraft')}
                    onClick={() => {
                      if (!window.confirm(t('pages.build.discardConfirm'))) return
                      void deleteDraft(d.id).then(() => setDrafts((all) => all.filter((x) => x.id !== d.id)))
                    }}
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="flex min-w-0 flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-semibold">{t('pages.build.mode.label')}</legend>
          {BUILD_MODES.map((m) => {
            const Icon = MODE_ICON[m]
            return (
              <label
                key={m}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-neo border-2 p-2.5 has-focus-visible:outline-3 has-focus-visible:outline-brand',
                  mode === m ? 'border-line bg-brand-soft/50' : 'border-line-soft hover:border-line',
                )}
              >
                <input type="radio" name="build-mode" className="sr-only" checked={mode === m} onChange={() => set({ mode: m })} />
                <Icon size={19} aria-hidden className="mt-0.5 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold">{t(`pages.build.mode.${m}`)}</span>
                  <span className="block text-xs text-ink-muted">{t(`pages.build.mode.${m}Hint`)}</span>
                </span>
              </label>
            )
          })}
        </fieldset>
        <TextField label={t('pages.build.title')} hint={t('pages.build.titleHint')} dir="auto" maxLength={200} value={state.title} onChange={(e) => onChange({ title: e.target.value })} />
        <SelectField
          label={t('pages.build.destination')}
          value={targetValue}
          onChange={(e) => {
            const v = e.target.value
            onChange({ target: v === 'append' && appendPage ? { kind: 'append', pageId: appendPage.id } : { kind: 'new', parentId: v === 'root' ? null : v } })
          }}
          options={[
            { value: 'root', label: t('pages.build.newPage') },
            ...folders.map((f) => ({ value: f.id, label: t('pages.build.newPageIn', { folder: f.title }) })),
            ...(appendPage ? [{ value: 'append', label: t('pages.build.appendTo', { page: appendPage.title || t('pages.untitled') }) }] : []),
          ]}
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <SelectField
            label={t('pages.build.language')}
            value={state.language}
            onChange={(e) => onChange({ language: e.target.value as SetupState['language'] })}
            options={[
              { value: 'auto', label: t('pages.build.languageAuto') },
              { value: 'en', label: 'English', lang: 'en' },
              { value: 'ar', label: 'العربية', lang: 'ar' },
              { value: 'de', label: 'Deutsch', lang: 'de' },
            ]}
          />
          {state.target.kind === 'new' ? (
            <SelectField
              label={t('pages.build.look')}
              value={state.look}
              onChange={(e) => onChange({ look: e.target.value })}
              options={[{ value: '', label: t('pages.build.lookDefault') }, ...NOTEBOOK_LOOKS.map((l) => ({ value: l.id, label: t(l.labelKey) }))]}
            />
          ) : null}
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-semibold">{t('pages.build.options')}</legend>
          {SETTINGS.filter((k) => withAi || (mode === 'extract' && WITHOUT_AI.includes(k))).map((k) => (
            <label key={k} className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm pointer-coarse:min-h-11">
              <input
                type="checkbox"
                className="size-4.5 accent-[var(--brand)]"
                checked={state.settings[k]}
                onChange={(e) => onChange({ settings: { ...state.settings, [k]: e.target.checked } })}
              />
              {t(`pages.build.setting.${k}`)}
            </label>
          ))}
          {pageCount > 0 && (state.settings.figures || mode === 'pictures') ? (
            <SelectField
              label={t('pages.build.marks.label')}
              value={state.settings.marks}
              onChange={(e) => set({ marks: e.target.value as PictureMarks })}
              options={PICTURE_MARKS.map((m) => ({ value: m, label: t(`pages.build.marks.${m}`) }))}
            />
          ) : null}
        </fieldset>
        {withAi ? (
          <>
            {pageCount > 0 ? (
              <SelectField
                label={t('pages.build.reader.label')}
                value={state.settings.reader}
                onChange={(e) => set({ reader: e.target.value as ScanReader })}
                options={SCAN_READERS.map((r) => ({ value: r, label: t(`pages.build.reader.${r}`) }))}
              />
            ) : null}
            <ModelSelect activeKey={active} configured={configured} keys={keys} onChange={(provider) => onChange({ provider })} />
            {active?.provider === 'gemini' && !active.apiKey ? (
              <Alert tone="warning">
                {t('settings.geminiShared')}{' '}
                <Link to="/settings" className="font-semibold underline underline-offset-4">
                  {t('settings.useOwnKey')}
                </Link>
              </Alert>
            ) : null}
            <Alert tone="info">
              {t(pageCount && state.settings.reader !== 'device' ? `pages.build.noticeImages${state.settings.reader === 'auto' ? 'Auto' : ''}` : 'pages.build.noticeText', { provider: active ? t(`settings.providers.${active.provider}.name`) : '' })}
            </Alert>
          </>
        ) : (
          <Alert tone="info">{t('pages.build.noticeDevice')}</Alert>
        )}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" disabled={!ready || reading || (withAi && !active)} onClick={onStart}>
            {t('pages.build.start')}
          </Button>
          <span className="text-sm text-ink-muted">{reading ? <Spinner size={16} /> : ready ? withAi ? t('pages.build.requests', { count: estimate }) : t('pages.build.noRequests') : t('pages.build.addSource')}</span>
        </div>
      </section>
    </div>
  )
}
