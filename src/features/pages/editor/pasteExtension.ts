import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { DOMParser as PmDOMParser } from '@tiptap/pm/model'
import { TableMap, addColumn, addRow, selectedRect } from '@tiptap/pm/tables'
import {
  buildTableJsonFromMatrix,
  convertInlineMathInText,
  convertPlainMarkdownPaste,
  parseDelimitedTablePaste,
  sanitizePastedHtml,
} from './paste'
import { insertImages } from '../media/ImageNode'
import { imageFiles } from '../media/imageUploads'

function hasPastedText(html: string, plain: string): boolean {
  if (plain.trim()) return true
  return Boolean(new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim())
}

/**
 * Cleans pasted HTML (Word, Google Docs, Notion, web pages — preserving tables & colspan/rowspan),
 * converts TSV/CSV/Markdown pipe tables (filling cells when pasted inside a table), converts
 * plain-text Markdown blocks, and parses space/line-bounded `$...$` inline math.
 */
export const PasteExtension = Extension.create({
  name: 'mynotaPaste',

  addProseMirrorPlugins() {
    const { editor } = this
    return [
      new Plugin({
        key: new PluginKey('mynotaPaste'),
        props: {
          handleDrop(view, event) {
            const files = imageFiles(event.dataTransfer)
            if (!files.length) return false
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
            event.preventDefault()
            if (!at) return insertImages(editor, files)
            const $at = view.state.doc.resolve(at.pos)
            return insertImages(editor, files, $at.depth ? $at.after(1) : at.pos)
          },
          handlePaste(view, event) {
            const { state } = view
            // Never transform paste inside a code block.
            if (state.selection.$from.parent.type.name === 'codeBlock') {
              return false
            }
            const data = event.clipboardData
            if (!data) return false

            const html = data.getData('text/html')
            const files = imageFiles(data)
            // Office programs add a picture of copied text; then the text is what was meant.
            if (files.length && !hasPastedText(html, data.getData('text/plain')))
              return insertImages(editor, files)
            if (html && html.trim().length > 0) {
              const cleaned = sanitizePastedHtml(html)
              if (!cleaned) return false
              const wrapper = document.createElement('div')
              wrapper.innerHTML = cleaned
              const slice = PmDOMParser.fromSchema(state.schema).parseSlice(wrapper)
              const tr = state.tr.replaceSelection(slice).scrollIntoView()
              view.dispatch(tr)
              return true
            }

            const plain = data.getData('text/plain')
            if (plain) {
              // 1. Delimited TSV / CSV / Markdown pipe table paste
              const tabular = parseDelimitedTablePaste(plain)
              if (tabular) {
                const { $from } = state.selection
                let insideTable = false
                for (let d = $from.depth; d > 0; d -= 1) {
                  if ($from.node(d).type.name === 'table') {
                    insideTable = true
                    break
                  }
                }

                if (insideTable) {
                  try {
                    const startRect = selectedRect(state)
                    let tr = state.tr
                    const neededRows = startRect.top + tabular.rows.length
                    const neededCols =
                      startRect.left + Math.max(...tabular.rows.map((r) => r.length))
                    let map = TableMap.get(startRect.table)
                    // Expand rows/cols if pasted grid exceeds current table bounds.
                    for (let r = map.height; r < neededRows; r += 1) {
                      addRow(tr, { ...startRect, map, table: tr.doc.nodeAt(startRect.tableStart - 1) ?? startRect.table }, map.height)
                      const updatedTbl = tr.doc.nodeAt(startRect.tableStart - 1)
                      if (updatedTbl) map = TableMap.get(updatedTbl)
                    }
                    for (let c = map.width; c < neededCols; c += 1) {
                      addColumn(tr, { ...startRect, map, table: tr.doc.nodeAt(startRect.tableStart - 1) ?? startRect.table }, map.width)
                      const updatedTbl = tr.doc.nodeAt(startRect.tableStart - 1)
                      if (updatedTbl) map = TableMap.get(updatedTbl)
                    }
                    const finalTbl = tr.doc.nodeAt(startRect.tableStart - 1)
                    if (finalTbl) {
                      const finalMap = TableMap.get(finalTbl)
                      const paraType = state.schema.nodes.paragraph
                      if (paraType) {
                        // Fill cells in reverse order so document positions stay valid.
                        for (let r = tabular.rows.length - 1; r >= 0; r -= 1) {
                          const rowVals = tabular.rows[r] ?? []
                          for (let c = rowVals.length - 1; c >= 0; c -= 1) {
                            const targetRow = startRect.top + r
                            const targetCol = startRect.left + c
                            if (targetRow >= finalMap.height || targetCol >= finalMap.width) continue
                            const cellOffset = finalMap.positionAt(targetRow, targetCol, finalTbl)
                            const cellPos = startRect.tableStart + cellOffset
                            const cellNode = tr.doc.nodeAt(cellPos)
                            if (!cellNode) continue
                            const val = rowVals[c] ?? ''
                            const content = val
                              ? paraType.create(null, state.schema.text(val))
                              : paraType.create()
                            tr = tr.replaceWith(cellPos + 1, cellPos + cellNode.nodeSize - 1, content)
                          }
                        }
                        view.dispatch(tr.scrollIntoView())
                        return true
                      }
                    }
                  } catch {
                    // Fall through to inserting as a new table if cell fill fails.
                  }
                }

                try {
                  const tableJson = buildTableJsonFromMatrix(tabular.rows, tabular.hasHeader)
                  const tableNode = state.schema.nodeFromJSON(tableJson)
                  const tr = state.tr.replaceSelectionWith(tableNode).scrollIntoView()
                  view.dispatch(tr)
                  return true
                } catch {
                  return false
                }
              }

              // 2. Plain Markdown blocks (headings, lists, code fences, quotes)
              const docJson = convertPlainMarkdownPaste(plain)
              if (docJson && Array.isArray(docJson.content) && docJson.content.length > 0) {
                try {
                  const nodes = docJson.content.map((b) => state.schema.nodeFromJSON(b))
                  const tr = state.tr
                  const { from, to } = state.selection
                  if (from !== to) tr.delete(from, to)
                  const frag = state.schema.node('doc', null, nodes).content
                  tr.insert(tr.selection.from, frag).scrollIntoView()
                  view.dispatch(tr)
                  return true
                } catch {
                  return false
                }
              }

              // 3. Inline `$...$` math (ignoring currency like "$20 and $10")
              const inlineMath = convertInlineMathInText(plain)
              if (inlineMath) {
                try {
                  const nodes = inlineMath.map((n) => state.schema.nodeFromJSON(n))
                  const frag = state.schema.nodes.paragraph?.create(null, nodes).content
                  if (frag) {
                    const tr = state.tr.deleteSelection()
                    tr.insert(tr.selection.from, frag).scrollIntoView()
                    view.dispatch(tr)
                    return true
                  }
                } catch {
                  return false
                }
              }
            }

            return false
          },
        },
      }),
    ]
  },
})
