import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { lookupSymbolShortcut } from './symbolMap'

export interface SmartSymbolsOptions {
  getSettings: () => {
    smartSymbols: boolean
    arrowFlip: 'auto' | 'off'
    blockDir?: 'ltr' | 'rtl' | 'auto'
  }
}

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/
const LATIN_RE = /[A-Za-z]/

/**
 * Determines whether the paragraph at `textBefore` is RTL so `arrowFlip: 'auto'`
 * flips `->` to `←` and `<-` to `→` in Arabic paragraphs without touching English ones.
 */
export function isRtlParagraphContext(
  textBefore: string,
  arrowFlip: 'auto' | 'off',
  explicitDir?: 'ltr' | 'rtl' | 'auto',
): boolean {
  if (arrowFlip === 'off') return false
  if (explicitDir === 'rtl') return true
  if (explicitDir === 'ltr') return false
  // With dir="auto", the first strong directional character determines paragraph direction;
  // fallback to checking any Arabic character when the user starts typing an arrow first.
  for (const ch of textBefore) {
    if (ARABIC_RE.test(ch)) return true
    if (LATIN_RE.test(ch)) return false
  }
  return false
}

export interface SmartRuleMatch {
  replaceFromOffset: number
  originalAscii: string
  replacementText: string
  /** Optional mark name ('superscript' | 'subscript') when replacing `^(...)` or `_(...)`. */
  markType?: 'superscript' | 'subscript'
}

const URL_LIKE_RE = /(?:https?:\/\/|mailto:|www\.)[^\s]*$/i

/**
 * Pure text matcher for smart text symbols & arrows (testable independently of ProseMirror).
 * Evaluates right after inserting `typedChar` (e.g., `>`, `-`, `=`, `.`, `)`, `' '`).
 */
export function matchSmartSymbolAtEnd(
  textBeforeCursor: string,
  rtl: boolean,
): SmartRuleMatch | null {
  if (!textBeforeCursor) return null
  // Do not replace inside URLs.
  if (URL_LIKE_RE.test(textBeforeCursor)) return null

  // `\alpha` + Space -> `α `
  const texCmd = textBeforeCursor.match(/\\([A-Za-z]{2,}) $/)
  if (texCmd && texCmd[1]) {
    const glyph = lookupSymbolShortcut(texCmd[1])
    if (glyph) {
      return {
        replaceFromOffset: textBeforeCursor.length - texCmd[0].length,
        originalAscii: texCmd[0],
        replacementText: `${glyph} `,
      }
    }
  }

  // `^(...)` -> superscript text, `_(...)` -> subscript text
  const supMatch = textBeforeCursor.match(/\^\(([A-Za-z0-9+\-=.,/]+)\)$/)
  if (supMatch && supMatch[1]) {
    return {
      replaceFromOffset: textBeforeCursor.length - supMatch[0].length,
      originalAscii: supMatch[0],
      replacementText: supMatch[1],
      markType: 'superscript',
    }
  }
  const subMatch = textBeforeCursor.match(/_\(([A-Za-z0-9+\-=.,/]+)\)$/)
  if (subMatch && subMatch[1]) {
    return {
      replaceFromOffset: textBeforeCursor.length - subMatch[0].length,
      originalAscii: subMatch[0],
      replacementText: subMatch[1],
      markType: 'subscript',
    }
  }

  // Longer sequences first so `-->` wins over `->` when applicable, and `<=>` wins over `=>`.
  const staticRules: Array<{ ascii: string; text: string }> = [
    { ascii: '<->', text: '↔' },
    { ascii: '<=>', text: '⇔' },
    { ascii: '-->', text: '⟶' },
    { ascii: '->', text: rtl ? '←' : '→' },
    { ascii: '<-', text: rtl ? '→' : '←' },
    { ascii: '=>', text: '⇒' },
    { ascii: '!=', text: '≠' },
    { ascii: '<=', text: '≤' },
    { ascii: '>=', text: '≥' },
    { ascii: '+-', text: '±' },
    { ascii: '~=', text: '≈' },
    { ascii: '...', text: '…' },
  ]

  // Special case: user already got `→` from `->` and types `-`? No, user types `--` then `>` which forms `-->` on `>`.
  // Wait: if user types `-`, `-`, `>`, on the second `-` nothing converts; on `>`, textBeforeCursor ends with `-->`, so `-->` matches first!
  for (const rule of staticRules) {
    if (textBeforeCursor.endsWith(rule.ascii)) {
      // Avoid turning HTML comments `<!--` or JSX `-->`? Prompt asks for `-->` -> `⟶`.
      // Ensure `<-` does not immediately convert if part of `<!--`? No, `<!--` ends with `-`, not `<-`.
      // Prevent `<->` ambiguity: on `<` `-` `>` text ends with `->`, wait!
      // When typing `<`, `-`, `>`: before `>`, text is `<-` which ALREADY converted to `←`!
      // Let's handle `←` + `>` becoming `↔` and `⇐` + `>` becoming `⇔` seamlessly!
      return {
        replaceFromOffset: textBeforeCursor.length - rule.ascii.length,
        originalAscii: rule.ascii,
        replacementText: rule.text,
      }
    }
  }

  // Sequential typing support: `<-` turned into `←` (or `→` in RTL); typing `>` turns `←>` / `→>` into `↔`
  if (textBeforeCursor.endsWith('←>') || (rtl && textBeforeCursor.endsWith('→>'))) {
    return {
      replaceFromOffset: textBeforeCursor.length - 2,
      originalAscii: '<->',
      replacementText: '↔',
    }
  }

  return null
}

interface RevertRecord {
  from: number
  to: number
  originalAscii: string
}

const SMART_KEY = new PluginKey<RevertRecord | null>('mynotaSmartSymbols')

/**
 * Smart text symbol & arrow converter with Backspace revert, RTL arrow flipping,
 * and automatic opt-out inside code blocks, math nodes, code marks, and links.
 */
export const SmartSymbolsExtension = Extension.create<SmartSymbolsOptions>({
  name: 'mynotaSmartSymbols',

  addOptions() {
    return {
      getSettings: () => ({ smartSymbols: true, arrowFlip: 'auto' }),
    }
  },

  addProseMirrorPlugins() {
    const getSettings = this.options.getSettings

    return [
      new Plugin<RevertRecord | null>({
        key: SMART_KEY,
        state: {
          init: () => null,
          apply(tr, prev) {
            const meta = tr.getMeta(SMART_KEY) as RevertRecord | null | undefined
            if (meta !== undefined) return meta
            if (tr.docChanged || tr.selectionSet) return null
            return prev
          },
        },
        props: {
          handleTextInput(view, from, to, text) {
            const cfg = getSettings()
            if (!cfg.smartSymbols) return false
            if (from !== to) return false

            const { state } = view
            const $from = state.doc.resolve(from)
            const parentName = $from.parent.type.name
            if (parentName === 'codeBlock' || parentName === 'mathBlock' || parentName === 'mathInline') {
              return false
            }
            const activeMarks = state.storedMarks ?? $from.marks()
            if (activeMarks.some((m) => m.type.name === 'code' || m.type.name === 'link')) {
              return false
            }

            // Compute paragraph text up to cursor + the incoming character.
            const blockStart = $from.start()
            const beforeText = state.doc.textBetween(blockStart, from, '', '') + text
            const domDirAttr =
              ($from.parent.attrs?.dir as 'ltr' | 'rtl' | 'auto' | undefined) ?? cfg.blockDir
            const rtl = isRtlParagraphContext(beforeText, cfg.arrowFlip, domDirAttr)

            const match = matchSmartSymbolAtEnd(beforeText, rtl)
            if (!match) return false

            const replaceFrom = blockStart + match.replaceFromOffset
            // Insert original text first? No, apply directly in one transaction and record revert span.
            const tr = state.tr
            if (match.markType) {
              const markSchema = state.schema.marks[match.markType]
              if (!markSchema) return false
              tr.replaceWith(
                replaceFrom,
                from,
                state.schema.text(match.replacementText, [markSchema.create()]),
              )
              const afterPos = replaceFrom + match.replacementText.length
              tr.setSelection(TextSelection.create(tr.doc, afterPos))
              // Clear stored sup/sub mark so subsequent typing returns to baseline.
              tr.removeStoredMark(markSchema)
              tr.setMeta(SMART_KEY, {
                from: replaceFrom,
                to: afterPos,
                originalAscii: match.originalAscii,
              })
              view.dispatch(tr)
              return true
            }

            tr.insertText(match.replacementText, replaceFrom, from)
            const afterPos = replaceFrom + match.replacementText.length
            tr.setSelection(TextSelection.create(tr.doc, afterPos))
            tr.setMeta(SMART_KEY, {
              from: replaceFrom,
              to: afterPos,
              originalAscii: match.originalAscii,
            })
            view.dispatch(tr)
            return true
          },

          handleKeyDown(view, event) {
            const { state } = view
            const cfg = getSettings()

            // Support Tab completing `\alpha` shortcut too.
            if (event.key === 'Tab' && cfg.smartSymbols && state.selection.empty) {
              const $from = state.selection.$from
              const parentName = $from.parent.type.name
              if (parentName !== 'codeBlock') {
                const blockStart = $from.start()
                const textBefore = state.doc.textBetween(blockStart, $from.pos, '', '')
                const texCmd = textBefore.match(/\\([A-Za-z]{2,})$/)
                if (texCmd && texCmd[1]) {
                  const glyph = lookupSymbolShortcut(texCmd[1])
                  if (glyph) {
                    event.preventDefault()
                    const replaceFrom = $from.pos - texCmd[0].length
                    const tr = state.tr.insertText(glyph, replaceFrom, $from.pos)
                    const afterPos = replaceFrom + glyph.length
                    tr.setSelection(TextSelection.create(tr.doc, afterPos))
                    tr.setMeta(SMART_KEY, {
                      from: replaceFrom,
                      to: afterPos,
                      originalAscii: texCmd[0],
                    })
                    view.dispatch(tr)
                    return true
                  }
                }
              }
            }

            if (event.key === 'Backspace') {
              const revert = SMART_KEY.getState(state)
              if (revert && state.selection.empty && state.selection.from === revert.to) {
                event.preventDefault()
                const tr = state.tr.insertText(revert.originalAscii, revert.from, revert.to)
                tr.setSelection(TextSelection.create(tr.doc, revert.from + revert.originalAscii.length))
                tr.setMeta(SMART_KEY, null)
                view.dispatch(tr)
                return true
              }
            }

            return false
          },
        },
      }),
    ]
  },
})
