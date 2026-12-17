import { create } from 'zustand'
import { forgetSecret, registerSecret } from '@/ai/errors'
import { PROVIDERS } from '@/ai/providers'
import { GEMINI_DEFAULT_MODEL, GEMINI_PREFERRED } from '@/ai/providers/gemini'
import type { AiProvider } from '@/lib/database.types'
import { localDb } from '@/lib/localdb'

export interface ActiveKey {
  provider: AiProvider
  /** Empty for server-backed Gemini and keyless local servers. */
  apiKey: string
  model: string
  /** OpenAI-compatible endpoints only. */
  baseUrl?: string
  remembered: boolean
  testedAt: string
}

type Keys = Partial<Record<AiProvider, ActiveKey>>

export const BUILTIN_GEMINI_KEY: ActiveKey = {
  provider: 'gemini',
  apiKey: '',
  model: GEMINI_DEFAULT_MODEL,
  remembered: true,
  testedAt: '',
}

function normalizeGeminiKey(saved?: ActiveKey | null): ActiveKey {
  const model =
    saved && (GEMINI_PREFERRED as readonly string[]).includes(saved.model)
      ? saved.model
      : GEMINI_DEFAULT_MODEL
  return {
    provider: 'gemini',
    apiKey: '',
    model,
    remembered: true,
    testedAt: saved?.testedAt ?? '',
  }
}

function withBuiltinGemini(keys: Keys): Keys {
  return {
    ...keys,
    gemini: normalizeGeminiKey(keys.gemini),
  }
}

interface AiKeyState {
  userId: string | null
  keys: Keys
  defaultProvider: AiProvider | null
  /** The provider new maps use: the default provider's, else the first available (Gemini built-in). */
  key: ActiveKey | null
  loaded: boolean
  /** Loads remembered BYOK keys and model preferences for this user from IndexedDB. */
  load: (userId: string) => Promise<void>
  /** Saves after a successful test. `remembered=false` keeps BYOK keys in memory for this tab only. */
  save: (key: ActiveKey) => Promise<void>
  setModel: (provider: AiProvider, model: string) => Promise<void>
  setDefault: (provider: AiProvider) => Promise<void>
  remove: (provider: AiProvider) => Promise<void>
  clearMemory: () => void
}

const keyId = (userId: string, provider: AiProvider) => `${userId}:${provider}`
const defaultId = (userId: string) => `${userId}:defaultProvider`

export function pickKey(keys: Keys, preferred: AiProvider | null): ActiveKey | null {
  if (preferred && keys[preferred]) return keys[preferred] ?? null
  for (const p of PROVIDERS) if (keys[p]) return keys[p] ?? null
  return null
}

function isProvider(v: unknown): v is AiProvider {
  return typeof v === 'string' && (PROVIDERS as readonly string[]).includes(v)
}

/**
 * Built-in server-backed Gemini plus any optional BYOK provider keys stored locally on this device.
 */
export const useAiKey = create<AiKeyState>((set, get) => {
  const update = (keys: Keys, defaultProvider = get().defaultProvider) => {
    const next = withBuiltinGemini(keys)
    set({ keys: next, defaultProvider, key: pickKey(next, defaultProvider) })
  }

  return {
    userId: null,
    keys: { gemini: BUILTIN_GEMINI_KEY },
    defaultProvider: null,
    key: BUILTIN_GEMINI_KEY,
    loaded: false,

    load: async (userId) => {
      if (get().userId === userId && get().loaded) return
      set({ userId, loaded: false })
      const keys: Keys = {}
      let preferred: AiProvider | null = null
      try {
        const stored = await localDb.keys.bulkGet(PROVIDERS.map((p) => keyId(userId, p)))
        for (const s of stored) {
          if (!s) continue
          if (s.provider === 'gemini') {
            const normalized = normalizeGeminiKey({
              provider: 'gemini',
              apiKey: '',
              model: s.model,
              remembered: true,
              testedAt: s.testedAt,
            })
            keys.gemini = normalized
            if (s.apiKey || s.model !== normalized.model) {
              // Drop any legacy client-side Gemini API key from local storage.
              await localDb.keys.put({
                id: s.id,
                provider: 'gemini',
                apiKey: '',
                model: normalized.model,
                testedAt: s.testedAt,
              })
            }
            continue
          }
          if (s.apiKey) registerSecret(s.apiKey)
          keys[s.provider] = {
            provider: s.provider,
            apiKey: s.apiKey,
            model: s.model,
            baseUrl: s.baseUrl,
            remembered: true,
            testedAt: s.testedAt,
          }
        }
        const pref = await localDb.settings.get(defaultId(userId))
        if (isProvider(pref?.value)) preferred = pref.value
      } catch {
        /* IndexedDB unavailable (private mode): keys just aren't remembered */
      }
      if (get().userId !== userId) return
      // Keep tab-only keys entered before the load finished.
      for (const p of PROVIDERS) {
        if (p === 'gemini') continue
        const k = get().keys[p]
        if (k && !k.remembered) keys[p] = k
      }
      update(keys, preferred)
      set({ loaded: true })
    },

    save: async (key) => {
      const userId = get().userId
      const safeKey = key.provider === 'gemini' ? normalizeGeminiKey(key) : key
      if (safeKey.apiKey) registerSecret(safeKey.apiKey)
      update({ ...get().keys, [safeKey.provider]: safeKey })
      if (!userId) return
      const id = keyId(userId, safeKey.provider)
      try {
        if (safeKey.remembered) {
          await localDb.keys.put({
            id,
            provider: safeKey.provider,
            apiKey: safeKey.apiKey,
            model: safeKey.model,
            baseUrl: safeKey.baseUrl,
            testedAt: safeKey.testedAt,
          })
        } else {
          await localDb.keys.delete(id)
        }
      } catch {
        /* storage blocked: the key stays in memory for this tab */
      }
    },

    setModel: async (provider, model) => {
      const key = get().keys[provider]
      if (key) await get().save({ ...key, model })
    },

    setDefault: async (provider) => {
      update(get().keys, provider)
      const userId = get().userId
      if (!userId) return
      try {
        await localDb.settings.put({ id: defaultId(userId), value: provider })
      } catch {
        /* ignore */
      }
    },

    remove: async (provider) => {
      if (provider === 'gemini') return
      const { userId, keys, defaultProvider } = get()
      const key = keys[provider]
      if (key?.apiKey) forgetSecret(key.apiKey)
      const rest: Keys = Object.fromEntries(Object.entries(keys).filter(([p]) => p !== provider))
      const nextDefault = defaultProvider === provider ? null : defaultProvider
      update(rest, nextDefault)
      if (userId && key) {
        try {
          await localDb.keys.delete(keyId(userId, provider))
          if (defaultProvider === provider) {
            await localDb.settings.delete(defaultId(userId))
          }
        } catch {
          /* ignore */
        }
      }
    },

    /** On sign-out: drop in-memory copies. Remembered keys stay on this device for next time. */
    clearMemory: () => {
      for (const k of Object.values(get().keys)) {
        if (k?.provider !== 'gemini' && k?.apiKey) forgetSecret(k.apiKey)
      }
      set({
        keys: { gemini: BUILTIN_GEMINI_KEY },
        key: BUILTIN_GEMINI_KEY,
        defaultProvider: null,
        userId: null,
        loaded: false,
      })
    },
  }
})

/** The active config for a provider if available, else the default active provider. */
export function useKeyFor(provider: AiProvider | null | undefined): ActiveKey | null {
  return useAiKey((s) => {
    const own = provider ? s.keys[provider] : undefined
    return own ?? s.key
  })
}
