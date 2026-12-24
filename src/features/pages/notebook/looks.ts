import type { ParseKeys } from 'i18next'
import type { NotebookLookSettings, PageRow } from '@/lib/database.types'
import { extractLookFromSettings, sanitizeLookPatch } from './settings'

export interface NotebookLookPreset {
  id: string
  labelKey: ParseKeys
  descKey: ParseKeys
  settings: Omit<Required<NotebookLookSettings>, 'smartSymbols' | 'arrowFlip' | 'density' | 'textSize'>
}

export const NOTEBOOK_LOOKS: readonly NotebookLookPreset[] = [
  {
    id: 'mint-binder',
    labelKey: 'pages.style.looks.mintBinder',
    descKey: 'pages.style.looks.mintBinderDesc',
    settings: {
      paper: 'margin',
      palette: 'mint-teal',
      fontPair: 'pencil',
      rings: 'binder',
      width: 'full',
      titleStyle: 'brush',
      bulletStyle: 'dot',
      border: 'none',
      sketchy: false,
    },
  },
  {
    id: 'cherry-spiral',
    labelKey: 'pages.style.looks.cherrySpiral',
    descKey: 'pages.style.looks.cherrySpiralDesc',
    settings: {
      paper: 'ruled',
      palette: 'cherry',
      fontPair: 'pencil',
      rings: 'spiral',
      width: 'full',
      titleStyle: 'tape',
      bulletStyle: 'heart',
      border: 'none',
      sketchy: false,
    },
  },
  {
    id: 'golden-accounting',
    labelKey: 'pages.style.looks.goldenAccounting',
    descKey: 'pages.style.looks.goldenAccountingDesc',
    settings: {
      paper: 'grid',
      palette: 'golden',
      fontPair: 'pen',
      rings: 'none',
      width: 'full',
      titleStyle: 'ribbon',
      bulletStyle: 'dash',
      border: 'line',
      sketchy: false,
    },
  },
  {
    id: 'lavender-math',
    labelKey: 'pages.style.looks.lavenderMath',
    descKey: 'pages.style.looks.lavenderMathDesc',
    settings: {
      paper: 'grid',
      palette: 'lavender',
      fontPair: 'pen',
      rings: 'none',
      width: 'full',
      titleStyle: 'outline',
      bulletStyle: 'arrow',
      border: 'corners',
      sketchy: false,
    },
  },
  {
    id: 'rose-biology',
    labelKey: 'pages.style.looks.roseBiology',
    descKey: 'pages.style.looks.roseBiologyDesc',
    settings: {
      paper: 'dot',
      palette: 'rose',
      fontPair: 'script',
      rings: 'binder',
      width: 'full',
      titleStyle: 'tape',
      bulletStyle: 'star',
      border: 'none',
      sketchy: false,
    },
  },
  {
    id: 'navy-cornell',
    labelKey: 'pages.style.looks.navyCornell',
    descKey: 'pages.style.looks.navyCornellDesc',
    settings: {
      paper: 'margin',
      palette: 'navy-ink',
      fontPair: 'pen',
      rings: 'none',
      width: 'full',
      titleStyle: 'ribbon',
      bulletStyle: 'check',
      border: 'double',
      sketchy: false,
    },
  },
  {
    id: 'clean-study',
    labelKey: 'pages.style.looks.cleanStudy',
    descKey: 'pages.style.looks.cleanStudyDesc',
    settings: {
      paper: 'blank',
      palette: 'graphite',
      fontPair: 'clean',
      rings: 'none',
      width: 'full',
      titleStyle: 'plain',
      bulletStyle: 'dot',
      border: 'none',
      sketchy: false,
    },
  },
]

const LOOK_KEYS: ReadonlyArray<keyof NotebookLookPreset['settings']> = [
  'paper',
  'palette',
  'fontPair',
  'rings',
  'width',
  'titleStyle',
  'bulletStyle',
  'border',
  'sketchy',
]

export function matchesLook(
  settings: PageRow['settings'] | NotebookLookSettings | null | undefined,
  look: NotebookLookPreset,
): boolean {
  const cur = extractLookFromSettings(settings as PageRow['settings'] | undefined)
  return LOOK_KEYS.every((k) => cur[k] === look.settings[k])
}

/**
 * Finds the deterministic holder row in the map for storing `settings.mapDefaultLook`
 * (earliest created page, preferring leaf pages so folders are never required).
 */
export function findMapDefaultHolderId(pages: Record<string, PageRow>): string | null {
  const rows = Object.values(pages)
  if (!rows.length) return null
  const sorted = [...rows].sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  )
  const firstLeaf = sorted.find((r) => r.kind !== 'folder')
  return firstLeaf?.id ?? sorted[0]?.id ?? null
}

/** Reads the map's saved default look (used when creating new pages), if any. */
export function resolveMapDefaultLook(pages: Record<string, PageRow>): NotebookLookSettings | null {
  const rows = [...Object.values(pages)].sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  )
  for (const r of rows) {
    const raw = r.settings?.mapDefaultLook
    if (raw && typeof raw === 'object') {
      const sanitized = sanitizeLookPatch(raw)
      if (Object.keys(sanitized).length > 0) return sanitized
    }
  }
  return null
}
