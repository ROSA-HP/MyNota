/** Lets a table, chart or picture ask for the "Ask AI" dialog without knowing who shows it. */
export interface AskAiTarget {
  /** `block`: whatever holds this id; a cell or paragraph finds the table around it. */
  kind: 'table' | 'chart' | 'image' | 'block'
  uid: string
  /** Fills in the request, e.g. "Estimate the values from the picture". */
  request?: string
}

export const ASK_AI_EVENT = 'mynota:ask-ai'

export function requestAskAi(target: AskAiTarget): void {
  window.dispatchEvent(new CustomEvent<AskAiTarget>(ASK_AI_EVENT, { detail: target }))
}
