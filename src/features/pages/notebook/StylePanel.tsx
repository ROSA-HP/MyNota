import { useEffect, useState } from 'react'
import { Check, Palette, RotateCcw, Sparkles, X } from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { NotebookLookSettings, PageSettings } from '@/lib/database.types'
import { NOTEBOOK_LOOKS, matchesLook } from './looks'
import { PageModePicker } from './PageModePicker'
import {
  DEFAULT_NOTEBOOK_SETTINGS,
  PAGE_BORDERS,
  PAGE_BULLET_STYLES,
  PAGE_DENSITIES,
  PAGE_TEXT_SIZES,
  TEXT_SCALE,
  PAGE_FONT_PAIRS,
  PAGE_MATH_SIZES,
  PAGE_PALETTES,
  PAGE_PAPERS,
  PAGE_RINGS,
  PAGE_TITLE_STYLES,
  extractLookFromSettings,
  normalizeNotebookSettings,
  type WritingMode,
} from './settings'

type StyleTab = 'looks' | 'paper' | 'palette' | 'fonts' | 'decor'

interface StylePanelProps {
  open: boolean
  settings: PageSettings | null | undefined
  canEdit: boolean
  onClose: () => void
  onUpdateSettings: (patch: Partial<PageSettings>) => void
  /** Current writing mode, or `sketch` for drawing pages. Omitted: no mode picker. */
  mode?: WritingMode | 'sketch'
  onChangeMode?: (mode: WritingMode) => void
  onApplyAllPages?: (look: NotebookLookSettings) => void
  onSetMapDefault?: (look: NotebookLookSettings) => void
}

const BULLET_GLYPHS: Record<string, string> = {
  dot: '•',
  dash: '–',
  arrow: '→',
  star: '✦',
  heart: '♥',
  check: '✓',
}

export function StylePanel({
  open,
  settings,
  canEdit,
  onClose,
  onUpdateSettings,
  mode,
  onChangeMode,
  onApplyAllPages,
  onSetMapDefault,
}: StylePanelProps) {
  const { t, i18n } = useTranslation()
  const [tab, setTab] = useState<StyleTab>('looks')
  const nb = normalizeNotebookSettings(settings)
  const uiLang = i18n.language?.slice(0, 2) ?? 'en'

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const currentLook = extractLookFromSettings(settings)

  const TABS: Array<{ id: StyleTab; labelKey: ParseKeys }> = [
    { id: 'looks', labelKey: 'pages.style.tabs.looks' },
    { id: 'paper', labelKey: 'pages.style.tabs.paper' },
    { id: 'palette', labelKey: 'pages.style.tabs.palette' },
    { id: 'fonts', labelKey: 'pages.style.tabs.fonts' },
    { id: 'decor', labelKey: 'pages.style.tabs.decor' },
  ]

  return (
    <>
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={onClose}
        className="mynota-print-hide fixed inset-0 z-[var(--z-toolbar,30)] bg-scrim sm:bg-transparent"
      />
      <aside
        aria-label={t('pages.style.title')}
        className="mynota-style-sheet mynota-sheet mynota-print-hide fixed inset-y-0 end-0 z-[var(--z-popover,40)] flex w-full max-w-[360px] flex-col border-s-2 border-line bg-surface text-ink neo-shadow-lg max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[82dvh] max-sm:max-w-none max-sm:rounded-t-neo-lg max-sm:border-s-0 max-sm:border-t-2"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-line-subtle px-4 py-3">
          <div className="flex items-center gap-2">
            <Palette size={17} aria-hidden className="text-brand" />
            <h2 className="text-sm font-bold">{t('pages.style.title')}</h2>
          </div>
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={onClose}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-neo text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        {/* Section Tabs */}
        <div
          role="tablist"
          aria-label={t('pages.style.title')}
          className="flex gap-1 overflow-x-auto border-b border-line-subtle bg-paper-sunken px-3 py-2"
        >
          {TABS.map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  'shrink-0 cursor-pointer rounded-neo px-2.5 py-1.5 text-xs font-bold transition-colors',
                  active
                    ? 'bg-selected text-selected-ink'
                    : 'text-ink-muted hover:bg-surface hover:text-ink',
                )}
              >
                {t(item.labelKey)}
              </button>
            )
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {!canEdit && (
            <p className="mb-3 rounded-neo border border-line-subtle bg-paper-sunken px-3 py-2 text-xs text-ink-muted">
              {t('pages.style.readOnlyHint')}
            </p>
          )}

          {tab === 'looks' && (
            <div className="space-y-2.5">
              {mode && onChangeMode && (
                <PageModePicker mode={mode} canEdit={canEdit} onChange={onChangeMode} />
              )}
              {NOTEBOOK_LOOKS.map((look) => {
                const active = matchesLook(settings, look)
                return (
                  <button
                    key={look.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => onUpdateSettings(look.settings)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-neo-lg border-2 p-2.5 text-start transition-colors',
                      canEdit ? 'cursor-pointer' : 'cursor-default opacity-80',
                      active
                        ? 'border-line bg-selected/35 neo-shadow-sm'
                        : 'border-line-soft bg-paper hover:border-line',
                    )}
                  >
                    {/* Live miniature paper/palette preview */}
                    <div
                      data-nb-palette={look.settings.palette}
                      className="relative flex h-12 w-14 shrink-0 flex-col justify-between overflow-hidden rounded-md border border-line-soft p-1.5"
                      style={{
                        backgroundColor: 'var(--nb-paper)',
                        color: 'var(--nb-ink)',
                      }}
                    >
                      <span
                        className="block h-1.5 w-8 rounded-full"
                        style={{ backgroundColor: 'var(--nb-title)' }}
                      />
                      <span
                        className="block h-2 w-10 rounded-sm"
                        style={{ backgroundColor: 'var(--nb-hl)' }}
                      />
                      <span
                        className="block h-1 w-6 rounded-full"
                        style={{ backgroundColor: 'var(--nb-a)' }}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold">{t(look.labelKey)}</span>
                        {active && <Check size={15} aria-hidden className="shrink-0 text-brand" />}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{t(look.descKey)}</p>
                    </div>
                  </button>
                )
              })}

              <div className="mt-4 border-t border-line-subtle pt-4">
                <h3 className="mb-2 text-xs font-bold text-ink-faint uppercase">
                  {t('pages.math.sizeLabel')}
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {PAGE_MATH_SIZES.map((sz) => {
                    const active = (nb.mathSize ?? 'normal') === sz
                    return (
                      <button
                        key={sz}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onUpdateSettings({ mathSize: sz })}
                        className={cn(
                          'cursor-pointer rounded-neo border-2 px-2.5 py-2 text-xs font-bold transition-colors disabled:cursor-default',
                          active
                            ? 'border-line bg-selected text-selected-ink'
                            : 'border-line-soft bg-paper hover:border-line',
                        )}
                      >
                        {t(`pages.math.sizes.${sz}`)}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'paper' && (
            <div className="space-y-5">
              <div>
                <h3 className="mb-2 text-xs font-bold text-ink-faint uppercase">
                  {t('pages.style.paperLabel')}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {PAGE_PAPERS.map((paper) => {
                    const active = nb.paper === paper
                    return (
                      <button
                        key={paper}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onUpdateSettings({ paper })}
                        className={cn(
                          'flex items-center gap-2 rounded-neo border-2 px-2.5 py-2 text-start text-xs font-bold transition-colors',
                          canEdit ? 'cursor-pointer' : 'cursor-default opacity-80',
                          active
                            ? 'border-line bg-selected text-selected-ink'
                            : 'border-line-soft bg-paper hover:border-line',
                        )}
                      >
                        <span
                          data-nb-palette={nb.palette}
                          data-nb-paper={paper}
                          aria-hidden
                          className="mynota-sheet-paper block h-7 w-7 shrink-0 rounded border border-line-soft"
                          style={{ minHeight: 0 }}
                        />
                        <span className="truncate">{t(`pages.style.papers.${paper}`)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold text-ink-faint uppercase">
                  {t('pages.style.ringsLabel')}
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {PAGE_RINGS.map((rings) => {
                    const active = nb.rings === rings
                    return (
                      <button
                        key={rings}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onUpdateSettings({ rings })}
                        className={cn(
                          'cursor-pointer rounded-neo border-2 px-2.5 py-2 text-xs font-bold transition-colors disabled:cursor-default',
                          active
                            ? 'border-line bg-selected text-selected-ink'
                            : 'border-line-soft bg-paper hover:border-line',
                        )}
                      >
                        {t(`pages.style.rings.${rings}`)}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold text-ink-faint uppercase">
                  {t('pages.style.textSizeLabel')}
                </h3>
                <div role="group" aria-label={t('pages.style.textSizeLabel')} className="grid grid-cols-5 gap-1.5">
                  {PAGE_TEXT_SIZES.map((textSize) => (
                    <button
                      key={textSize}
                      type="button"
                      disabled={!canEdit}
                      aria-label={t(`pages.style.textSizes.${textSize}`)}
                      title={t(`pages.style.textSizes.${textSize}`)}
                      aria-pressed={nb.textSize === textSize}
                      onClick={() => onUpdateSettings({ textSize })}
                      style={{ fontSize: Math.round(15 * TEXT_SCALE[textSize]) }}
                      className={cn(
                        'flex h-11 cursor-pointer items-center justify-center rounded-neo border-2 font-bold transition-colors disabled:cursor-default',
                        nb.textSize === textSize
                          ? 'border-line bg-selected text-selected-ink'
                          : 'border-line-soft bg-paper hover:border-line',
                      )}
                    >
                      Aa
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold text-ink-faint uppercase">
                  {t('pages.style.widthLabel')}
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {(['a4', 'wide', 'full'] as const).map((width) => {
                    const active = nb.width === width || (width === 'full' && nb.width === 'fluid')
                    return (
                      <button
                        key={width}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onUpdateSettings({ width })}
                        className={cn(
                          'cursor-pointer rounded-neo border-2 px-2.5 py-2 text-xs font-bold transition-colors disabled:cursor-default',
                          active
                            ? 'border-line bg-selected text-selected-ink'
                            : 'border-line-soft bg-paper hover:border-line',
                        )}
                      >
                        {t(`pages.style.widths.${width}`)}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold text-ink-faint uppercase">
                  {t('pages.style.densityLabel')}
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {PAGE_DENSITIES.map((density) => {
                    const active = nb.density === density
                    return (
                      <button
                        key={density}
                        type="button"
                        disabled={!canEdit}
                        onClick={() =>
                          onUpdateSettings({
                            density,
                            lineStep: undefined,
                          } as Partial<NotebookLookSettings>)
                        }
                        className={cn(
                          'cursor-pointer rounded-neo border-2 px-2.5 py-2 text-xs font-bold transition-colors disabled:cursor-default',
                          active
                            ? 'border-line bg-selected text-selected-ink'
                            : 'border-line-soft bg-paper hover:border-line',
                        )}
                      >
                        {t(`pages.style.densities.${density}`)}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'palette' && (
            <div className="grid grid-cols-1 gap-2">
              {PAGE_PALETTES.map((palette) => {
                const active = nb.palette === palette
                return (
                  <button
                    key={palette}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => onUpdateSettings({ palette })}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-neo border-2 px-3 py-2.5 text-start transition-colors',
                      canEdit ? 'cursor-pointer' : 'cursor-default opacity-80',
                      active
                        ? 'border-line bg-selected/35 neo-shadow-sm'
                        : 'border-line-soft bg-paper hover:border-line',
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        data-nb-palette={palette}
                        aria-hidden
                        className="inline-flex h-8 w-16 items-center justify-center gap-1 rounded-md border border-line-soft px-1.5"
                        style={{ backgroundColor: 'var(--nb-paper)' }}
                      >
                        <span
                          className="size-3 rounded-full"
                          style={{ backgroundColor: 'var(--nb-a)' }}
                        />
                        <span
                          className="size-3 rounded-full"
                          style={{ backgroundColor: 'var(--nb-hl)' }}
                        />
                        <span
                          className="size-3 rounded-full"
                          style={{ backgroundColor: 'var(--nb-title)' }}
                        />
                      </span>
                      <span className="text-sm font-bold">{t(`pages.style.palettes.${palette}`)}</span>
                    </div>
                    {active && <Check size={15} aria-hidden className="text-brand" />}
                  </button>
                )
              })}
            </div>
          )}

          {tab === 'fonts' && (
            <div className="space-y-2.5">
              {PAGE_FONT_PAIRS.map((fontPair) => {
                const active = nb.fontPair === fontPair
                return (
                  <button
                    key={fontPair}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => onUpdateSettings({ fontPair })}
                    className={cn(
                      'w-full rounded-neo-lg border-2 p-3 text-start transition-colors',
                      canEdit ? 'cursor-pointer' : 'cursor-default opacity-80',
                      active
                        ? 'border-line bg-selected/35 neo-shadow-sm'
                        : 'border-line-soft bg-paper hover:border-line',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink-muted">
                        {t(`pages.style.fonts.${fontPair}`)}
                      </span>
                      {active && <Check size={15} aria-hidden className="text-brand" />}
                    </div>
                    <div
                      className="mynota-nb-font-preview mt-1.5"
                      data-nb-font={fontPair}
                      lang={uiLang}
                    >
                      <div
                        className="text-lg leading-snug font-bold"
                        style={{ fontFamily: 'var(--nb-font-heading)' }}
                      >
                        {t('pages.style.fontSampleHeading')}
                      </div>
                      <div
                        className="mt-0.5 text-sm leading-relaxed text-ink-muted"
                        style={{ fontFamily: 'var(--nb-font-body)' }}
                      >
                        {t('pages.style.fontSampleBody')}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {tab === 'decor' && (
            <div className="space-y-5">
              <div>
                <h3 className="mb-2 text-xs font-bold text-ink-faint uppercase">
                  {t('pages.style.titleStyleLabel')}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {PAGE_TITLE_STYLES.map((titleStyle) => {
                    const active = nb.titleStyle === titleStyle
                    return (
                      <button
                        key={titleStyle}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onUpdateSettings({ titleStyle })}
                        className={cn(
                          'cursor-pointer rounded-neo border-2 px-2.5 py-2 text-start text-xs font-bold transition-colors disabled:cursor-default',
                          active
                            ? 'border-line bg-selected text-selected-ink'
                            : 'border-line-soft bg-paper hover:border-line',
                        )}
                      >
                        {t(`pages.style.titleStyles.${titleStyle}`)}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold text-ink-faint uppercase">
                  {t('pages.style.bulletStyleLabel')}
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {PAGE_BULLET_STYLES.map((bulletStyle) => {
                    const active = nb.bulletStyle === bulletStyle
                    return (
                      <button
                        key={bulletStyle}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onUpdateSettings({ bulletStyle })}
                        className={cn(
                          'flex cursor-pointer items-center gap-1.5 rounded-neo border-2 px-2.5 py-2 text-xs font-bold transition-colors disabled:cursor-default',
                          active
                            ? 'border-line bg-selected text-selected-ink'
                            : 'border-line-soft bg-paper hover:border-line',
                        )}
                      >
                        <span aria-hidden className="text-sm text-brand">
                          {BULLET_GLYPHS[bulletStyle]}
                        </span>
                        <span className="truncate">{t(`pages.style.bullets.${bulletStyle}`)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold text-ink-faint uppercase">
                  {t('pages.style.borderLabel')}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {PAGE_BORDERS.map((border) => {
                    const active = nb.border === border
                    return (
                      <button
                        key={border}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onUpdateSettings({ border })}
                        className={cn(
                          'cursor-pointer rounded-neo border-2 px-2.5 py-2 text-start text-xs font-bold transition-colors disabled:cursor-default',
                          active
                            ? 'border-line bg-selected text-selected-ink'
                            : 'border-line-soft bg-paper hover:border-line',
                        )}
                      >
                        {t(`pages.style.borders.${border}`)}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-neo border border-line-soft bg-paper px-3 py-2.5">
                <div>
                  <div className="text-xs font-bold">{t('pages.style.sketchyLabel')}</div>
                  <div className="text-[11px] text-ink-muted">{t('pages.style.sketchyHint')}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={nb.sketchy}
                  disabled={!canEdit || nb.border === 'none'}
                  onClick={() => onUpdateSettings({ sketchy: !nb.sketchy })}
                  className={cn(
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                    nb.sketchy ? 'bg-brand' : 'bg-paper-sunken',
                  )}
                >
                  <span
                    className={cn(
                      'inline-block size-4 rounded-full bg-surface transition-transform',
                      nb.sketchy ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0.5 rtl:-translate-x-0.5',
                    )}
                  />
                </button>
              </div>

              <div className="space-y-2 rounded-neo border border-line-soft bg-paper px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold">{t('pages.style.smartSymbolsLabel')}</div>
                    <div className="text-[11px] text-ink-muted">
                      {t('pages.style.smartSymbolsHint')}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={nb.smartSymbols}
                    aria-label={t('pages.style.smartSymbolsLabel')}
                    disabled={!canEdit}
                    onClick={() => onUpdateSettings({ smartSymbols: !nb.smartSymbols })}
                    className={cn(
                      'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                      nb.smartSymbols ? 'bg-brand' : 'bg-paper-sunken',
                    )}
                  >
                    <span
                      className={cn(
                        'inline-block size-4 rounded-full bg-surface transition-transform',
                        nb.smartSymbols
                          ? 'translate-x-5 rtl:-translate-x-5'
                          : 'translate-x-0.5 rtl:-translate-x-0.5',
                      )}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line-subtle pt-2">
                  <span className="text-[11px] font-bold text-ink-muted">
                    {t('pages.style.arrowFlipLabel')}
                  </span>
                  <div className="flex gap-1">
                    {(['auto', 'off'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={!canEdit || !nb.smartSymbols}
                        onClick={() => onUpdateSettings({ arrowFlip: mode })}
                        className={cn(
                          'h-6 cursor-pointer rounded border px-2 text-[11px] font-bold disabled:cursor-not-allowed disabled:opacity-50',
                          nb.arrowFlip === mode
                            ? 'border-line bg-selected text-selected-ink'
                            : 'border-line-soft bg-paper-sunken text-ink-muted hover:text-ink',
                        )}
                      >
                        {t(`pages.style.arrowFlips.${mode}`)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        {canEdit && (
          <div className="space-y-2 border-t-2 border-line-subtle bg-paper-sunken p-3">
            <div className="flex flex-wrap gap-2">
              {onApplyAllPages && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => onApplyAllPages(currentLook)}
                >
                  {t('pages.style.applyAll')}
                </Button>
              )}
              {onSetMapDefault && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  icon={<Sparkles size={13} aria-hidden />}
                  onClick={() => onSetMapDefault(currentLook)}
                >
                  {t('pages.style.useForNew')}
                </Button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings(DEFAULT_NOTEBOOK_SETTINGS as Partial<PageSettings>)}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-neo py-1.5 text-xs font-semibold text-ink-muted hover:bg-paper hover:text-ink"
            >
              <RotateCcw size={12} aria-hidden />
              <span>{t('pages.style.reset')}</span>
            </button>
          </div>
        )}
      </aside>
    </>
  )
}
