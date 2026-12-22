import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const PAGES_ROOT = resolve(process.cwd(), 'src/features/pages')

function collectFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) out.push(...collectFiles(full))
    else if (/\.(ts|tsx|css)$/.test(entry)) out.push(full)
  }
  return out
}

/**
 * Explicit allow-list of files permitted to use `position: fixed` / `position: sticky`
 * (or Tailwind `fixed` / `sticky` utilities). Any new floating/sticky toolbar must either
 * be positioned inside its own workspace area via PortalPopover/relative layout or be
 * consciously added here with a documented reason.
 */
const POSITION_ALLOW_LIST: Record<string, string> = {
  'components/PortalPopover.tsx': 'Global collision-aware portal popover (body-mounted)',
  'editor/MobileAccessoryBar.tsx': 'Mobile virtual keyboard accessory strip',
  'editor/SlashMenu.tsx': 'Cursor-anchored slash command popup',
  'editor/TablePickerPopover.tsx': 'Full-screen backdrop for table picker dialog',
  'editor/TableToolbar.tsx': 'Sticky table action strip inside table scroll area',
  'editor/MathNodes.tsx': 'Backdrop and sticky live KaTeX preview inside equation dialog',
  'editor/SymbolPalette.tsx': 'Backdrop for symbol palette popover',
  'editor/PageEditor.tsx': 'Click-away backdrop for block handle menu',
  'annotations/AnnotationOverlay.tsx': 'Sticky annotation hint/selection pill inside sheet',
  'annotations/AnnotationsPanel.tsx': 'Slide-over annotations drawer and backdrop',
  'notebook/StylePanel.tsx': 'Slide-over notebook style drawer and backdrop',
  'notebook/notebook.css': 'Sticky table header/first column cells inside table wrapper',
  'PagesView.tsx': 'Mobile sidebar drawer scrim',
  'PageSheet.tsx': 'Sticky zoom pill and contained pen toolbar inside desk viewport',
}

const RAW_Z_CLASS_RE = /\bz-(?:10|20|30|40|50)\b|\bz-\[\d+\]/
const RAW_Z_CSS_RE = /z-index\s*:\s*\d+/
const CSS_POS_RE = /position\s*:\s*(?:fixed|sticky)\b/
const TW_POS_RE = /(?:className|cn)\([^)]*(?<![-\w])(?:fixed|sticky)(?![-\w])|className=["'][^"']*(?<![-\w])(?:fixed|sticky)(?![-\w])/

describe('Pages layout & z-index guard', () => {
  const files = collectFiles(PAGES_ROOT)

  it('forbids raw numeric z-index / z-10..50 / z-[N] in src/features/pages/**', () => {
    const violations: string[] = []
    for (const file of files) {
      const rel = relative(PAGES_ROOT, file).replace(/\\/g, '/')
      const lines = readFileSync(file, 'utf8').split(/\r?\n/)
      lines.forEach((line, idx) => {
        if (RAW_Z_CLASS_RE.test(line) || RAW_Z_CSS_RE.test(line)) {
          violations.push(`${rel}:${idx + 1}: ${line.trim()}`)
        }
      })
    }
    expect(violations, `Use --z-* tokens instead of raw z-index:\n${violations.join('\n')}`).toEqual(
      [],
    )
  })

  it('restricts position: fixed / sticky to the explicit allow-list', () => {
    const unexpected: string[] = []
    for (const file of files) {
      const rel = relative(PAGES_ROOT, file).replace(/\\/g, '/')
      if (rel in POSITION_ALLOW_LIST) continue
      const content = readFileSync(file, 'utf8')
      const lines = content.split(/\r?\n/)
      lines.forEach((line, idx) => {
        const trimmed = line.trim()
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return
        if (CSS_POS_RE.test(line) || TW_POS_RE.test(line)) {
          unexpected.push(`${rel}:${idx + 1}: ${trimmed}`)
        }
      })
    }
    expect(
      unexpected,
      `Unexpected fixed/sticky positioning outside allow-list:\n${unexpected.join('\n')}`,
    ).toEqual([])
  })
})
