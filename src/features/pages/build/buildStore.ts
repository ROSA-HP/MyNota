import { create } from 'zustand'
import type { BuildTarget } from './draft'

export interface BuildRequest {
  target: BuildTarget
  /** Goes on with a saved draft. */
  draftId?: string
}

/** Which build is open. The builder takes the place of the page while it runs. */
export const useBuildStore = create<{
  request: BuildRequest | null
  open: (request: BuildRequest) => void
  close: () => void
}>((set) => ({
  request: null,
  open: (request) => set({ request }),
  close: () => set({ request: null }),
}))
