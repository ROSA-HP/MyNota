import { EventEmitter } from 'node:events'
import type { Request, Response } from 'express'
import { describe, expect, it, vi } from 'vitest'
import {
  createGeminiHandlers,
  DEFAULT_GEMINI_MODEL,
  mapGeminiError,
  parseGenerateBody,
  scrubServerSecrets,
  SERVER_GEMINI_MODELS,
  type GeminiClient,
} from '../../server/gemini'

function mockResponse() {
  const ee = new EventEmitter()
  let statusCode = 200
  let jsonBody: unknown
  const res = Object.assign(ee, {
    writableEnded: false,
    status(code: number) {
      statusCode = code
      return res
    },
    json(body: unknown) {
      jsonBody = body
      res.writableEnded = true
      return res
    },
  })
  return {
    res: res as unknown as Response,
    getStatus: () => statusCode,
    getBody: () => jsonBody as Record<string, unknown>,
  }
}

describe('server/gemini', () => {
  it('validates models, prompt bounds, and schema objects', () => {
    expect(parseGenerateBody(null).ok).toBe(false)
    expect(
      parseGenerateBody({
        model: 'bad-model',
        system: 'sys',
        prompt: 'hi',
        jsonSchema: {},
      }).ok,
    ).toBe(false)
    const parsed = parseGenerateBody({
      system: 'sys',
      prompt: 'hi',
      jsonSchema: { type: 'object' },
    })
    expect(parsed).toEqual({
      ok: true,
      data: {
        model: DEFAULT_GEMINI_MODEL,
        system: 'sys',
        prompt: 'hi',
        jsonSchema: { type: 'object' },
        maxOutputTokens: undefined,
      },
    })
  })

  it('scrubs server secrets and maps upstream errors', () => {
    const key = 'AIza' + 'S'.repeat(35)
    expect(scrubServerSecrets(`oops ${key}`, key)).not.toContain(key)
    expect(mapGeminiError({ status: 429, message: 'retry in 5s' }, key)).toMatchObject({
      httpStatus: 429,
      kind: 'rate_limited',
      retryAfterMs: 5000,
    })
    expect(mapGeminiError({ status: 401, message: `bad ${key}` }, key)).toMatchObject({
      httpStatus: 502,
      kind: 'invalid_key',
    })
  })

  it('returns models metadata and 503 no_key when server key is missing', async () => {
    const { modelsHandler, generateHandler } = createGeminiHandlers({ getApiKey: () => undefined })
    const m = mockResponse()
    modelsHandler({} as Request, m.res)
    expect(m.getBody()).toEqual({
      configured: false,
      defaultModel: DEFAULT_GEMINI_MODEL,
      models: SERVER_GEMINI_MODELS,
    })

    const g = mockResponse()
    await generateHandler(
      { body: { system: 'S', prompt: 'P', jsonSchema: { type: 'object' } } } as Request,
      g.res,
    )
    expect(g.getStatus()).toBe(503)
    expect(g.getBody()).toMatchObject({ kind: 'no_key' })
  })

  it('forwards structured JSON generation through @google/genai interactions API', async () => {
    const create = vi.fn<GeminiClient['interactions']['create']>(async () => ({
      status: 'completed',
      output_text: '{"ok":true}',
      usage: { total_input_tokens: 100, total_output_tokens: 20, total_thought_tokens: 10 },
    }))
    const { generateHandler } = createGeminiHandlers({
      getApiKey: () => 'AIza' + 'G'.repeat(35),
      createClient: () => ({ interactions: { create } }),
    })

    const g = mockResponse()
    await generateHandler(
      {
        body: {
          model: 'gemini-3.5-flash-lite',
          system: 'SYS',
          prompt: 'PROMPT',
          jsonSchema: { type: 'object' },
        },
      } as Request,
      g.res,
    )
    expect(g.getStatus()).toBe(200)
    expect(g.getBody()).toEqual({ text: '{"ok":true}', tokensIn: 100, tokensOut: 30 })
    expect(create).toHaveBeenCalledWith(
      {
        model: 'gemini-3.5-flash-lite',
        input: 'PROMPT',
        system_instruction: 'SYS',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: { type: 'object' },
        },
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })
})
