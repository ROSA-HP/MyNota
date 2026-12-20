import type { Editor, Range } from '@tiptap/core'

export interface SuggestionTriggerState {
  kind: 'slash' | 'emoji' | 'ref' | 'date'
  query: string
  range: Range
  editor: Editor
  clientRect: DOMRect | null
  command: (payload: unknown) => void
}

type Listener = (state: SuggestionTriggerState | null) => void

export interface SuggestionKeyHandler {
  onKeyDown: (event: KeyboardEvent) => boolean
}

class SuggestionBridge {
  private state: SuggestionTriggerState | null = null
  private listeners = new Set<Listener>()
  private keyHandler: SuggestionKeyHandler | null = null

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    fn(this.state)
    return () => {
      this.listeners.delete(fn)
    }
  }

  getState(): SuggestionTriggerState | null {
    return this.state
  }

  setState(next: SuggestionTriggerState | null): void {
    this.state = next
    for (const fn of this.listeners) fn(next)
  }

  registerKeyHandler(handler: SuggestionKeyHandler | null): void {
    this.keyHandler = handler
  }

  handleKeyDown(event: KeyboardEvent): boolean {
    if (!this.state || !this.keyHandler) return false
    return this.keyHandler.onKeyDown(event)
  }

  clear(): void {
    this.setState(null)
  }
}

export const suggestionBridge = new SuggestionBridge()
