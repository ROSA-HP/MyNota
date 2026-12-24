import { describe, expect, it, vi } from 'vitest'
import { GeminiKeyAdapter, testGeminiKey } from '@/ai/providers/geminiKey'
import type { GenerateRequest } from '@/ai/types'

const req: GenerateRequest = {
  system: 'SYSTEM',
  prompt: 'PROMPT',
  images: [{ mediaType: 'image/jpeg', base64: 'AAAA', label: 'Page 1' }],
  jsonSchema: { type: 'object' },
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const ok = () => json({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: '{"ok":true}' }] }, finishReason: 'STOP' }] })

describe('Gemini with the student’s own key', () => {
  it('sends the key in a header, never in the address, and names each picture', async () => {
    const f = vi.fn<typeof fetch>(async () => ok())
    const result = await new GeminiKeyAdapter('own-key', 'gemini-x', f).generate(req)
    const [url, init] = f.mock.calls[0] ?? []
    expect(String(url)).not.toContain('own-key')
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('own-key')
    const body = JSON.parse(String(init?.body)) as { contents: Array<{ parts: unknown[] }> }
    expect(body.contents[0]?.parts).toEqual([{ text: 'Page 1' }, { inlineData: { mimeType: 'image/jpeg', data: 'AAAA' } }, { text: 'PROMPT' }])
    expect(result.text).toBe('{"ok":true}')
  })

  it('tells a suspended project from a wrong key', async () => {
    const refused = (reason: string) => async () =>
      json({ error: { code: 403, status: 'PERMISSION_DENIED', message: 'Permission denied', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason }] } }, 403)
    await expect(testGeminiKey('some-long-key', refused('CONSUMER_SUSPENDED'))).rejects.toMatchObject({ kind: 'key_suspended' })
    await expect(testGeminiKey('some-long-key', refused('API_KEY_SERVICE_BLOCKED'))).rejects.toMatchObject({ kind: 'invalid_key' })
  })

  it('tells a short pause from a quota that is used up for the day', async () => {
    const quota = (quotaId: string) => json({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded', details: [{ violations: [{ quotaId }] }, { '@type': 'x/RetryInfo', retryDelay: '24s' }] } }, 429)
    const ask = (quotaId: string) => new GeminiKeyAdapter('k', 'gemini-x', async () => quota(quotaId)).generate(req)
    await expect(ask('GenerateRequestsPerMinutePerProjectPerModel-FreeTier')).rejects.toMatchObject({ kind: 'rate_limited', retryAfterMs: 24_000, final: false })
    await expect(ask('GenerateRequestsPerDayPerProjectPerModel-FreeTier')).rejects.toMatchObject({ kind: 'rate_limited', final: true })
  })
})
