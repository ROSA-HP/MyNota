import { Mark, mergeAttributes } from '@tiptap/core'
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_STYLES,
  TEXT_INKS,
  type HighlightColor,
  type HighlightStyle,
  type TextInkToken,
} from './tokens'

import { isValidHexColor, lightenForDarkMode, normalizeHexColor } from '../shortcuts/colorPrefs'

const VALID_HIGHLIGHTS = new Set<string>(['palette', ...HIGHLIGHT_COLORS.map((c) => c.token)])
const VALID_HL_STYLES = new Set<string>(HIGHLIGHT_STYLES)
const VALID_INKS = new Set<string>([...TEXT_INKS.map((i) => i.token), 'ink-accent'])

/** Deterministic subtle skew (-1.4deg..1.4deg) seeded from color+style so markers feel organic without jitter. */
export function seededHighlightSkew(color: string, style: string): string {
  let h = 2166136261
  const key = `${color}:${style}`
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  const deg = ((h % 29) - 14) / 10
  return `${deg}deg`
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mynotaHighlight: {
      setHighlight: (attrs?: { color?: HighlightColor; style?: HighlightStyle }) => ReturnType
      toggleHighlight: (attrs?: { color?: HighlightColor; style?: HighlightStyle }) => ReturnType
      unsetHighlight: () => ReturnType
    }
    mynotaTextColor: {
      setTextColor: (ink: TextInkToken | 'ink-accent' | string) => ReturnType
      unsetTextColor: () => ReturnType
    }
  }
}

/**
 * Token-backed highlight mark (`highlight`) storing `color` (`'palette'` or chapter token name)
 * and `style` (`'marker' | 'underline' | 'wavy' | 'box'`). Adapts across all 14 palette modes.
 */
export const HighlightMark = Mark.create({
  name: 'highlight',

  addAttributes() {
    return {
      color: {
        default: 'yellow',
        parseHTML: (el) => {
          const val = el.getAttribute('data-hl-color') ?? 'yellow'
          return VALID_HIGHLIGHTS.has(val) ? val : 'yellow'
        },
        renderHTML: (attrs) => ({
          'data-hl-color': VALID_HIGHLIGHTS.has(String(attrs.color))
            ? String(attrs.color)
            : 'yellow',
        }),
      },
      style: {
        default: 'marker',
        parseHTML: (el) => {
          const val = el.getAttribute('data-hl-style') ?? 'marker'
          return VALID_HL_STYLES.has(val) ? val : 'marker'
        },
        renderHTML: (attrs) => {
          const val = String(attrs.style ?? 'marker')
          return {
            'data-hl-style': VALID_HL_STYLES.has(val) ? val : 'marker',
          }
        },
      },
    }
  },

  parseHTML() {
    return [{ tag: 'mark' }]
  },

  renderHTML({ HTMLAttributes }) {
    const color = String(HTMLAttributes['data-hl-color'] ?? 'yellow')
    const style = String(HTMLAttributes['data-hl-style'] ?? 'marker')
    const skew = seededHighlightSkew(color, style)
    return [
      'mark',
      mergeAttributes({ class: 'mynota-hl', style: `--hl-skew: ${skew}` }, HTMLAttributes),
      0,
    ]
  },

  addCommands() {
    return {
      setHighlight:
        (attrs) =>
        ({ commands }) =>
          commands.setMark(this.name, {
            color: attrs?.color ?? 'yellow',
            style: attrs?.style ?? 'marker',
          }),
      toggleHighlight:
        (attrs) =>
        ({ commands }) =>
          commands.toggleMark(this.name, {
            color: attrs?.color ?? 'yellow',
            style: attrs?.style ?? 'marker',
          }),
      unsetHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    }
  },
})

/**
 * Token-backed text colour mark (`textColor`) storing `ink` token name (`ink-red`, `ink-blue`,
 * `ink-accent`, etc.) or an optional validated custom hex colour (`#rrggbb`).
 */
export const TextColorMark = Mark.create({
  name: 'textColor',

  addAttributes() {
    return {
      ink: {
        default: 'default',
        parseHTML: (el) => {
          const val = el.getAttribute('data-text-ink') ?? 'default'
          if (VALID_INKS.has(val)) return val
          if (isValidHexColor(val)) return normalizeHexColor(val) ?? 'default'
          return 'default'
        },
        renderHTML: (attrs) => {
          const val = String(attrs.ink ?? 'default')
          if (val === 'default') return {}
          if (VALID_INKS.has(val)) {
            return { 'data-text-ink': val }
          }
          const norm = normalizeHexColor(val)
          if (norm) {
            const dark = lightenForDarkMode(norm)
            return {
              'data-text-ink': 'custom',
              style: `--custom-ink: ${norm}; --custom-ink-dark: ${dark}`,
            }
          }
          return {}
        },
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-text-ink]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0]
  },

  addCommands() {
    return {
      setTextColor:
        (ink) =>
        ({ commands }) => {
          if (ink === 'default') return commands.unsetMark(this.name)
          return commands.setMark(this.name, { ink })
        },
      unsetTextColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    }
  },
})
