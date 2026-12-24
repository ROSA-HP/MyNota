import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { ParseKeys } from 'i18next'
import { LogOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { Alert, Button, Panel, SelectField, TextField, toast } from '@/components/ui'
import { useAuth } from '@/features/auth/authStore'
import {
  fieldErrors,
  nameSchema,
  normalizeUsernameInput,
  usernameSchema,
} from '@/features/auth/schemas'
import { UsernameStatus } from '@/features/auth/UsernameStatus'
import { useUsernameAvailability } from '@/features/auth/useUsernameAvailability'
import { cn } from '@/lib/cn'
import { LANGUAGE_NAMES } from '@/lib/i18n'
import { LANGUAGES, LanguageSchema, type DensityPref, type MathSizePref, type SpellcheckLangPref } from '@/lib/preferences'
import { PROFILE_COLUMNS, supabase } from '@/lib/supabase'
import { NOTEBOOK_LOOKS } from '@/features/pages/notebook/looks'
import { z } from 'zod'
import { usePreferences } from './preferencesStore'
import { AiProvidersSection } from './AiProvidersSection'
import { DataSection } from './DataSection'
import { NotaSection } from './NotaSection'
import { SecuritySection } from './SecuritySection'
import { ShortcutsSettingsSection } from './ShortcutsSettingsSection'
import { StudySection } from './StudySection'
import { ThemeToggle } from './ThemeToggle'

function Section({
  id,
  title,
  hint,
  tone = 'bg-ch-sky',
  children,
}: {
  id?: string
  title: string
  hint?: string
  /** The color of the tab beside the title (each section has its own, like notebook tabs). */
  tone?: string
  children: ReactNode
}) {
  return (
    <Panel id={id} className="mynota-scroll-in scroll-mt-22 p-5 sm:p-6">
      <h2 className="flex items-center gap-2.5 text-lg font-bold">
        <span aria-hidden className={cn('h-5 w-2 rounded-full border-2 border-line', tone)} />
        {title}
      </h2>
      {hint && <p className="mt-1 text-sm text-ink-muted">{hint}</p>}
      <div className="mt-5">{children}</div>
    </Panel>
  )
}

const profileSchema = z.object({ name: nameSchema, username: usernameSchema })

function ProfileForm() {
  const { t } = useTranslation()
  const profile = useAuth((s) => s.profile)
  const setProfile = useAuth((s) => s.setProfile)
  const [name, setName] = useState(profile?.name ?? '')
  const [username, setUsername] = useState(profile?.username ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<ParseKeys | null>(null)
  const [saving, setSaving] = useState(false)
  const availability = useUsernameAvailability(username, profile?.username)

  if (!profile) return null
  const dirty = name !== profile.name || username !== profile.username

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!profile) return
    setFormError(null)
    const parsed = profileSchema.safeParse({ name, username })
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error))
      return
    }
    if (availability === 'taken') return
    setErrors({})
    setSaving(true)
    const { data, error } = await supabase
      .from('profiles')
      .update(parsed.data)
      .eq('id', profile.id)
      .select(PROFILE_COLUMNS)
      .single()
    setSaving(false)
    if (error || !data) {
      if (error?.code === '23505') setErrors({ username: 'auth.errors.usernameTaken' })
      else setFormError('common.errorGeneric')
      return
    }
    setProfile(data)
    toast(t('common.saved'), 'success')
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError && <Alert tone="danger">{t(formError)}</Alert>}
      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          label={t('auth.signUp.name')}
          autoComplete="name"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name ? t(errors.name as ParseKeys) : null}
        />
        <TextField
          label={t('auth.signUp.username')}
          autoCapitalize="none"
          spellCheck={false}
          ltr
          value={username}
          onChange={(e) => setUsername(normalizeUsernameInput(e.target.value))}
          hint={t('auth.signUp.usernameHint')}
          error={
            errors.username
              ? t(errors.username as ParseKeys)
              : availability === 'taken'
                ? t('auth.errors.usernameTaken')
                : null
          }
          status={<UsernameStatus state={availability} />}
        />
      </div>
      <div>
        <Button
          type="submit"
          loading={saving}
          disabled={!dirty || availability === 'taken' || availability === 'checking'}
        >
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}

export function SettingsPage() {
  const { hash } = useLocation()
  // Links such as /settings#nota go to their section.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])
  const { t } = useTranslation()
  const session = useAuth((s) => s.session)
  const signOut = useAuth((s) => s.signOut)
  const {
    language,
    setLanguage,
    smartSymbols,
    arrowFlip,
    stylusOnly,
    snapShapes,
    defaultPenSize,
    autoPenToolbar,
    cardSyntax,
    defaultLook,
    spellcheckLang,
    defaultDensity,
    remnoteTyping,
    mathSize,
    setNotesPreferences,
  } = usePreferences()

  return (
    <div data-buddy-avoid="soft" className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <h1 className="text-3xl font-bold tracking-tight">{t('settings.title')}</h1>

      <Section title={t('settings.profile')} hint={t('settings.profileHint')} tone="bg-ch-yellow">
        <ProfileForm />
      </Section>

      <Section title={t('settings.aiTitle')} hint={t('settings.aiHint')} tone="bg-ch-mint">
        <AiProvidersSection />
      </Section>

      <Section
        id="study"
        title={t('settings.study.title')}
        hint={t('settings.study.hint')}
        tone="bg-ch-pink"
      >
        <StudySection />
      </Section>

      <Section
        id="nota"
        title={t('buddy.prefs.title')}
        hint={t('buddy.prefs.hint')}
        tone="bg-ch-mint"
      >
        <NotaSection />
      </Section>

      <Section
        id="notes"
        title={t('settings.notes.title')}
        hint={t('settings.notes.hint')}
        tone="bg-ch-sky"
      >
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flex items-center justify-between gap-4 rounded-neo border-2 border-line-soft bg-paper px-3.5 py-3">
            <div>
              <div className="text-sm font-bold">{t('settings.notes.smartSymbolsLabel')}</div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t('settings.notes.smartSymbolsHint')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={smartSymbols}
              aria-label={t('settings.notes.smartSymbolsLabel')}
              onClick={() => setNotesPreferences({ smartSymbols: !smartSymbols })}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line transition-colors',
                smartSymbols ? 'bg-brand' : 'bg-paper-sunken',
              )}
            >
              <span
                className={cn(
                  'inline-block size-4 rounded-full bg-surface transition-transform',
                  smartSymbols
                    ? 'translate-x-5 rtl:-translate-x-5'
                    : 'translate-x-0.5 rtl:-translate-x-0.5',
                )}
              />
            </button>
          </div>
          <SelectField
            label={t('settings.notes.arrowFlipLabel')}
            hint={t('settings.notes.arrowFlipHint')}
            value={arrowFlip}
            disabled={!smartSymbols}
            onChange={(e) => {
              const v = e.target.value === 'off' ? 'off' : 'auto'
              setNotesPreferences({ arrowFlip: v })
            }}
            options={[
              { value: 'auto', label: t('settings.notes.arrowFlipOptions.auto') },
              { value: 'off', label: t('settings.notes.arrowFlipOptions.off') },
            ]}
          />

          <div className="flex items-center justify-between gap-4 rounded-neo border-2 border-line-soft bg-paper px-3.5 py-3">
            <div>
              <div className="text-sm font-bold">{t('settings.notes.stylusOnlyLabel')}</div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t('settings.notes.stylusOnlyHint')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={stylusOnly}
              aria-label={t('settings.notes.stylusOnlyLabel')}
              onClick={() => setNotesPreferences({ stylusOnly: !stylusOnly })}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line transition-colors',
                stylusOnly ? 'bg-brand' : 'bg-paper-sunken',
              )}
            >
              <span
                className={cn(
                  'inline-block size-4 rounded-full bg-surface transition-transform',
                  stylusOnly
                    ? 'translate-x-5 rtl:-translate-x-5'
                    : 'translate-x-0.5 rtl:-translate-x-0.5',
                )}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-neo border-2 border-line-soft bg-paper px-3.5 py-3">
            <div>
              <div className="text-sm font-bold">{t('settings.notes.snapShapesLabel')}</div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t('settings.notes.snapShapesHint')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={snapShapes}
              aria-label={t('settings.notes.snapShapesLabel')}
              onClick={() => setNotesPreferences({ snapShapes: !snapShapes })}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line transition-colors',
                snapShapes ? 'bg-brand' : 'bg-paper-sunken',
              )}
            >
              <span
                className={cn(
                  'inline-block size-4 rounded-full bg-surface transition-transform',
                  snapShapes
                    ? 'translate-x-5 rtl:-translate-x-5'
                    : 'translate-x-0.5 rtl:-translate-x-0.5',
                )}
              />
            </button>
          </div>

          <SelectField
            label={t('settings.notes.defaultPenSizeLabel')}
            hint={t('settings.notes.defaultPenSizeHint')}
            value={String(defaultPenSize)}
            onChange={(e) => {
              const num = Number(e.target.value)
              setNotesPreferences({ defaultPenSize: num === 2 || num === 7 ? num : 4 })
            }}
            options={[
              { value: '2', label: t('settings.notes.penSizeOptions.fine') },
              { value: '4', label: t('settings.notes.penSizeOptions.medium') },
              { value: '7', label: t('settings.notes.penSizeOptions.bold') },
            ]}
          />

          <div className="flex items-center justify-between gap-4 rounded-neo border-2 border-line-soft bg-paper px-3.5 py-3">
            <div>
              <div className="text-sm font-bold">{t('settings.notes.autoPenToolbarLabel')}</div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t('settings.notes.autoPenToolbarHint')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoPenToolbar}
              aria-label={t('settings.notes.autoPenToolbarLabel')}
              onClick={() => setNotesPreferences({ autoPenToolbar: !autoPenToolbar })}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line transition-colors',
                autoPenToolbar ? 'bg-brand' : 'bg-paper-sunken',
              )}
            >
              <span
                className={cn(
                  'inline-block size-4 rounded-full bg-surface transition-transform',
                  autoPenToolbar
                    ? 'translate-x-5 rtl:-translate-x-5'
                    : 'translate-x-0.5 rtl:-translate-x-0.5',
                )}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-neo border-2 border-line-soft bg-paper px-3.5 py-3 md:col-span-2">
            <div>
              <div className="text-sm font-bold">{t('settings.notes.cardSyntaxLabel')}</div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t('settings.notes.cardSyntaxHint')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cardSyntax}
              aria-label={t('settings.notes.cardSyntaxLabel')}
              onClick={() => setNotesPreferences({ cardSyntax: !cardSyntax })}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line transition-colors',
                cardSyntax ? 'bg-brand' : 'bg-paper-sunken',
              )}
            >
              <span
                className={cn(
                  'inline-block size-4 rounded-full bg-surface transition-transform',
                  cardSyntax
                    ? 'translate-x-5 rtl:-translate-x-5'
                    : 'translate-x-0.5 rtl:-translate-x-0.5',
                )}
              />
            </button>
          </div>

          <SelectField
            label={t('settings.notes.defaultLookLabel')}
            hint={t('settings.notes.defaultLookHint')}
            value={defaultLook}
            onChange={(e) => setNotesPreferences({ defaultLook: e.target.value })}
            options={[
              { value: '', label: t('settings.notes.defaultLookOptions.map') },
              ...NOTEBOOK_LOOKS.map((l) => ({ value: l.id, label: t(l.labelKey) })),
            ]}
          />

          <SelectField
            label={t('settings.notes.spellcheckLangLabel')}
            hint={t('settings.notes.spellcheckLangHint')}
            value={spellcheckLang}
            onChange={(e) =>
              setNotesPreferences({ spellcheckLang: (e.target.value as SpellcheckLangPref) || '' })
            }
            options={[
              { value: '', label: t('settings.notes.spellcheckLangOptions.auto') },
              ...LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAMES[l], lang: l })),
            ]}
          />

          <SelectField
            label={t('settings.notes.defaultDensityLabel')}
            hint={t('settings.notes.defaultDensityHint')}
            value={defaultDensity}
            onChange={(e) => {
              const v = e.target.value
              const next: DensityPref = v === 'compact' || v === 'relaxed' ? v : 'normal'
              setNotesPreferences({ defaultDensity: next })
            }}
            options={[
              { value: 'compact', label: t('pages.style.densities.compact') },
              { value: 'normal', label: t('pages.style.densities.normal') },
              { value: 'relaxed', label: t('pages.style.densities.relaxed') },
            ]}
          />

          <SelectField
            label={t('pages.math.sizeLabel')}
            hint={t('settings.notes.mathSizeHint')}
            value={mathSize}
            onChange={(e) => {
              const v = e.target.value
              const next: MathSizePref = v === 'small' || v === 'large' ? v : 'normal'
              setNotesPreferences({ mathSize: next })
            }}
            options={[
              { value: 'small', label: t('pages.math.sizes.small') },
              { value: 'normal', label: t('pages.math.sizes.normal') },
              { value: 'large', label: t('pages.math.sizes.large') },
            ]}
          />

          <div className="flex items-center justify-between gap-4 rounded-neo border-2 border-line-soft bg-paper px-3.5 py-3 md:col-span-2">
            <div>
              <div className="text-sm font-bold">{t('settings.notes.remnoteTypingLabel')}</div>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t('settings.notes.remnoteTypingHint')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={remnoteTyping}
              aria-label={t('settings.notes.remnoteTypingLabel')}
              onClick={() => setNotesPreferences({ remnoteTyping: !remnoteTyping })}
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-line transition-colors',
                remnoteTyping ? 'bg-brand' : 'bg-paper-sunken',
              )}
            >
              <span
                className={cn(
                  'inline-block size-4 rounded-full bg-surface transition-transform',
                  remnoteTyping
                    ? 'translate-x-5 rtl:-translate-x-5'
                    : 'translate-x-0.5 rtl:-translate-x-0.5',
                )}
              />
            </button>
          </div>
        </div>

        <div className="mt-6 border-t border-line-subtle pt-5">
          <h3 className="mb-3 text-base font-bold">{t('pages.shortcuts.title')}</h3>
          <ShortcutsSettingsSection />
        </div>
      </Section>

      <Section
        title={t('settings.appearance')}
        hint={t('settings.appearanceHint')}
        tone="bg-ch-lavender"
      >
        <div className="grid gap-5 md:grid-cols-2">
          <SelectField
            label={t('common.language')}
            value={language}
            onChange={(e) => {
              const parsed = LanguageSchema.safeParse(e.target.value)
              if (parsed.success) setLanguage(parsed.data)
            }}
            options={LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAMES[l], lang: l }))}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{t('common.theme')}</span>
            <ThemeToggle showLabels className="self-start" />
          </div>
        </div>
      </Section>

      <Section
        id="security"
        title={t('settings.security.title')}
        hint={t('settings.security.hint')}
      >
        <SecuritySection />
      </Section>

      <Section
        id="data"
        title={t('settings.data.title')}
        hint={t('settings.data.hint')}
        tone="bg-ch-orange"
      >
        <DataSection />
      </Section>

      <Section title={t('settings.account')} tone="bg-ch-coral">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-ink-muted">
            {t('settings.signedInAs', { email: '⁨' + (session?.user.email ?? '') + '⁩' })}
          </p>
          <Button
            variant="secondary"
            icon={<LogOut size={18} aria-hidden className="rtl:-scale-x-100" />}
            onClick={() => void signOut()}
          >
            {t('common.signOut')}
          </Button>
        </div>
      </Section>
    </div>
  )
}
