import { create } from 'zustand'
import type { AnnotationItem } from './schema'

export type AnnotationTool = 'select' | 'arrow' | 'note' | 'label' | 'pen'

interface AnnotationUiState {
  tool: AnnotationTool
  panelOpen: boolean
  hidden: boolean
  selectedId: string | null
  orphanIds: string[]
  items: AnnotationItem[]
  reattachId: string | null
  setTool: (tool: AnnotationTool) => void
  setPanelOpen: (open: boolean) => void
  setHidden: (hidden: boolean) => void
  setSelectedId: (id: string | null) => void
  setOrphanIds: (ids: string[]) => void
  setItems: (items: AnnotationItem[]) => void
  setReattachId: (id: string | null) => void
  reset: () => void
}

export const useAnnotationUi = create<AnnotationUiState>((set) => ({
  tool: 'select',
  panelOpen: false,
  hidden: false,
  selectedId: null,
  orphanIds: [],
  items: [],
  reattachId: null,
  setTool: (tool) => set({ tool }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setHidden: (hidden) => set({ hidden }),
  setSelectedId: (selectedId) => set({ selectedId }),
  setOrphanIds: (orphanIds) => set({ orphanIds }),
  setItems: (items) => set({ items }),
  setReattachId: (reattachId) => set({ reattachId }),
  reset: () =>
    set({
      tool: 'select',
      panelOpen: false,
      hidden: false,
      selectedId: null,
      orphanIds: [],
      items: [],
      reattachId: null,
    }),
}))
