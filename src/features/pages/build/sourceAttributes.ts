import { Extension } from '@tiptap/core'

/**
 * What the page builder replaced, kept with the block: the separator behind a flashcard arrow,
 * a question's own number and the words of an equation. Removing the card brings the separator
 * back, and the check "all source text is in the page" reads them.
 */
const keep = (name: string, attr: string) => ({
  [name]: {
    default: null,
    // A new line below a question is not a question itself.
    keepOnSplit: false,
    parseHTML: (el: HTMLElement) => el.getAttribute(attr),
    renderHTML: (attrs: Record<string, unknown>) => (typeof attrs[name] === 'string' ? { [attr]: attrs[name] } : {}),
  },
})

export const SourceAttributesExtension = Extension.create({
  name: 'mynotaSourceAttributes',
  addGlobalAttributes() {
    return [
      { types: ['paragraph', 'heading'], attributes: { ...keep('cardSep', 'data-card-sep'), ...keep('srcLabel', 'data-src-label') } },
      { types: ['mathInline', 'mathBlock'], attributes: keep('src', 'data-src') },
    ]
  },
})
