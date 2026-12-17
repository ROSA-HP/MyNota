import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { GEMINI_DEFAULT_MODEL } from '@/ai/providers/gemini'
import { BUILTIN_GEMINI_KEY, useAiKey } from '@/features/settings/aiKeyStore'
import { localDb } from '@/lib/localdb'

describe('useAiKey built-in Gemini behavior', () => {
  beforeEach(async () => {
    useAiKey.getState().clearMemory()
    await localDb.keys.clear()
    await localDb.settings.clear()
  })

  it('starts with built-in server Gemini ready without any user-entered key', () => {
    const state = useAiKey.getState()
    expect(state.keys.gemini).toEqual(BUILTIN_GEMINI_KEY)
    expect(state.key).toEqual(BUILTIN_GEMINI_KEY)
    expect(state.key?.model).toBe(GEMINI_DEFAULT_MODEL)
    expect(state.key?.apiKey).toBe('')
  })

  it('strips legacy client Gemini API keys from IndexedDB on load while keeping BYOK providers', async () => {
    await localDb.keys.put({
      id: 'u1:gemini',
      provider: 'gemini',
      apiKey: 'AIzaLegacyClientKey00000000000000000',
      model: 'gemini-2.5-flash',
      testedAt: '2026-01-01T00:00:00.000Z',
    })
    await localDb.keys.put({
      id: 'u1:anthropic',
      provider: 'anthropic',
      apiKey: 'sk-ant-test-1234567890',
      model: 'claude-sonnet-5-5',
      testedAt: '2026-01-01T00:00:00.000Z',
    })

    await useAiKey.getState().load('u1')

    const state = useAiKey.getState()
    expect(state.keys.gemini?.apiKey).toBe('')
    expect(state.keys.gemini?.model).toBe(GEMINI_DEFAULT_MODEL)
    expect(state.keys.anthropic?.apiKey).toBe('sk-ant-test-1234567890')

    const storedGemini = await localDb.keys.get('u1:gemini')
    expect(storedGemini?.apiKey).toBe('')
    expect(storedGemini?.model).toBe(GEMINI_DEFAULT_MODEL)
  })

  it('allows switching Gemini models and keeps Gemini enabled if remove is called', async () => {
    await useAiKey.getState().load('u2')
    await useAiKey.getState().setModel('gemini', 'gemini-3.5-flash-lite')
    expect(useAiKey.getState().keys.gemini?.model).toBe('gemini-3.5-flash-lite')

    await useAiKey.getState().remove('gemini')
    expect(useAiKey.getState().keys.gemini?.model).toBe('gemini-3.5-flash-lite')
    expect(useAiKey.getState().key?.provider).toBe('gemini')
  })
})
