import { EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Request, Response } from 'express'
import {
  createGeminiHandlers,
  DEFAULT_GEMINI_MODEL,
  mapGeminiError,
  parseGenerateBody,
  scrubServerSecrets,
  type GeminiClient,
} from './gemini.ts'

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

function mockRequest(body: unknown): Request {
  return { body } as unknown as Request
}

test('parseGenerateBody validates required fields and allowed models', () => {
  const badModel = parseGenerateBody({
    model: 'gemini-nonexistent',
    system: 'sys',
    prompt: 'hello',
    jsonSchema: { type: 'object' },
  })
  assert.equal(badModel.ok, false)

  const ok = parseGenerateBody({
    system: 'sys',
    prompt: 'hello',
    jsonSchema: { type: 'object' },
    maxOutputTokens: 1024,
  })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.equal(ok.data.model, DEFAULT_GEMINI_MODEL)
    assert.equal(ok.data.maxOutputTokens, 1024)
  }
})

test('scrubServerSecrets removes API keys and headers from error text', () => {
  const secret = 'AIza' + 'X'.repeat(35)
  const scrubbed = scrubServerSecrets(`Failure with key ${secret} and x-goog-api-key: secret123456`, secret)
  assert.equal(scrubbed.includes(secret), false)
  assert.equal(scrubbed.includes('secret123456'), false)
})

test('mapGeminiError maps rate limits and invalid keys safely', () => {
  const secret = 'AIza' + 'K'.repeat(35)
  const rate = mapGeminiError({ status: 429, message: 'Quota exceeded, retry in 12s' }, secret)
  assert.equal(rate.httpStatus, 429)
  assert.equal(rate.kind, 'rate_limited')
  assert.equal(rate.retryAfterMs, 12000)

  const badKey = mapGeminiError({ status: 403, message: `bad ${secret}` }, secret)
  assert.equal(badKey.httpStatus, 502)
  assert.equal(badKey.kind, 'invalid_key')
  assert.equal(badKey.message.includes(secret), false)
})

test('createGeminiHandlers returns 503 no_key when GEMINI_API_KEY is absent', async () => {
  const { modelsHandler, generateHandler } = createGeminiHandlers({ getApiKey: () => undefined })
  const m = mockResponse()
  modelsHandler(mockRequest(undefined), m.res)
  assert.equal(m.getStatus(), 200)
  assert.equal(m.getBody().configured, false)
  assert.equal(m.getBody().defaultModel, DEFAULT_GEMINI_MODEL)

  const g = mockResponse()
  await generateHandler(
    mockRequest({ system: 'sys', prompt: 'hi', jsonSchema: { type: 'object' } }),
    g.res,
  )
  assert.equal(g.getStatus(), 503)
  assert.equal(g.getBody().kind, 'no_key')
})

test('createGeminiHandlers calls interactions.create with store: false and returns output + usage', async () => {
  const calls: Array<Record<string, unknown>> = []
  const fakeClient: GeminiClient = {
    interactions: {
      async create(params) {
        calls.push(params as unknown as Record<string, unknown>)
        return {
          status: 'completed',
          output_text: '{"ok":true}',
          usage: { total_input_tokens: 42, total_output_tokens: 10, total_thought_tokens: 5 },
        }
      },
    },
  }
  const { generateHandler } = createGeminiHandlers({
    getApiKey: () => 'AIza' + 'T'.repeat(35),
    createClient: () => fakeClient,
  })
  const g = mockResponse()
  await generateHandler(
    mockRequest({
      model: 'gemini-4-hydrogen',
      system: 'SYS',
      prompt: 'PROMPT',
      jsonSchema: { type: 'object' },
      maxOutputTokens: 2048,
    }),
    g.res,
  )
  assert.equal(g.getStatus(), 200)
  assert.deepEqual(g.getBody(), { text: '{"ok":true}', tokensIn: 42, tokensOut: 15 })
  assert.equal(calls.length, 1)
  assert.equal(calls[0]?.store, false)
  assert.equal(calls[0]?.system_instruction, 'SYS')
  assert.deepEqual(calls[0]?.generation_config, { max_output_tokens: 2048 })
})

test('createGeminiHandlers maps incomplete and failed interactions cleanly', async () => {
  const makeHandlers = (reply: Awaited<ReturnType<GeminiClient['interactions']['create']>>) =>
    createGeminiHandlers({
      getApiKey: () => 'AIza' + 'T'.repeat(35),
      createClient: () => ({
        interactions: {
          create: async () => reply,
        },
      }),
    })

  const cutRes = mockResponse()
  await makeHandlers({ status: 'incomplete' }).generateHandler(
    mockRequest({ system: 'SYS', prompt: 'PROMPT', jsonSchema: { type: 'object' } }),
    cutRes.res,
  )
  assert.equal(cutRes.getStatus(), 422)
  assert.equal(cutRes.getBody().kind, 'truncated')

  const blockedRes = mockResponse()
  await makeHandlers({
    status: 'failed',
    errors: [{ message: 'Blocked by safety policy' }],
  }).generateHandler(
    mockRequest({ system: 'SYS', prompt: 'PROMPT', jsonSchema: { type: 'object' } }),
    blockedRes.res,
  )
  assert.equal(blockedRes.getStatus(), 422)
  assert.equal(blockedRes.getBody().kind, 'blocked')
})
