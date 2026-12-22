import { z } from 'zod'

// Keep storage keys in sync with public/theme-init.js.
const THEME_KEY = 'mynota.theme'
const LANG_KEY = 'mynota.lang'

export const LANGUAGES = ['en', 'ar', 'de'] as const
export const LanguageSchema = z.enum(LANGUAGES)
export type Language = z.infer<typeof LanguageSchema>

export const THEMES = ['light', 'dark', 'system'] as const
export const ThemeSchema = z.enum(THEMES)
export type Theme = z.infer<typeof ThemeSchema>

export const isRtl = (lang: Language): boolean => lang === 'ar'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage unavailable (private mode): preference lasts for this tab only */
  }
}

export function getStoredTheme(): Theme {
  const parsed = ThemeSchema.safeParse(read(THEME_KEY))
  return parsed.success ? parsed.data : 'system'
}

export function getStoredLanguage(): Language | null {
  const parsed = LanguageSchema.safeParse(read(LANG_KEY))
  return parsed.success ? parsed.data : null
}

/** English is the default UI language; Arabic and German are opt-in via the switcher. */
export const DEFAULT_LANGUAGE: Language = 'en'

const darkQuery = (): MediaQueryList | null =>
  typeof window === 'undefined' || typeof window.matchMedia !== 'function'
    ? null
    : window.matchMedia('(prefers-color-scheme: dark)')

export function resolveTheme(theme: Theme): 'light' | 'dark' {
  if (theme !== 'system') return theme
  return darkQuery()?.matches ? 'dark' : 'light'
}

function syncThemeColor(resolved: 'light' | 'dark'): void {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#1a1d25' : '#fbf7ee')
}

export function applyTheme(theme: Theme): void {
  write(THEME_KEY, theme)
  const resolved = resolveTheme(theme)
  document.documentElement.dataset.theme = resolved
  syncThemeColor(resolved)
}

/** Re-applies the theme when the OS setting changes while "system" is selected. */
export function watchSystemTheme(getTheme: () => Theme): () => void {
  const query = darkQuery()
  if (!query) return () => undefined
  const onChange = () => {
    if (getTheme() === 'system') {
      const resolved = resolveTheme('system')
      document.documentElement.dataset.theme = resolved
      syncThemeColor(resolved)
    }
  }
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export function applyLanguage(lang: Language): void {
  write(LANG_KEY, lang)
  const root = document.documentElement
  root.lang = lang
  root.dir = isRtl(lang) ? 'rtl' : 'ltr'
}

const SMART_SYMBOLS_KEY = 'mynota.notes.smartSymbols'
const ARROW_FLIP_KEY = 'mynota.notes.arrowFlip'
const STYLUS_ONLY_KEY = 'mynota.notes.stylusOnly'
const SNAP_SHAPES_KEY = 'mynota.notes.snapShapes'
const DEFAULT_PEN_SIZE_KEY = 'mynota.notes.defaultPenSize'
const AUTO_PEN_TOOLBAR_KEY = 'mynota.notes.autoPenToolbar'
const CARD_SYNTAX_KEY = 'mynota.notes.cardSyntax'
const DEFAULT_LOOK_KEY = 'mynota.notes.defaultLook'
const SPELLCHECK_LANG_KEY = 'mynota.notes.spellcheckLang'
const DEFAULT_DENSITY_KEY = 'mynota.notes.defaultDensity'
const REMNOTE_TYPING_KEY = 'mynota.notes.remnoteTyping'
const MATH_SIZE_KEY = 'mynota.notes.mathSize'

export type ArrowFlipPref = 'auto' | 'off'
export const ArrowFlipSchema = z.enum(['auto', 'off'])

export type SpellcheckLangPref = '' | 'en' | 'ar' | 'de'
export const SpellcheckLangSchema = z.enum(['', 'en', 'ar', 'de'])

export type DensityPref = 'compact' | 'normal' | 'relaxed'
export const DensityPrefSchema = z.enum(['compact', 'normal', 'relaxed'])

export type MathSizePref = 'small' | 'normal' | 'large'
export const MathSizePrefSchema = z.enum(['small', 'normal', 'large'])

export interface NotesPreferences {
  smartSymbols: boolean
  arrowFlip: ArrowFlipPref
  stylusOnly: boolean
  snapShapes: boolean
  defaultPenSize: number
  autoPenToolbar: boolean
  cardSyntax: boolean
  defaultLook: string
  spellcheckLang: SpellcheckLangPref
  defaultDensity: DensityPref
  remnoteTyping: boolean
  mathSize: MathSizePref
}

export function getStoredNotesPreferences(): NotesPreferences {
  const rawSmart = read(SMART_SYMBOLS_KEY)
  const rawFlip = read(ARROW_FLIP_KEY)
  const flipParsed = ArrowFlipSchema.safeParse(rawFlip)
  const rawSize = Number(read(DEFAULT_PEN_SIZE_KEY))
  const defaultPenSize = rawSize === 2 || rawSize === 4 || rawSize === 7 ? rawSize : 4
  const rawLook = read(DEFAULT_LOOK_KEY) ?? ''
  const rawSpell = read(SPELLCHECK_LANG_KEY) ?? ''
  const spellParsed = SpellcheckLangSchema.safeParse(rawSpell)
  const densityParsed = DensityPrefSchema.safeParse(read(DEFAULT_DENSITY_KEY))
  const mathSizeParsed = MathSizePrefSchema.safeParse(read(MATH_SIZE_KEY))
  return {
    smartSymbols: rawSmart === 'false' ? false : true,
    arrowFlip: flipParsed.success ? flipParsed.data : 'auto',
    stylusOnly: read(STYLUS_ONLY_KEY) === 'true',
    snapShapes: read(SNAP_SHAPES_KEY) === 'false' ? false : true,
    defaultPenSize,
    autoPenToolbar: read(AUTO_PEN_TOOLBAR_KEY) === 'false' ? false : true,
    cardSyntax: read(CARD_SYNTAX_KEY) === 'false' ? false : true,
    defaultLook: rawLook.slice(0, 40),
    spellcheckLang: spellParsed.success ? spellParsed.data : '',
    defaultDensity: densityParsed.success ? densityParsed.data : 'normal',
    remnoteTyping: read(REMNOTE_TYPING_KEY) === 'true',
    mathSize: mathSizeParsed.success ? mathSizeParsed.data : 'normal',
  }
}

export function saveStoredNotesPreferences(next: Partial<NotesPreferences>): NotesPreferences {
  const cur = getStoredNotesPreferences()
  const spellParsed =
    next.spellcheckLang !== undefined ? SpellcheckLangSchema.safeParse(next.spellcheckLang) : null
  const densityParsed =
    next.defaultDensity !== undefined ? DensityPrefSchema.safeParse(next.defaultDensity) : null
  const mathSizeParsed =
    next.mathSize !== undefined ? MathSizePrefSchema.safeParse(next.mathSize) : null
  const merged: NotesPreferences = {
    smartSymbols: typeof next.smartSymbols === 'boolean' ? next.smartSymbols : cur.smartSymbols,
    arrowFlip: next.arrowFlip === 'off' || next.arrowFlip === 'auto' ? next.arrowFlip : cur.arrowFlip,
    stylusOnly: typeof next.stylusOnly === 'boolean' ? next.stylusOnly : cur.stylusOnly,
    snapShapes: typeof next.snapShapes === 'boolean' ? next.snapShapes : cur.snapShapes,
    defaultPenSize:
      next.defaultPenSize === 2 || next.defaultPenSize === 4 || next.defaultPenSize === 7
        ? next.defaultPenSize
        : cur.defaultPenSize,
    autoPenToolbar:
      typeof next.autoPenToolbar === 'boolean' ? next.autoPenToolbar : cur.autoPenToolbar,
    cardSyntax: typeof next.cardSyntax === 'boolean' ? next.cardSyntax : cur.cardSyntax,
    defaultLook:
      typeof next.defaultLook === 'string' ? next.defaultLook.slice(0, 40) : cur.defaultLook,
    spellcheckLang: spellParsed?.success ? spellParsed.data : cur.spellcheckLang,
    defaultDensity: densityParsed?.success ? densityParsed.data : cur.defaultDensity,
    remnoteTyping: typeof next.remnoteTyping === 'boolean' ? next.remnoteTyping : cur.remnoteTyping,
    mathSize: mathSizeParsed?.success ? mathSizeParsed.data : cur.mathSize,
  }
  write(SMART_SYMBOLS_KEY, String(merged.smartSymbols))
  write(ARROW_FLIP_KEY, merged.arrowFlip)
  write(STYLUS_ONLY_KEY, String(merged.stylusOnly))
  write(SNAP_SHAPES_KEY, String(merged.snapShapes))
  write(DEFAULT_PEN_SIZE_KEY, String(merged.defaultPenSize))
  write(AUTO_PEN_TOOLBAR_KEY, String(merged.autoPenToolbar))
  write(CARD_SYNTAX_KEY, String(merged.cardSyntax))
  write(DEFAULT_LOOK_KEY, merged.defaultLook)
  write(SPELLCHECK_LANG_KEY, merged.spellcheckLang)
  write(DEFAULT_DENSITY_KEY, merged.defaultDensity)
  write(REMNOTE_TYPING_KEY, String(merged.remnoteTyping))
  write(MATH_SIZE_KEY, merged.mathSize)
  return merged
}
