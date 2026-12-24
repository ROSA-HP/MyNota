import { describe, expect, it, vi } from 'vitest'
import { AnthropicAdapter } from '@/ai/providers/anthropic'
import { GeminiAdapter } from '@/ai/providers/gemini'
import { OpenAiCompatibleAdapter } from '@/ai/providers/openaiCompatible'
import { generateStructured } from '@/ai/structured'
import type { GenerateRequest } from '@/ai/types'
import { z } from 'zod'
import { parseGenerateBody } from '../../server/gemini'

const req: GenerateRequest = {
  system: 'SYSTEM',
  prompt: 'PROMPT',
  images: [
    { mediaType: 'image/jpeg', base64: 'AAAA', label: 'Page 1' },
    { mediaType: 'image/webp', base64: 'BBBB', label: 'Page 2' },
  ],
  jsonSchema: { type: 'object' },
  maxOutputTokens: 32_000,
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const sent = (m: { mock: { calls: unknown[][] } }, i = 0) =>
  JSON.parse(String((m.mock.calls[i]?.[1] as RequestInit).body)) as Record<string, unknown>

const claudeOk = () =>
  json({ content: [{ type: 'tool_use', name: 'emit_result', input: { ok: true } }] })
const openAiOk = () => json({ choices: [{ message: { content: '{"ok":true}' } }] })

describe('images in AI requests', () => {
  it('Claude: names each image, then asks', async () => {
    const f = vi.fn<typeof fetch>(async () => claudeOk())
    await new AnthropicAdapter('k', 'claude-img-1', f).generate(req)
    expect(sent(f).messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Page 1:' },
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
          { type: 'text', text: 'Page 2:' },
          { type: 'image', source: { type: 'base64', media_type: 'image/webp', data: 'BBBB' } },
          { type: 'text', text: 'PROMPT' },
        ],
      },
    ])
  })

  it('Claude: asks for a shorter reply when the model allows less', async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        json({ error: { message: 'max_tokens: 32000 > 8192, which is the maximum' } }, 400),
      )
      .mockImplementation(async () => claudeOk())
    const adapter = new AnthropicAdapter('k', 'claude-img-2', f)
    await adapter.generate(req)
    expect(sent(f, 1).max_tokens).toBe(8192)
    await adapter.generate(req)
    expect(sent(f, 2).max_tokens).toBe(8192)
  })

  it('OpenAI-compatible: sends data URLs', async () => {
    const f = vi.fn<typeof fetch>(async () => openAiOk())
    await new OpenAiCompatibleAdapter('https://ai.example/v1', 'k', 'img-1', f).generate(req)
    const messages = sent(f).messages as Array<{ content: unknown }>
    expect(messages[1]?.content).toEqual([
      { type: 'text', text: 'Page 1:' },
      { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
      { type: 'text', text: 'Page 2:' },
      { type: 'image_url', image_url: { url: 'data:image/webp;base64,BBBB' } },
      { type: 'text', text: 'PROMPT' },
    ])
  })

  it('OpenAI-compatible: says when the model cannot read images', async () => {
    const f = vi.fn<typeof fetch>(async () =>
      json({ error: { message: 'this model does not support image input' } }, 400),
    )
    await expect(
      new OpenAiCompatibleAdapter('https://ai.example/v1', 'k', 'img-2', f).generate(req),
    ).rejects.toMatchObject({ kind: 'no_images' })
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('OpenAI-compatible: leaves out a reply limit the endpoint refuses', async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ error: { message: 'max_tokens is too large' } }, 400))
      .mockImplementation(async () => openAiOk())
    await new OpenAiCompatibleAdapter('https://ai.example/v1', 'k', 'img-3', f).generate(req)
    expect(sent(f, 1)).not.toHaveProperty('max_tokens')
  })

  it('Gemini: passes them to the server, which checks them', async () => {
    const f = vi.fn<typeof fetch>(async () => json({ text: '{}' }))
    await new GeminiAdapter('gemini-4-hydrogen', f).generate(req)
    const body = sent(f)
    expect(body.images).toEqual(req.images)
    const parsed = parseGenerateBody(body)
    expect(parsed.ok && parsed.data.images).toEqual(req.images)
    const bad = (images: unknown) => parseGenerateBody({ ...body, images }).ok
    expect(bad([{ mediaType: 'image/svg+xml', base64: 'AAAA' }])).toBe(false)
    expect(bad([{ mediaType: 'image/png', base64: 'https://example.com/x.png' }])).toBe(false)
    expect(bad(Array.from({ length: 9 }, () => req.images?.[0]))).toBe(false)
  })

  it('sends the images again with the repair request', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce({ text: 'no json' })
      .mockResolvedValueOnce({ text: '{"ok":true}' })
    await generateStructured({
      adapter: { provider: 'gemini', model: 'm', generate },
      system: 's',
      prompt: 'p',
      images: req.images,
      schema: z.object({ ok: z.boolean() }),
      jsonSchema: {},
    })
    expect(generate.mock.calls[1]?.[0]).toMatchObject({ images: req.images })
  })
})
