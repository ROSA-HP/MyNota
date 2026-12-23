import { ySyncPluginKey } from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { getAnnMap } from '../annotations/annDoc'
import { PAGE_CONTENT_FRAGMENT, PAGE_LOCAL } from '../live/pageDoc'
import { cardFragment, getBoardMap } from './boardModel'

/**
 * One undo history for everything on a board: moving, styling, text of every card, arrows and ink.
 * It works on the document, not on an editor, so it still works after a card scrolled out of view.
 */
export class BoardUndo {
  private manager: Y.UndoManager
  private stop: () => void

  constructor(private doc: Y.Doc) {
    this.manager = new Y.UndoManager(
      [
        getBoardMap(doc),
        doc.getMap('imgx'),
        getAnnMap(doc),
        doc.getMap('ink'),
        doc.getArray('strokes'),
        doc.getXmlFragment(PAGE_CONTENT_FRAGMENT),
      ],
      { trackedOrigins: new Set<unknown>([PAGE_LOCAL, ySyncPluginKey]), captureTimeout: 500 },
    )
    const watch = () => this.watchCards()
    watch()
    getBoardMap(doc).observe(watch)
    this.stop = () => getBoardMap(doc).unobserve(watch)
  }

  private watchCards(): void {
    getBoardMap(this.doc).forEach((_item, id) => this.watchCard(id))
  }

  /** Must run before a new card gets its first text, or that text would not be undoable. */
  watchCard(id: string): void {
    this.manager.addToScope(cardFragment(this.doc, id))
  }

  /** Everything until `end()` is one step (a drag may pause for longer than the usual timeout). */
  begin(): void {
    this.manager.stopCapturing()
    this.manager.captureTimeout = Number.MAX_SAFE_INTEGER
  }

  end(): void {
    this.manager.captureTimeout = 500
    this.manager.stopCapturing()
  }

  undo(): boolean {
    return this.manager.undo() !== null
  }

  redo(): boolean {
    return this.manager.redo() !== null
  }

  destroy(): void {
    this.stop()
    this.manager.destroy()
  }
}
