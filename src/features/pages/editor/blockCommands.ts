import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

/**
 * Resolves the top-level block position and range containing the current cursor.
 */
function topBlockAt(editor: Editor): { index: number; pos: number; size: number } | null {
  const { $from } = editor.state.selection
  if ($from.depth < 1) return null
  const index = $from.index(0)
  const doc = editor.state.doc
  let pos = 0
  for (let i = 0; i < index; i++) {
    pos += doc.child(i).nodeSize
  }
  const node = doc.child(index)
  return { index, pos, size: node.nodeSize }
}

/** Moves the current top-level block (or list item within its list) up by one sibling. */
export function moveBlockUp(editor: Editor): boolean {
  const { state, view } = editor
  const { $from } = state.selection

  // Inside a list? Move the listItem / taskItem within its parent list.
  for (let d = $from.depth; d >= 1; d--) {
    const node = $from.node(d)
    if (node.type.name === 'listItem' || node.type.name === 'taskItem') {
      const idx = $from.index(d - 1)
      if (idx <= 0) return false
      const list = $from.node(d - 1)
      const listStart = $from.start(d - 1)
      let prevPos = listStart
      for (let i = 0; i < idx - 1; i++) prevPos += list.child(i).nodeSize
      const prevNode = list.child(idx - 1)
      const curPos = prevPos + prevNode.nodeSize
      const curNode = list.child(idx)
      const tr = state.tr
      const relCursor = Math.max(1, $from.pos - curPos)
      tr.delete(curPos, curPos + curNode.nodeSize)
      tr.insert(prevPos, curNode)
      tr.setSelection(TextSelection.create(tr.doc, Math.min(prevPos + relCursor, tr.doc.content.size)))
      view.dispatch(tr.scrollIntoView())
      return true
    }
  }

  const info = topBlockAt(editor)
  if (!info || info.index <= 0) return false
  const doc = state.doc
  const prevNode = doc.child(info.index - 1)
  const curNode = doc.child(info.index)
  const prevPos = info.pos - prevNode.nodeSize
  const relCursor = Math.max(1, $from.pos - info.pos)
  const tr = state.tr
  tr.delete(info.pos, info.pos + curNode.nodeSize)
  tr.insert(prevPos, curNode)
  tr.setSelection(TextSelection.create(tr.doc, Math.min(prevPos + relCursor, tr.doc.content.size)))
  view.dispatch(tr.scrollIntoView())
  return true
}

/** Moves the current top-level block (or list item within its list) down by one sibling. */
export function moveBlockDown(editor: Editor): boolean {
  const { state, view } = editor
  const { $from } = state.selection

  for (let d = $from.depth; d >= 1; d--) {
    const node = $from.node(d)
    if (node.type.name === 'listItem' || node.type.name === 'taskItem') {
      const list = $from.node(d - 1)
      const idx = $from.index(d - 1)
      if (idx >= list.childCount - 1) return false
      const listStart = $from.start(d - 1)
      let curPos = listStart
      for (let i = 0; i < idx; i++) curPos += list.child(i).nodeSize
      const curNode = list.child(idx)
      const nextNode = list.child(idx + 1)
      const relCursor = Math.max(1, $from.pos - curPos)
      const tr = state.tr
      tr.delete(curPos, curPos + curNode.nodeSize)
      const insertAt = curPos + nextNode.nodeSize
      tr.insert(insertAt, curNode)
      tr.setSelection(TextSelection.create(tr.doc, Math.min(insertAt + relCursor, tr.doc.content.size)))
      view.dispatch(tr.scrollIntoView())
      return true
    }
  }

  const info = topBlockAt(editor)
  const doc = state.doc
  if (!info || info.index >= doc.childCount - 1) return false
  const curNode = doc.child(info.index)
  const nextNode = doc.child(info.index + 1)
  const relCursor = Math.max(1, $from.pos - info.pos)
  const tr = state.tr
  tr.delete(info.pos, info.pos + curNode.nodeSize)
  const insertAt = info.pos + nextNode.nodeSize
  tr.insert(insertAt, curNode)
  tr.setSelection(TextSelection.create(tr.doc, Math.min(insertAt + relCursor, tr.doc.content.size)))
  view.dispatch(tr.scrollIntoView())
  return true
}

/** Toggles checked state of the taskItem around the cursor. */
export function toggleTodoChecked(editor: Editor): boolean {
  const { state, view } = editor
  const { $from } = state.selection
  for (let d = $from.depth; d >= 1; d--) {
    const node = $from.node(d)
    if (node.type.name === 'taskItem') {
      const pos = $from.before(d)
      const tr = state.tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        checked: !node.attrs.checked,
      })
      view.dispatch(tr)
      return true
    }
  }
  return false
}

/** Moves checked items to the bottom within every taskList in the document. */
export function moveDoneTodosToBottom(editor: Editor): boolean {
  const { state, view } = editor
  const updates: Array<{ pos: number; size: number; children: ReturnType<typeof state.doc.child>[] }> = []

  state.doc.descendants((node, pos) => {
    if (node.type.name !== 'taskList') return true
    const unchecked: typeof updates[number]['children'] = []
    const checked: typeof updates[number]['children'] = []
    let sawChecked = false
    let needsMove = false
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i)
      if (child.attrs.checked) {
        sawChecked = true
        checked.push(child)
      } else {
        if (sawChecked) needsMove = true
        unchecked.push(child)
      }
    }
    if (needsMove) {
      updates.push({ pos, size: node.nodeSize, children: [...unchecked, ...checked] })
    }
    return true
  })

  if (!updates.length) return false
  const tr = state.tr
  // Apply from bottom up so earlier positions stay valid.
  for (let i = updates.length - 1; i >= 0; i--) {
    const u = updates[i]
    if (!u) continue
    const listNode = state.doc.nodeAt(u.pos)
    if (!listNode) continue
    const rebuilt = listNode.type.create(listNode.attrs, u.children)
    tr.replaceWith(u.pos, u.pos + u.size, rebuilt)
  }
  view.dispatch(tr)
  return true
}

export function indentBlock(editor: Editor): boolean {
  if (editor.can().sinkListItem('taskItem')) {
    return editor.chain().focus().sinkListItem('taskItem').run()
  }
  if (editor.can().sinkListItem('listItem')) {
    return editor.chain().focus().sinkListItem('listItem').run()
  }
  return false
}

export function outdentBlock(editor: Editor): boolean {
  if (editor.can().liftListItem('taskItem')) {
    return editor.chain().focus().liftListItem('taskItem').run()
  }
  if (editor.can().liftListItem('listItem')) {
    return editor.chain().focus().liftListItem('listItem').run()
  }
  return false
}

export function moveCurrentBlock(editor: Editor, dir: 'up' | 'down'): boolean {
  return dir === 'up' ? moveBlockUp(editor) : moveBlockDown(editor)
}

export function toggleCurrentTaskChecked(editor: Editor): boolean {
  return toggleTodoChecked(editor)
}

/** Switches between bullet list and numbered list (or wraps selection in bulletList if neither). */
export function toggleBulletOrderedList(editor: Editor): boolean {
  if (editor.isActive('bulletList')) {
    return editor.chain().focus().toggleOrderedList().run()
  }
  if (editor.isActive('orderedList')) {
    return editor.chain().focus().toggleBulletList().run()
  }
  return editor.chain().focus().toggleBulletList().run()
}

/** Duplicates the top-level block (or list item) around the current cursor right below it. */
export function duplicateCurrentBlock(editor: Editor): boolean {
  const { state, view } = editor
  const { $from } = state.selection
  for (let d = $from.depth; d >= 1; d -= 1) {
    const node = $from.node(d)
    if (node.type.name === 'listItem' || node.type.name === 'taskItem') {
      const pos = $from.before(d)
      const insertAt = pos + node.nodeSize
      const clone = node.type.create(node.attrs, node.content, node.marks)
      const tr = state.tr.insert(insertAt, clone)
      tr.setSelection(TextSelection.create(tr.doc, Math.min(insertAt + 2, tr.doc.content.size)))
      view.dispatch(tr.scrollIntoView())
      return true
    }
  }
  const info = topBlockAt(editor)
  if (!info) return false
  const curNode = state.doc.child(info.index)
  const clone = curNode.copy(curNode.content)
  const insertAt = info.pos + curNode.nodeSize
  const tr = state.tr.insert(insertAt, clone)
  if (clone.isTextblock) {
    tr.setSelection(TextSelection.create(tr.doc, Math.min(insertAt + 1, tr.doc.content.size)))
  }
  view.dispatch(tr.scrollIntoView())
  return true
}

