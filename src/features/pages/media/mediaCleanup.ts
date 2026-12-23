import { supabase } from '@/lib/supabase'

/** Asked when the owner opens the pages of a map; the server does it at most every six hours. */
export function requestMediaCleanup(mapId: string): void {
  void supabase.functions.invoke('media-gc', { body: { mapId } }).catch(() => undefined)
}
