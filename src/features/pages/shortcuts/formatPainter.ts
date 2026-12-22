import type { Editor } from '@tiptap/core'

export interface PaintedFormat {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  code?: boolean
  subscript?: boolean
  superscript?: boolean
  textColor?: string | null
  highlight?: { color: string; style: string } | null
  fontSize?: string | null
  fontFamily?: string | null
}

let savedFormat: PaintedFormat | null = null

export function captureFormatAtSelection(editor: Editor): PaintedFormat {
  const fmt: PaintedFormat = {
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    strike: editor.isActive('strike'),
    code: editor.isActive('code'),
    subscript: editor.isActive('subscript'),
    superscript: editor.isActive('superscript'),
    textColor: (editor.getAttributes('textColor').ink as string | undefined) ?? null,
    highlight: editor.isActive('highlight')
      ? {
          color: String(editor.getAttributes('highlight').color ?? 'palette'),
          style: String(editor.getAttributes('highlight').style ?? 'marker'),
        }
      : null,
    fontSize: (editor.getAttributes('fontSize').size as string | undefined) ?? null,
    fontFamily: (editor.getAttributes('fontFamily').family as string | undefined) ?? null,
  }
  savedFormat = fmt
  return fmt
}

export function getSavedFormat(): PaintedFormat | null {
  return savedFormat
}

export function applySavedFormat(editor: Editor, fmt: PaintedFormat | null = savedFormat): boolean {
  if (!fmt) return false
  const chain = editor.chain().focus()
  chain.unsetAllMarks()
  if (fmt.bold) chain.setBold()
  if (fmt.italic) chain.setItalic()
  if (fmt.underline) chain.setUnderline()
  if (fmt.strike) chain.setStrike()
  if (fmt.code) chain.setCode()
  if (fmt.subscript) chain.setSubscript()
  if (fmt.superscript) chain.setSuperscript()
  if (fmt.textColor && fmt.textColor !== 'default') {
    chain.setMark('textColor', { ink: fmt.textColor })
  }
  if (fmt.highlight) {
    chain.setMark('highlight', fmt.highlight)
  }
  if (fmt.fontSize && fmt.fontSize !== 'm') {
    chain.setMark('fontSize', { size: fmt.fontSize })
  }
  if (fmt.fontFamily && fmt.fontFamily !== 'page') {
    chain.setMark('fontFamily', { family: fmt.fontFamily })
  }
  return chain.run()
}
