import * as Y from 'yjs'
import { PAGE_LOCAL } from '../live/pageDoc'
import { getAnnMap } from './annDoc'

export type UndoBucket = 'text' | 'ann' | 'ink'

export interface PageUndoHandlers {
  onTextUndo: () => boolean
  onTextRedo: () => boolean
}

/**
 * Interleaved per-user undo coordinator across ProseMirror text, `ann` annotations with picture labels and covers (`imgx`),
 * and `ink` Y.Map / `strokes` Y.Array freehand drawings. Only LOCAL changes are undone.
 */
export class PageUndoCoordinator {
  private undoStack: UndoBucket[] = []
  private redoStack: UndoBucket[] = []
  private annManager: Y.UndoManager
  private inkManager: Y.UndoManager
  private busy = false
  private handlers: PageUndoHandlers

  constructor(doc: Y.Doc, handlers: PageUndoHandlers) {
    this.handlers = handlers
    const annMap = getAnnMap(doc)
    const inkMap = doc.getMap<unknown>('ink')
    const strokesArr = doc.getArray<unknown>('strokes')

    this.annManager = new Y.UndoManager([annMap, doc.getMap('imgx')], {
      trackedOrigins: new Set([PAGE_LOCAL]),
      captureTimeout: 400,
    })
    this.inkManager = new Y.UndoManager([inkMap, strokesArr], {
      trackedOrigins: new Set([PAGE_LOCAL]),
      captureTimeout: 250,
    })

    this.annManager.on('stack-item-added', (e: { type: 'undo' | 'redo' }) => {
      if (this.busy || e.type !== 'undo') return
      this.recordAction('ann')
    })
    this.inkManager.on('stack-item-added', (e: { type: 'undo' | 'redo' }) => {
      if (this.busy || e.type !== 'undo') return
      this.recordAction('ink')
    })
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0
  }

  recordAction(bucket: UndoBucket): void {
    if (this.busy) return
    this.undoStack.push(bucket)
    if (this.undoStack.length > 200) this.undoStack.shift()
    this.redoStack = []
  }

  undo(): boolean {
    const bucket = this.undoStack.pop()
    if (!bucket) return false
    this.busy = true
    let ok: boolean
    try {
      if (bucket === 'text') ok = this.handlers.onTextUndo()
      else if (bucket === 'ann') ok = this.annManager.undo() !== null
      else ok = this.inkManager.undo() !== null
    } finally {
      this.busy = false
    }
    this.redoStack.push(bucket)
    return ok
  }

  redo(): boolean {
    const bucket = this.redoStack.pop()
    if (!bucket) return false
    this.busy = true
    let ok: boolean
    try {
      if (bucket === 'text') ok = this.handlers.onTextRedo()
      else if (bucket === 'ann') ok = this.annManager.redo() !== null
      else ok = this.inkManager.redo() !== null
    } finally {
      this.busy = false
    }
    this.undoStack.push(bucket)
    return ok
  }

  destroy(): void {
    this.annManager.destroy()
    this.inkManager.destroy()
    this.undoStack = []
    this.redoStack = []
  }
}
