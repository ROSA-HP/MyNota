import { create } from 'zustand'
import { supabase } from './supabase'

interface AppSettingsState {
  loaded: boolean
  pagesEnabled: boolean
  load: () => Promise<void>
  setPagesEnabled: (enabled: boolean) => void
}

let inFlight: Promise<void> | null = null

/**
 * Global runtime feature switches from `public.app_settings` (managed in Admin › System).
 * Defaults to enabled when offline or unavailable so cached/dev workspaces continue working.
 */
export const useAppSettings = create<AppSettingsState>((set, get) => ({
  loaded: false,
  pagesEnabled: true,

  setPagesEnabled: (enabled) => set({ pagesEnabled: enabled, loaded: true }),

  load: async () => {
    if (get().loaded) return
    if (inFlight) return inFlight
    inFlight = (async () => {
      try {
        const { data, error } = await supabase
          .from('app_settings')
          .select('key, value')
          .eq('key', 'features.pages')
          .maybeSingle()
        if (!error && data && typeof data.value === 'boolean') {
          set({ pagesEnabled: data.value, loaded: true })
          return
        }
      } catch {
        /* keep default true when offline or unauthenticated */
      }
      set({ loaded: true })
    })().finally(() => {
      inFlight = null
    })
    return inFlight
  },
}))
