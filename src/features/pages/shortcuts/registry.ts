import type { Editor } from '@tiptap/core'
import {
  duplicateCurrentBlock,
  moveCurrentBlock,
  toggleBulletOrderedList,
  toggleCurrentTaskChecked,
} from '../editor/blockCommands'
import {
  FONT_FAMILY_TOKENS,
  FONT_SIZE_STEPS,
  getActiveBlockDir,
  getActiveFontSize,
  physicalToLogicalAlign,
  setActiveFontFamily,
  setActiveFontSize,
  setActiveTextAlign,
  stepFontSize,
} from '../editor/formattingExtensions'
import {
  HIGHLIGHT_SHORTCUT_ORDER,
  TEXT_INK_SHORTCUT_ORDER,
  getLastColorAction,
  setLastHighlight,
  setLastTextColor,
} from './colorPrefs'
import { applySavedFormat, captureFormatAtSelection } from './formatPainter'

export type ShortcutGroup =
  | 'text'
  | 'color'
  | 'size'
  | 'align'
  | 'blocks'
  | 'math'
  | 'navigation'

export interface ShortcutContext {
  openFormatBar?: () => void
  openShortcuts?: () => void
  openLink?: () => void
  openQuickSwitcher?: () => void
  openFind?: () => void
  insertMathInline?: () => void
  insertMathBlock?: () => void
}

export interface ShortcutDefinition {
  id: string
  labelKey: string
  group: ShortcutGroup
  defaults: {
    win: string
    mac: string
  }
  /** Optional extra keywords in EN/AR/DE so the Format Command Bar finds every action across languages. */
  keywords?: string[]
  /** If false, omitted from the Format Command Bar (e.g. window-level navigation). */
  inCommandBar?: boolean
  /** Preview swatch CSS for color/highlight commands inside the command bar. */
  swatch?: { kind: 'text' | 'highlight'; css: string }
  when?: (editor: Editor) => boolean
  run: (editor: Editor, ctx?: ShortcutContext) => unknown
}

/**
 * Overrides map stored in `localStorage` (`mynota.notes.shortcutOverrides`).
 * Value is a normalized binding string (e.g. `"Mod+Shift+E"`), or `""` when explicitly disabled.
 */
export type ShortcutOverrides = Record<string, string>

const OVERRIDES_KEY = 'mynota.notes.shortcutOverrides'
const RECENT_COMMANDS_KEY = 'mynota.notes.recentCommands'
const MAX_RECENT_COMMANDS = 8

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  'text',
  'color',
  'size',
  'align',
  'blocks',
  'math',
  'navigation',
]

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '')
}

/**
 * Maps physical `KeyboardEvent.code` values to canonical key tokens so shortcuts
 * work identically on US, Arabic, German (QWERTZ), and macOS Option layouts.
 */
const CODE_TO_KEY: Record<string, string> = {
  Digit0: '0',
  Digit1: '1',
  Digit2: '2',
  Digit3: '3',
  Digit4: '4',
  Digit5: '5',
  Digit6: '6',
  Digit7: '7',
  Digit8: '8',
  Digit9: '9',
  Period: '.',
  Comma: ',',
  Slash: '/',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Space: 'Space',
  Escape: 'Escape',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
}

const KEY_TO_CODES: Record<string, string[]> = {
  '0': ['Digit0'],
  '1': ['Digit1'],
  '2': ['Digit2'],
  '3': ['Digit3'],
  '4': ['Digit4'],
  '5': ['Digit5'],
  '6': ['Digit6'],
  '7': ['Digit7'],
  '8': ['Digit8'],
  '9': ['Digit9'],
  '.': ['Period'],
  ',': ['Comma'],
  '/': ['Slash'],
  '\\': ['Backslash'],
  '-': ['Minus'],
  '=': ['Equal'],
  '[': ['BracketLeft'],
  ']': ['BracketRight'],
  ';': ['Semicolon'],
  "'": ['Quote'],
  '`': ['Backquote'],
  Enter: ['Enter', 'NumpadEnter'],
  Space: ['Space'],
  Escape: ['Escape'],
  Tab: ['Tab'],
  Backspace: ['Backspace'],
  Delete: ['Delete'],
  ArrowUp: ['ArrowUp'],
  ArrowDown: ['ArrowDown'],
  ArrowLeft: ['ArrowLeft'],
  ArrowRight: ['ArrowRight'],
}

export interface ParsedBinding {
  mod: boolean
  alt: boolean
  shift: boolean
  key: string
}

export function normalizeKeyToken(raw: string): string {
  const k = raw.trim()
  if (!k) return ''
  const lower = k.toLowerCase()
  if (lower === 'arrowup' || lower === 'up') return 'ArrowUp'
  if (lower === 'arrowdown' || lower === 'down') return 'ArrowDown'
  if (lower === 'arrowleft' || lower === 'left') return 'ArrowLeft'
  if (lower === 'arrowright' || lower === 'right') return 'ArrowRight'
  if (lower === 'enter' || lower === 'return') return 'Enter'
  if (lower === 'esc' || lower === 'escape') return 'Escape'
  if (lower === 'space' || k === ' ') return 'Space'
  if (lower === 'tab') return 'Tab'
  if (lower === 'backspace') return 'Backspace'
  if (lower === 'delete' || lower === 'del') return 'Delete'
  if (/^f([1-9]|1[0-2])$/i.test(k)) return k.toUpperCase()
  if (k.length === 1) return k.toUpperCase()
  return k
}

export function parseBinding(binding: string | null | undefined): ParsedBinding | null {
  if (!binding || !binding.trim()) return null
  const parts = binding
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length === 0) return null
  let mod = false
  let alt = false
  let shift = false
  let key = ''
  for (const part of parts) {
    const low = part.toLowerCase()
    if (low === 'mod' || low === 'ctrl' || low === 'cmd' || low === 'meta') {
      mod = true
    } else if (low === 'alt' || low === 'opt' || low === 'option') {
      alt = true
    } else if (low === 'shift') {
      shift = true
    } else {
      key = normalizeKeyToken(part)
    }
  }
  if (!key) return null
  return { mod, alt, shift, key }
}

export function normalizeBinding(binding: string | null | undefined): string {
  const parsed = parseBinding(binding)
  if (!parsed) return ''
  const out: string[] = []
  if (parsed.mod) out.push('Mod')
  if (parsed.alt) out.push('Alt')
  if (parsed.shift) out.push('Shift')
  out.push(parsed.key)
  return out.join('+')
}

/** Converts a physical KeyboardEvent into a layout-independent canonical key token using `event.code`. */
export function codeToCanonicalKey(code: string, fallbackKey = ''): string {
  if (code && code.startsWith('Key') && code.length === 4) {
    return code.slice(3).toUpperCase()
  }
  if (code && CODE_TO_KEY[code]) {
    return CODE_TO_KEY[code]
  }
  if (code && /^F([1-9]|1[0-2])$/.test(code)) {
    return code
  }
  return normalizeKeyToken(fallbackKey)
}

export function bindingFromKeyboardEvent(e: {
  code: string
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}): string | null {
  if (['Control', 'Meta', 'Alt', 'Shift'].includes(e.key)) return null
  const key = codeToCanonicalKey(e.code, e.key)
  if (!key) return null
  const out: string[] = []
  if (e.ctrlKey || e.metaKey) out.push('Mod')
  if (e.altKey) out.push('Alt')
  if (e.shiftKey) out.push('Shift')
  out.push(key)
  return out.join('+')
}

/**
 * Matches a keyboard event against a binding string using `event.code` (layout-independent)
 * so Arabic, German, and macOS Option+digit keys all trigger reliably.
 */
export function matchesBindingEvent(
  e: {
    code: string
    key: string
    ctrlKey: boolean
    metaKey: boolean
    altKey: boolean
    shiftKey: boolean
  },
  binding: string | null | undefined,
  mac = isMacPlatform(),
): boolean {
  const parsed = parseBinding(binding)
  if (!parsed) return false
  const modPressed = mac ? e.metaKey : e.ctrlKey
  const wrongModPressed = mac ? e.ctrlKey : e.metaKey
  if (parsed.mod !== modPressed) return false
  if (wrongModPressed && !parsed.mod) return false
  if (parsed.alt !== e.altKey) return false
  if (parsed.shift !== e.shiftKey) return false

  const expected = parsed.key
  if (e.code) {
    if (/^[A-Z]$/.test(expected)) {
      return e.code === `Key${expected}`
    }
    const allowedCodes = KEY_TO_CODES[expected]
    if (allowedCodes) {
      return allowedCodes.includes(e.code)
    }
    if (/^F([1-9]|1[0-2])$/.test(expected)) {
      return e.code === expected
    }
  }
  // Fallback when synthetic events omit `code`
  return normalizeKeyToken(e.key) === expected
}

/** Formats a binding string for display: Mac glyphs (`⌘ ⌥ ⇧`) on macOS, readable words on Windows/Linux. */
export function formatBinding(binding: string | null | undefined, mac = isMacPlatform()): string {
  const parsed = parseBinding(binding)
  if (!parsed) return ''
  const keyLabel =
    parsed.key === 'ArrowUp'
      ? '↑'
      : parsed.key === 'ArrowDown'
        ? '↓'
        : parsed.key === 'ArrowLeft'
          ? '←'
          : parsed.key === 'ArrowRight'
            ? '→'
            : parsed.key === 'Backslash'
              ? '\\'
              : parsed.key
  if (mac) {
    const mods = `${parsed.mod ? '⌘' : ''}${parsed.alt ? '⌥' : ''}${parsed.shift ? '⇧' : ''}`
    return `${mods}${keyLabel}`
  }
  const parts: string[] = []
  if (parsed.mod) parts.push('Ctrl')
  if (parsed.alt) parts.push('Alt')
  if (parsed.shift) parts.push('Shift')
  parts.push(keyLabel)
  return parts.join('+')
}

function toggleTextColor(editor: Editor, ink: string): boolean {
  if (ink === 'default') {
    setLastTextColor('default')
    return editor.chain().focus().unsetMark('textColor').run()
  }
  const current = editor.getAttributes('textColor').ink as string | undefined
  if (current === ink) {
    return editor.chain().focus().unsetMark('textColor').run()
  }
  setLastTextColor(ink)
  return editor.chain().focus().setMark('textColor', { ink }).run()
}

function toggleHighlightColor(editor: Editor, color: string): boolean {
  if (color === 'none') {
    return editor.chain().focus().unsetMark('highlight').run()
  }
  const current = editor.getAttributes('highlight')
  if (editor.isActive('highlight') && current.color === color) {
    return editor.chain().focus().unsetMark('highlight').run()
  }
  const style = (current.style as 'marker' | 'underline' | 'wavy' | 'box' | undefined) ?? 'marker'
  setLastHighlight(color, style)
  return editor.chain().focus().setMark('highlight', { color, style }).run()
}

const TEXT_INK_LABELS: Record<string, { labelKey: string; kw: string[]; css: string }> = {
  'ink-red': { labelKey: 'pages.format.inkRed', kw: ['red', 'ink', 'أحمر', 'rot'], css: 'var(--ink-red)' },
  'ink-blue': { labelKey: 'pages.format.inkBlue', kw: ['blue', 'ink', 'أزرق', 'blau'], css: 'var(--ink-blue)' },
  'ink-green': { labelKey: 'pages.format.inkGreen', kw: ['green', 'ink', 'أخضر', 'grün', 'gruen'], css: 'var(--ink-green)' },
  'ink-purple': { labelKey: 'pages.format.inkPurple', kw: ['purple', 'violet', 'بنفسجي', 'lila'], css: 'var(--ink-purple)' },
  'ink-teal': { labelKey: 'pages.format.inkTeal', kw: ['teal', 'cyan', 'فيروزي', 'türkis', 'turkis'], css: 'var(--ink-teal)' },
  'ink-orange': { labelKey: 'pages.format.inkOrange', kw: ['orange', 'برتقالي'], css: 'var(--ink-orange)' },
  'ink-grey': { labelKey: 'pages.format.inkGrey', kw: ['grey', 'gray', 'muted', 'رمادي', 'grau'], css: 'var(--ink-grey)' },
  'ink-accent': { labelKey: 'pages.format.inkAccent', kw: ['accent', 'theme', 'brand', 'مميز', 'akzent'], css: 'var(--nb-a, #0f766e)' },
}

const HL_LABELS: Record<string, { labelKey: string; kw: string[]; css: string }> = {
  yellow: { labelKey: 'pages.format.hlYellow', kw: ['highlight', 'yellow', 'تظليل', 'أصفر', 'gelb', 'markieren'], css: 'var(--ch-yellow)' },
  coral: { labelKey: 'pages.format.hlCoral', kw: ['highlight', 'coral', 'red', 'تظليل', 'مرجاني', 'أحمر', 'koralle', 'rot'], css: 'var(--ch-coral)' },
  sky: { labelKey: 'pages.format.hlSky', kw: ['highlight', 'sky', 'blue', 'تظليل', 'سماوي', 'أزرق', 'blau', 'himmel'], css: 'var(--ch-sky)' },
  mint: { labelKey: 'pages.format.hlMint', kw: ['highlight', 'mint', 'green', 'تظليل', 'نعناعي', 'أخضر', 'grün', 'minze'], css: 'var(--ch-mint)' },
  lavender: { labelKey: 'pages.format.hlLavender', kw: ['highlight', 'lavender', 'purple', 'تظليل', 'بنفسجي', 'lila', 'lavendel'], css: 'var(--ch-lavender)' },
  pink: { labelKey: 'pages.format.hlPink', kw: ['highlight', 'pink', 'تظليل', 'وردي', 'rosa', 'markieren'], css: 'var(--ch-pink)' },
  orange: { labelKey: 'pages.format.hlOrange', kw: ['highlight', 'orange', 'تظليل', 'برتقالي', 'markieren'], css: 'var(--ch-orange)' },
  lime: { labelKey: 'pages.format.hlLime', kw: ['highlight', 'lime', 'green', 'تظليل', 'ليموني', 'limette'], css: 'var(--ch-lime)' },
}

const COLOR_COMMANDS: ShortcutDefinition[] = [
  ...TEXT_INK_SHORTCUT_ORDER.flatMap((ink, idx) => {
    const meta = TEXT_INK_LABELS[ink]
    if (!meta) return []
    return [
      {
        id: `color.text.${idx + 1}`,
        labelKey: meta.labelKey,
        group: 'color' as const,
        defaults: { win: `Alt+${idx + 1}`, mac: `Alt+${idx + 1}` },
        keywords: ['color', 'colour', 'text', 'لون', 'farbe', ...meta.kw],
        swatch: { kind: 'text' as const, css: meta.css },
        run: (editor: Editor) => toggleTextColor(editor, ink),
      },
    ]
  }),
  {
    id: 'color.text.default',
    labelKey: 'pages.format.inkDefault',
    group: 'color',
    defaults: { win: 'Alt+0', mac: 'Alt+0' },
    keywords: ['color', 'default', 'reset', 'لون', 'افتراضي', 'standard', 'farbe'],
    run: (editor) => toggleTextColor(editor, 'default'),
  },
  ...HIGHLIGHT_SHORTCUT_ORDER.flatMap((hl, idx) => {
    const meta = HL_LABELS[hl]
    if (!meta) return []
    return [
      {
        id: `color.hl.${idx + 1}`,
        labelKey: meta.labelKey,
        group: 'color' as const,
        defaults: { win: `Alt+Shift+${idx + 1}`, mac: `Alt+Shift+${idx + 1}` },
        keywords: ['marker', ...meta.kw],
        swatch: { kind: 'highlight' as const, css: meta.css },
        run: (editor: Editor) => toggleHighlightColor(editor, hl),
      },
    ]
  }),
  {
    id: 'color.hl.none',
    labelKey: 'pages.format.hlNone',
    group: 'color',
    defaults: { win: 'Alt+Shift+0', mac: 'Alt+Shift+0' },
    keywords: ['highlight', 'remove', 'clear', 'إزالة', 'تظليل', 'entfernen', 'markierung'],
    run: (editor) => toggleHighlightColor(editor, 'none'),
  },
  {
    id: 'color.repeatLast',
    labelKey: 'pages.format.repeatLastColor',
    group: 'color',
    defaults: { win: 'Mod+Shift+H', mac: 'Mod+Shift+H' },
    keywords: ['repeat', 'last', 'color', 'highlight', 'تكرار', 'آخر', 'wiederholen', 'farbe'],
    run: (editor) => {
      const last = getLastColorAction()
      if (last.kind === 'text') return toggleTextColor(editor, last.value)
      const style = last.style ?? 'marker'
      return editor.chain().focus().setMark('highlight', { color: last.value, style }).run()
    },
  },
]

const FONT_COMMANDS: ShortcutDefinition[] = FONT_FAMILY_TOKENS.map((family) => ({
  id: `font.${family}`,
  labelKey: `pages.format.font_${family}`,
  group: 'text' as const,
  defaults: { win: '', mac: '' },
  keywords: ['font', 'typeface', 'خط', 'schrift', family],
  run: (editor: Editor) => setActiveFontFamily(editor, family),
}))

const EXPLICIT_SIZE_COMMANDS: ShortcutDefinition[] = FONT_SIZE_STEPS.map((size) => ({
  id: `size.set.${size}`,
  labelKey: `pages.format.size_${size}`,
  group: 'size' as const,
  defaults: { win: '', mac: '' },
  keywords: ['size', 'text size', 'font size', 'حجم', 'größe', 'groesse', size],
  run: (editor: Editor) => setActiveFontSize(editor, size),
}))

/**
 * Single authoritative registry for all MyNota Pages shortcuts and Format Command Bar commands.
 */
export const SHORTCUT_REGISTRY: readonly ShortcutDefinition[] = [
  // Text formatting
  {
    id: 'text.bold',
    labelKey: 'pages.editor.bold',
    group: 'text',
    defaults: { win: 'Mod+B', mac: 'Mod+B' },
    keywords: ['bold', 'strong', 'عريض', 'غامق', 'fett'],
    run: (editor) => editor.chain().focus().toggleBold().run(),
  },
  {
    id: 'text.italic',
    labelKey: 'pages.editor.italic',
    group: 'text',
    defaults: { win: 'Mod+I', mac: 'Mod+I' },
    keywords: ['italic', 'em', 'مائل', 'kursiv'],
    run: (editor) => editor.chain().focus().toggleItalic().run(),
  },
  {
    id: 'text.underline',
    labelKey: 'pages.editor.underline',
    group: 'text',
    defaults: { win: 'Mod+U', mac: 'Mod+U' },
    keywords: ['underline', 'تسطير', 'unterstrichen'],
    run: (editor) => editor.chain().focus().toggleUnderline().run(),
  },
  {
    id: 'text.strike',
    labelKey: 'pages.editor.strike',
    group: 'text',
    defaults: { win: 'Mod+Shift+X', mac: 'Mod+Shift+X' },
    keywords: ['strike', 'strikethrough', 'شطب', 'يتوسطه خط', 'durchgestrichen'],
    run: (editor) => editor.chain().focus().toggleStrike().run(),
  },
  {
    id: 'text.code',
    labelKey: 'pages.editor.inlineCode',
    group: 'text',
    defaults: { win: 'Mod+E', mac: 'Mod+E' },
    keywords: ['code', 'inline code', 'mono', 'كود', 'شفرة'],
    run: (editor) => editor.chain().focus().toggleCode().run(),
  },
  {
    id: 'text.subscript',
    labelKey: 'pages.editor.subscript',
    group: 'text',
    defaults: { win: 'Mod+,', mac: 'Mod+,' },
    keywords: ['subscript', 'sub', 'منخفض', 'tiefgestellt'],
    run: (editor) => editor.chain().focus().toggleSubscript().run(),
  },
  {
    id: 'text.superscript',
    labelKey: 'pages.editor.superscript',
    group: 'text',
    defaults: { win: 'Mod+.', mac: 'Mod+.' },
    keywords: ['superscript', 'sup', 'مرتفع', 'hochgestellt'],
    run: (editor) => editor.chain().focus().toggleSuperscript().run(),
  },
  {
    id: 'text.clearFormatting',
    labelKey: 'pages.editor.clearFormatting',
    group: 'text',
    defaults: { win: 'Mod+\\', mac: 'Mod+\\' },
    keywords: ['clear', 'reset', 'plain', 'مسح التنسيق', 'formatierung entfernen'],
    run: (editor) => editor.chain().focus().unsetAllMarks().run(),
  },
  {
    id: 'text.link',
    labelKey: 'pages.editor.link',
    group: 'text',
    defaults: { win: 'Mod+Shift+K', mac: 'Mod+Shift+K' },
    keywords: ['link', 'url', 'رابط'],
    run: (_editor, ctx) => {
      ctx?.openLink?.()
      return true
    },
  },
  {
    id: 'text.copyFormat',
    labelKey: 'pages.format.copyFormat',
    group: 'text',
    defaults: { win: 'Mod+Alt+C', mac: 'Mod+Alt+C' },
    keywords: ['painter', 'copy style', 'copy format', 'نسخ التنسيق', 'format kopieren'],
    run: (editor) => {
      captureFormatAtSelection(editor)
      return true
    },
  },
  {
    id: 'text.pasteFormat',
    labelKey: 'pages.format.pasteFormat',
    group: 'text',
    defaults: { win: 'Mod+Alt+V', mac: 'Mod+Alt+V' },
    keywords: ['painter', 'paste style', 'paste format', 'لصق التنسيق', 'format einfügen'],
    run: (editor) => applySavedFormat(editor),
  },
  ...FONT_COMMANDS,

  // Colours & highlights
  ...COLOR_COMMANDS,

  // Text size
  {
    id: 'size.up',
    labelKey: 'pages.format.sizeUp',
    group: 'size',
    defaults: { win: 'Mod+Shift+.', mac: 'Mod+Shift+.' },
    keywords: ['bigger', 'larger', 'grow', 'size', 'أكبر', 'تكبير', 'größer', 'grosser'],
    run: (editor) => setActiveFontSize(editor, stepFontSize(getActiveFontSize(editor), 1)),
  },
  {
    id: 'size.down',
    labelKey: 'pages.format.sizeDown',
    group: 'size',
    defaults: { win: 'Mod+Shift+,', mac: 'Mod+Shift+,' },
    keywords: ['smaller', 'shrink', 'size', 'أصغر', 'تصغير', 'kleiner'],
    run: (editor) => setActiveFontSize(editor, stepFontSize(getActiveFontSize(editor), -1)),
  },
  {
    id: 'size.reset',
    labelKey: 'pages.format.sizeReset',
    group: 'size',
    defaults: { win: 'Mod+Shift+0', mac: 'Mod+Shift+0' },
    keywords: ['size', 'reset', 'normal', 'حجم عادي', 'größe zurücksetzen'],
    run: (editor) => setActiveFontSize(editor, 'm'),
  },
  ...EXPLICIT_SIZE_COMMANDS,

  // Alignment (physical shortcut semantics -> stored as logical start/end)
  {
    id: 'align.left',
    labelKey: 'pages.format.alignLeft',
    group: 'align',
    defaults: { win: 'Mod+Shift+L', mac: 'Mod+Shift+L' },
    keywords: ['align', 'left', 'محاذاة', 'يسار', 'links', 'ausrichten'],
    run: (editor) => setActiveTextAlign(editor, physicalToLogicalAlign('left', getActiveBlockDir(editor))),
  },
  {
    id: 'align.center',
    labelKey: 'pages.format.alignCenter',
    group: 'align',
    defaults: { win: 'Mod+Shift+E', mac: 'Mod+Shift+E' },
    keywords: ['align', 'center', 'centre', 'محاذاة', 'وسط', 'توسيط', 'zentriert', 'mitte'],
    run: (editor) => setActiveTextAlign(editor, 'center'),
  },
  {
    id: 'align.right',
    labelKey: 'pages.format.alignRight',
    group: 'align',
    defaults: { win: 'Mod+Shift+R', mac: 'Mod+Shift+R' },
    keywords: ['align', 'right', 'محاذاة', 'يمين', 'rechts', 'ausrichten'],
    run: (editor) => setActiveTextAlign(editor, physicalToLogicalAlign('right', getActiveBlockDir(editor))),
  },
  {
    id: 'align.justify',
    labelKey: 'pages.format.alignJustify',
    group: 'align',
    defaults: { win: 'Mod+Shift+J', mac: 'Mod+Shift+J' },
    keywords: ['align', 'justify', 'ضبط', 'محاذاة', 'blocksatz'],
    run: (editor) => setActiveTextAlign(editor, 'justify'),
  },

  // Blocks & lists
  {
    id: 'block.normal',
    labelKey: 'pages.slash.text',
    group: 'blocks',
    defaults: { win: 'Mod+Alt+0', mac: 'Mod+Alt+0' },
    keywords: ['normal', 'paragraph', 'text', 'فقرة', 'نص عادي', 'absatz'],
    run: (editor) => editor.chain().focus().setParagraph().run(),
  },
  {
    id: 'block.h1',
    labelKey: 'pages.slash.h1',
    group: 'blocks',
    defaults: { win: 'Mod+Alt+1', mac: 'Mod+Alt+1' },
    keywords: ['heading', 'h1', 'title', 'عنوان 1', 'überschrift 1'],
    run: (editor) => editor.chain().focus().setHeading({ level: 1 }).run(),
  },
  {
    id: 'block.h2',
    labelKey: 'pages.slash.h2',
    group: 'blocks',
    defaults: { win: 'Mod+Alt+2', mac: 'Mod+Alt+2' },
    keywords: ['heading', 'h2', 'عنوان 2', 'überschrift 2'],
    run: (editor) => editor.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    id: 'block.h3',
    labelKey: 'pages.slash.h3',
    group: 'blocks',
    defaults: { win: 'Mod+Alt+3', mac: 'Mod+Alt+3' },
    keywords: ['heading', 'h3', 'عنوان 3', 'überschrift 3'],
    run: (editor) => editor.chain().focus().setHeading({ level: 3 }).run(),
  },
  {
    id: 'block.h4',
    labelKey: 'pages.slash.h4',
    group: 'blocks',
    defaults: { win: 'Mod+Alt+4', mac: 'Mod+Alt+4' },
    keywords: ['heading', 'h4', 'عنوان 4', 'überschrift 4'],
    run: (editor) => editor.chain().focus().setHeading({ level: 4 }).run(),
  },
  {
    id: 'block.bulletList',
    labelKey: 'pages.slash.bullet',
    group: 'blocks',
    defaults: { win: '', mac: '' },
    keywords: ['bullet', 'list', 'قائمة', 'نقطية', 'aufzählung'],
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'block.orderedList',
    labelKey: 'pages.slash.ordered',
    group: 'blocks',
    defaults: { win: '', mac: '' },
    keywords: ['numbered', 'ordered', 'list', 'قائمة مرقمة', 'nummeriert'],
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'block.toggleListType',
    labelKey: 'pages.format.toggleListType',
    group: 'blocks',
    defaults: { win: 'Mod+Alt+L', mac: 'Mod+Alt+L' },
    keywords: ['list', 'bullet', 'numbered', 'switch', 'تبديل القائمة', 'liste wechseln'],
    run: (editor) => toggleBulletOrderedList(editor),
  },
  {
    id: 'block.taskList',
    labelKey: 'pages.slash.todo',
    group: 'blocks',
    defaults: { win: '', mac: '' },
    keywords: ['todo', 'task', 'checkbox', 'مهمة', 'مهام', 'aufgabe'],
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'block.toggleTask',
    labelKey: 'pages.shortcuts.toggleTask',
    group: 'blocks',
    defaults: { win: 'Mod+Enter', mac: 'Mod+Enter' },
    keywords: ['check', 'done', 'todo', 'task', 'إنجاز', 'erledigt'],
    run: (editor) => toggleCurrentTaskChecked(editor),
  },
  {
    id: 'block.moveUp',
    labelKey: 'pages.shortcuts.moveBlockUp',
    group: 'blocks',
    defaults: { win: 'Alt+ArrowUp', mac: 'Alt+ArrowUp' },
    keywords: ['move', 'up', 'تحريك لأعلى', 'nach oben'],
    run: (editor) => moveCurrentBlock(editor, 'up'),
  },
  {
    id: 'block.moveDown',
    labelKey: 'pages.shortcuts.moveBlockDown',
    group: 'blocks',
    defaults: { win: 'Alt+ArrowDown', mac: 'Alt+ArrowDown' },
    keywords: ['move', 'down', 'تحريك لأسفل', 'nach unten'],
    run: (editor) => moveCurrentBlock(editor, 'down'),
  },
  {
    id: 'block.duplicate',
    labelKey: 'pages.ann.duplicate',
    group: 'blocks',
    defaults: { win: 'Mod+D', mac: 'Mod+D' },
    keywords: ['duplicate', 'clone', 'copy block', 'تكرار', 'duplizieren'],
    run: (editor) => duplicateCurrentBlock(editor),
  },

  // Math
  {
    id: 'math.inline',
    labelKey: 'pages.math.inlineTitle',
    group: 'math',
    defaults: { win: 'Alt+M', mac: 'Alt+M' },
    keywords: ['math', 'formula', 'equation', 'latex', 'معادلة', 'رياضيات', 'formel'],
    run: (_editor, ctx) => {
      if (ctx?.insertMathInline) {
        ctx.insertMathInline()
        return true
      }
      return false
    },
  },
  {
    id: 'math.block',
    labelKey: 'pages.math.blockTitle',
    group: 'math',
    defaults: { win: 'Alt+Shift+M', mac: 'Alt+Shift+M' },
    keywords: ['math', 'block', 'equation', 'display', 'معادلة مستقلة', 'formelblock'],
    run: (_editor, ctx) => {
      if (ctx?.insertMathBlock) {
        ctx.insertMathBlock()
        return true
      }
      return false
    },
  },

  // Navigation & help
  {
    id: 'nav.formatBar',
    labelKey: 'pages.format.commandBar',
    group: 'navigation',
    defaults: { win: 'Mod+/', mac: 'Mod+/' },
    inCommandBar: false,
    run: (_editor, ctx) => {
      ctx?.openFormatBar?.()
      return true
    },
  },
  {
    id: 'nav.shortcuts',
    labelKey: 'pages.shortcuts.title',
    group: 'navigation',
    defaults: { win: 'Mod+Alt+Shift+H', mac: 'Mod+Alt+Shift+H' },
    inCommandBar: false,
    run: (_editor, ctx) => {
      ctx?.openShortcuts?.()
      return true
    },
  },
  {
    id: 'nav.quickSwitcher',
    labelKey: 'pages.quickSwitcher.title',
    group: 'navigation',
    defaults: { win: 'Mod+Alt+P', mac: 'Mod+Alt+P' },
    inCommandBar: false,
    run: (_editor, ctx) => {
      ctx?.openQuickSwitcher?.()
      return true
    },
  },
  {
    id: 'nav.find',
    labelKey: 'pages.find.label',
    group: 'navigation',
    defaults: { win: 'Mod+F', mac: 'Mod+F' },
    inCommandBar: false,
    run: (_editor, ctx) => {
      ctx?.openFind?.()
      return true
    },
  },
]

const BY_ID = new Map<string, ShortcutDefinition>(SHORTCUT_REGISTRY.map((def) => [def.id, def]))

export function getShortcutDef(id: string): ShortcutDefinition | undefined {
  return BY_ID.get(id)
}

export function getEffectiveBinding(
  id: string,
  overrides: ShortcutOverrides = {},
  mac = isMacPlatform(),
): string {
  if (Object.prototype.hasOwnProperty.call(overrides, id)) {
    return overrides[id] ?? ''
  }
  const def = BY_ID.get(id)
  if (!def) return ''
  return mac ? def.defaults.mac : def.defaults.win
}

export function getFormattedShortcut(
  id: string,
  overrides: ShortcutOverrides = loadShortcutOverrides(),
  mac = isMacPlatform(),
): string {
  const b = getEffectiveBinding(id, overrides, mac)
  return formatBinding(b, mac)
}

/** Browser/OS reserved key combinations that may be intercepted or conflict. */
const BROWSER_RESERVED = new Set([
  'Mod+T',
  'Mod+W',
  'Mod+N',
  'Mod+Q',
  'Mod+R',
  'Mod+L',
  'Mod+Shift+T',
  'Mod+Shift+N',
  'Mod+Shift+W',
  'Mod+Tab',
  'Alt+F4',
  'Alt+Tab',
])

const SOFT_BROWSER_WARNINGS = new Set(['Mod+D', 'Mod+Shift+K', 'Mod+Shift+L'])

export function getBrowserReservedWarning(binding: string | null | undefined): 'hard' | 'soft' | null {
  const norm = normalizeBinding(binding)
  if (!norm) return null
  if (BROWSER_RESERVED.has(norm)) return 'hard'
  if (SOFT_BROWSER_WARNINGS.has(norm)) return 'soft'
  return null
}

/** Returns map of normalized binding -> list of command IDs sharing that binding. */
export function detectShortcutConflicts(
  overrides: ShortcutOverrides,
  mac = isMacPlatform(),
): Map<string, string[]> {
  const buckets = new Map<string, string[]>()
  for (const def of SHORTCUT_REGISTRY) {
    const b = normalizeBinding(getEffectiveBinding(def.id, overrides, mac))
    if (!b) continue
    const list = buckets.get(b) ?? []
    list.push(def.id)
    buckets.set(b, list)
  }
  const conflicts = new Map<string, string[]>()
  for (const [b, ids] of buckets.entries()) {
    if (ids.length > 1) conflicts.set(b, ids)
  }
  return conflicts
}

export function loadShortcutOverrides(): ShortcutOverrides {
  try {
    if (typeof localStorage === 'undefined') return {}
    const raw = localStorage.getItem(OVERRIDES_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: ShortcutOverrides = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && BY_ID.has(k)) {
        out[k] = v === '' ? '' : normalizeBinding(v)
      }
    }
    return out
  } catch {
    return {}
  }
}

export function saveShortcutOverrides(overrides: ShortcutOverrides): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(overrides))
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mynota:shortcuts-changed', { detail: overrides }))
  }
}

export function resetShortcutOverrides(): void {
  saveShortcutOverrides({})
}

export function exportShortcutOverridesJson(overrides: ShortcutOverrides): string {
  return JSON.stringify({ version: 1, overrides }, null, 2)
}

export function importShortcutOverridesJson(raw: string): ShortcutOverrides | null {
  try {
    const parsed = JSON.parse(raw) as { version?: number; overrides?: unknown }
    const obj =
      parsed && typeof parsed === 'object' && parsed.overrides && typeof parsed.overrides === 'object'
        ? parsed.overrides
        : parsed
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
    const clean: ShortcutOverrides = {}
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (BY_ID.has(k) && typeof v === 'string') {
        clean[k] = v === '' ? '' : normalizeBinding(v)
      }
    }
    return clean
  } catch {
    return null
  }
}

export function getRecentCommandIds(): string[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(RECENT_COMMANDS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string').slice(0, MAX_RECENT_COMMANDS) : []
  } catch {
    return []
  }
}

export function pushRecentCommandId(id: string): void {
  try {
    if (typeof localStorage === 'undefined') return
    const next = [id, ...getRecentCommandIds().filter((x) => x !== id)].slice(0, MAX_RECENT_COMMANDS)
    localStorage.setItem(RECENT_COMMANDS_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
}

/** Generates a printable Markdown cheat sheet directly from the live registry & overrides. */
export function generateShortcutsMarkdown(
  t: (key: string) => string,
  overrides: ShortcutOverrides = loadShortcutOverrides(),
  mac = isMacPlatform(),
): string {
  const lines: string[] = [`# ${t('pages.shortcuts.title')}`, '']
  for (const group of SHORTCUT_GROUPS) {
    const items = SHORTCUT_REGISTRY.filter(
      (def) => def.group === group && getEffectiveBinding(def.id, overrides, mac),
    )
    if (items.length === 0) continue
    lines.push(`## ${t(`pages.shortcuts.group_${group}`)}`, '')
    lines.push('| Action | Shortcut |', '| --- | --- |')
    for (const def of items) {
      const label = t(def.labelKey)
      const keys = formatBinding(getEffectiveBinding(def.id, overrides, mac), mac)
      lines.push(`| ${label} | \`${keys}\` |`)
    }
    lines.push('')
  }
  return lines.join('\n')
}
