import type { RealtimeChannel } from '@supabase/supabase-js'
import type { ChannelStatus, LiveChannel, LiveMessage } from '@/features/workspace/live/transport'
import { supabase } from '@/lib/supabase'

export type PagesSignal = { t: 'tree' }

export interface PagesChannel extends LiveChannel {
  sendTreeChanged(): boolean
}

export type PagesChannelFactory = (
  mapId: string,
  onMessage: (m: LiveMessage) => void,
  onStatus: (s: ChannelStatus) => void,
  onTreeChanged?: () => void,
) => PagesChannel

const isKeyMap = (v: unknown): v is Record<string, string> =>
  !!v &&
  typeof v === 'object' &&
  Object.entries(v).every(([k, d]) => k.length <= 64 && typeof d === 'string')

const isMessage = (m: unknown): m is LiveMessage => {
  if (!m || typeof m !== 'object') return false
  const o = m as Record<string, unknown>
  if (o.t === 'sv' || o.t === 'diff') return isKeyMap(o.v)
  if (typeof o.k !== 'string' || o.k.length > 64) return false
  return o.t === 'pull' || (o.t === 'u' && typeof o.d === 'string')
}

/** Private Supabase Realtime channel for Pages (`map:<mapId>:pages`), isolated from `map:<mapId>`. */
export const openSupabasePagesChannel: PagesChannelFactory = (
  mapId,
  onMessage,
  onStatus,
  onTreeChanged,
) => {
  let joined = false
  let closed = false
  const channel: RealtimeChannel = supabase.channel(`map:${mapId}:pages`, {
    config: { private: true, broadcast: { self: false, ack: false } },
  })
  channel.on('broadcast', { event: 'live' }, ({ payload }) => {
    if (isMessage(payload)) onMessage(payload)
  })
  channel.on('broadcast', { event: 'tree' }, () => {
    onTreeChanged?.()
  })
  onStatus('connecting')
  void supabase.realtime.setAuth().finally(() => {
    if (closed) return
    channel.subscribe((status) => {
      joined = status === 'SUBSCRIBED'
      if (!closed) onStatus(joined ? 'live' : 'offline')
    })
  })
  return {
    send(message) {
      if (!joined) return false
      void channel.send({ type: 'broadcast', event: 'live', payload: message })
      return true
    },
    sendTreeChanged() {
      if (!joined) return false
      void channel.send({ type: 'broadcast', event: 'tree', payload: { t: 'tree' } })
      return true
    },
    close() {
      closed = true
      joined = false
      void supabase.removeChannel(channel)
    },
  }
}
