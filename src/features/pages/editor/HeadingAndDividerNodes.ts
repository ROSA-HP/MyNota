import Heading from '@tiptap/extension-heading'
import HorizontalRule from '@tiptap/extension-horizontal-rule'

export const HEADING_DECOS = ['none', 'pill', 'number', 'brush', 'tab', 'bar', 'flag'] as const
export type HeadingDeco = (typeof HEADING_DECOS)[number]

export const DIVIDER_STYLES = ['line', 'dashed', 'wavy', 'dots', 'stitch', 'stars'] as const
export type DividerStyle = (typeof DIVIDER_STYLES)[number]

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    notebookHeading: {
      setHeadingDeco: (deco: HeadingDeco) => ReturnType
    }
    notebookDivider: {
      insertStyledDivider: (style?: DividerStyle) => ReturnType
      setDividerStyle: (style: DividerStyle) => ReturnType
    }
  }
}

/**
 * Extends Tiptap Heading with `deco` attribute (`none` | `pill` | `number` | `brush` | `tab` | `bar` | `flag`).
 */
export const NotebookHeading = Heading.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      deco: {
        default: 'none',
        parseHTML: (el) => {
          const val = el.getAttribute('data-deco') ?? 'none'
          return HEADING_DECOS.includes(val as HeadingDeco) ? val : 'none'
        },
        renderHTML: (attrs) => {
          const val = String(attrs.deco ?? 'none')
          if (!val || val === 'none' || !HEADING_DECOS.includes(val as HeadingDeco)) return {}
          return { 'data-deco': val }
        },
      },
    }
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setHeadingDeco:
        (deco) =>
        ({ commands }) =>
          commands.updateAttributes('heading', { deco }),
    }
  },
})

/**
 * Extends Tiptap HorizontalRule with `style` attribute (`line` | `dashed` | `wavy` | `dots` | `stitch` | `stars`).
 */
export const NotebookDivider = HorizontalRule.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      style: {
        default: 'line',
        parseHTML: (el) => {
          const val = el.getAttribute('data-hr-style') ?? 'line'
          return DIVIDER_STYLES.includes(val as DividerStyle) ? val : 'line'
        },
        renderHTML: (attrs) => {
          const val = String(attrs.style ?? 'line')
          return {
            'data-hr-style': DIVIDER_STYLES.includes(val as DividerStyle) ? val : 'line',
          }
        },
      },
    }
  },

  addCommands() {
    return {
      ...this.parent?.(),
      insertStyledDivider:
        (style = 'line') =>
        ({ chain }) =>
          chain()
            .insertContent([{ type: this.name, attrs: { style } }, { type: 'paragraph' }])
            .run(),
      setDividerStyle:
        (style) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, { style }),
    }
  },
})
