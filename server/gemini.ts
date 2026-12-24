import { GoogleGenAI } from '@google/genai'
import type { Request, Response } from 'express'

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen'

export interface ServerGeminiModel {
  id: string
  label: string
  inputTokenLimit: number
  outputTokenLimit: number
}

export const SERVER_GEMINI_MODELS: readonly ServerGeminiModel[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    inputTokenLimit: 1_048_576,
    outputTokenLimit: 65_536,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    inputTokenLimit: 1_048_576,
    outputTokenLimit: 65_536,
  },
]

const ALLOWED_MODELS = new Set(SERVER_GEMINI_MODELS.map((m) => m.id))
const MAX_PROMPT_CHARS = 2_000_000
const MAX_OUTPUT_TOKENS = 65_536
const MAX_IMAGES = 8
/** Base64 characters of one image, about 4 MB as a file. */
const MAX_IMAGE_CHARS = 5_600_000
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
/** Room for eight page images; `server.ts` allows this much for the generate route only. */
export const GENERATE_BODY_LIMIT = '24mb'

export type GeminiErrorKind =
  | 'no_key'
  | 'invalid_key'
  | 'rate_limited'
  | 'overloaded'
  | 'blocked'
  | 'truncated'
  | 'invalid_output'
  | 'too_long'
  | 'network'
  | 'aborted'
  | 'bad_request'
  | 'unknown'

export type GeminiInputPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }

export interface GeminiClient {
  interactions: {
    create(
      params: {
        model: string
        input: string | GeminiInputPart[]
        system_instruction: string
        store: false
        response_format: {
          type: 'text'
          mime_type: 'application/json'
          schema: Record<string, unknown>
        }
        generation_config?: {
          max_output_tokens?: number
        }
      },
      options?: { signal?: AbortSignal },
    ): Promise<{
      status?: string
      output_text?: string
      errors?: Array<{ message?: string; code?: string }>
      usage?: {
        total_input_tokens?: number
        total_output_tokens?: number
        total_thought_tokens?: number
      }
    }>
  }
}

export interface GeminiHandlersDeps {
  getApiKey?: () => string | undefined
  createClient?: (apiKey: string) => GeminiClient
}

const KEY_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z_-]{20,}/g,
  /sk-ant-[A-Za-z0-9_-]{16,}/g,
  /sk-[A-Za-z0-9_-]{16,}/g,
]
const LABELLED_KEY =
  /(api[_-]?key|x-goog-api-key|authorization|bearer)(["'\s:=]+)[A-Za-z0-9._-]{12,}/gi

export function scrubServerSecrets(text: string, apiKey?: string): string {
  let out = text
  if (apiKey && apiKey.length >= 8) out = out.split(apiKey).join('[key]')
  for (const p of KEY_PATTERNS) out = out.replace(p, '[key]')
  return out.replace(LABELLED_KEY, '$1$2[key]')
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

interface ParsedGenerateBody {
  model: string
  system: string
  prompt: string
  images?: Array<{ mediaType: string; base64: string; label: string }>
  jsonSchema: Record<string, unknown>
  maxOutputTokens?: number
}

function parseImages(raw: unknown): ParsedGenerateBody['images'] | null {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw) || raw.length > MAX_IMAGES) return null
  const out: NonNullable<ParsedGenerateBody['images']> = []
  for (const image of raw) {
    if (!isPlainObject(image)) return null
    const { mediaType, base64, label } = image
    if (typeof mediaType !== 'string' || !IMAGE_TYPES.has(mediaType)) return null
    if (typeof base64 !== 'string' || !base64 || base64.length > MAX_IMAGE_CHARS) return null
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null
    out.push({ mediaType, base64, label: typeof label === 'string' ? label.slice(0, 120) : '' })
  }
  return out
}

export function parseGenerateBody(
  body: unknown,
): { ok: true; data: ParsedGenerateBody } | { ok: false; message: string } {
  if (!isPlainObject(body)) return { ok: false, message: 'Request body must be a JSON object.' }
  const model =
    typeof body.model === 'string' && body.model.trim() ? body.model.trim() : DEFAULT_GEMINI_MODEL
  if (!ALLOWED_MODELS.has(model)) {
    return { ok: false, message: `Unsupported Gemini model: ${model}` }
  }
  if (typeof body.system !== 'string' || !body.system.trim()) {
    return { ok: false, message: 'System instruction is required.' }
  }
  if (typeof body.prompt !== 'string' || !body.prompt.trim()) {
    return { ok: false, message: 'Prompt is required.' }
  }
  if (body.prompt.length + body.system.length > MAX_PROMPT_CHARS) {
    return { ok: false, message: 'Prompt exceeds maximum request size.' }
  }
  if (!isPlainObject(body.jsonSchema)) {
    return { ok: false, message: 'jsonSchema must be an object.' }
  }
  const images = parseImages(body.images)
  if (images === null) return { ok: false, message: 'images must be up to 8 JPEG, PNG or WebP files.' }
  let maxOutputTokens: number | undefined
  if (body.maxOutputTokens !== undefined) {
    if (
      typeof body.maxOutputTokens !== 'number' ||
      !Number.isInteger(body.maxOutputTokens) ||
      body.maxOutputTokens < 1 ||
      body.maxOutputTokens > MAX_OUTPUT_TOKENS
    ) {
      return { ok: false, message: 'maxOutputTokens must be a positive integer.' }
    }
    maxOutputTokens = body.maxOutputTokens
  }
  return {
    ok: true,
    data: {
      model,
      system: body.system,
      prompt: body.prompt,
      images,
      jsonSchema: body.jsonSchema,
      maxOutputTokens,
    },
  }
}

function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined
  const record = err as Record<string, unknown>
  if (typeof record.status === 'number') return record.status
  if (typeof record.statusCode === 'number') return record.statusCode
  if (record.error && typeof record.error === 'object') {
    const nested = record.error as Record<string, unknown>
    if (typeof nested.code === 'number') return nested.code
  }
  return undefined
}

function extractRetryAfterMs(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined
  const record = err as Record<string, unknown>
  const headers = record.headers
  if (headers && typeof headers === 'object') {
    const getHeader = (headers as { get?: (name: string) => string | null }).get
    const raw =
      typeof getHeader === 'function'
        ? getHeader.call(headers, 'retry-after')
        : (headers as Record<string, unknown>)['retry-after']
    const sec = Number(raw)
    if (Number.isFinite(sec) && sec > 0) return Math.round(sec * 1000)
  }
  const msg = err instanceof Error ? err.message : typeof record.message === 'string' ? record.message : ''
  const match = /retry(?:\s+in|\s+after)?\s+(\d+(?:\.\d+)?)s\b/i.exec(msg)
  return match ? Math.round(Number(match[1]) * 1000) : undefined
}

export function mapGeminiError(
  err: unknown,
  apiKey?: string,
): { httpStatus: number; kind: GeminiErrorKind; message: string; retryAfterMs?: number } {
  const status = extractStatus(err)
  const rawMessage = err instanceof Error ? err.message : String(err)
  const message = scrubServerSecrets(rawMessage, apiKey)
  const retryAfterMs = extractRetryAfterMs(err)

  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(message)) {
    return { httpStatus: 429, kind: 'rate_limited', message, retryAfterMs }
  }
  if (
    status === 401 ||
    status === 403 ||
    /API key not valid|API_KEY_INVALID|PERMISSION_DENIED/i.test(message)
  ) {
    return {
      httpStatus: 502,
      kind: 'invalid_key',
      message: 'The server Gemini API key was rejected.',
    }
  }
  if (status === 400 && /too long|token|context|maximum/i.test(message)) {
    return { httpStatus: 400, kind: 'too_long', message }
  }
  if (status === 400) {
    return { httpStatus: 400, kind: 'bad_request', message }
  }
  if ((status !== undefined && status >= 500) || /overloaded|unavailable|timeout/i.test(message)) {
    return { httpStatus: 503, kind: 'overloaded', message }
  }
  return { httpStatus: 502, kind: 'unknown', message }
}

function defaultCreateClient(apiKey: string): GeminiClient {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  }) as unknown as GeminiClient
}

export function createGeminiHandlers(deps: GeminiHandlersDeps = {}) {
  const getApiKey = deps.getApiKey ?? (() => process.env.GEMINI_API_KEY?.trim() || undefined)
  const createClient = deps.createClient ?? defaultCreateClient

  const modelsHandler = (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(getApiKey()),
      defaultModel: DEFAULT_GEMINI_MODEL,
      models: SERVER_GEMINI_MODELS,
    })
  }

  const generateHandler = async (req: Request, res: Response) => {
    const apiKey = getApiKey()
    if (!apiKey) {
      res.status(503).json({
        kind: 'no_key',
        message: 'Server Gemini API key is not configured.',
      })
      return
    }

    const parsed = parseGenerateBody(req.body)
    if (!parsed.ok) {
      res.status(400).json({ kind: 'bad_request', message: parsed.message })
      return
    }

    const ac = new AbortController()
    const onClose = () => {
      if (!res.writableEnded) ac.abort()
    }
    res.on('close', onClose)

    try {
      const client = createClient(apiKey)
      const { model, system, prompt, images, jsonSchema, maxOutputTokens } = parsed.data
      const interaction = await client.interactions.create(
        {
          model,
          input: images?.length
            ? [
                ...images.flatMap((image): GeminiInputPart[] => [
                  { type: 'text', text: `${image.label}:` },
                  { type: 'image', mime_type: image.mediaType, data: image.base64 },
                ]),
                { type: 'text', text: prompt },
              ]
            : prompt,
          system_instruction: system,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: jsonSchema,
          },
          ...(maxOutputTokens !== undefined
            ? { generation_config: { max_output_tokens: maxOutputTokens } }
            : {}),
        },
        { signal: ac.signal },
      )

      if (ac.signal.aborted || res.writableEnded) return

      if (interaction.status === 'failed' || interaction.status === 'cancelled') {
        const detail = scrubServerSecrets(
          interaction.errors
            ?.map((e) => e.message)
            .filter(Boolean)
            .join('; ') || 'Gemini rejected the request.',
          apiKey,
        )
        const blocked = /safety|blocked|policy|prohibited|recitation/i.test(detail)
        res.status(blocked ? 422 : 502).json({
          kind: blocked ? 'blocked' : 'bad_request',
          message: detail,
        })
        return
      }

      if (interaction.status === 'incomplete' || interaction.status === 'budget_exceeded') {
        res.status(422).json({
          kind: 'truncated',
          message: 'The reply was cut off because it was too long.',
        })
        return
      }

      const text = interaction.output_text ?? ''
      if (!text.trim()) {
        res.status(502).json({
          kind: 'invalid_output',
          message: 'Gemini returned an empty reply.',
        })
        return
      }

      const tokensIn = interaction.usage?.total_input_tokens
      const tokensOut =
        ((interaction.usage?.total_output_tokens ?? 0) +
          (interaction.usage?.total_thought_tokens ?? 0)) ||
        undefined

      res.json({ text, tokensIn, tokensOut })
    } catch (err) {
      if (ac.signal.aborted || res.writableEnded) return
      if (err instanceof Error && err.name === 'AbortError') return
      const mapped = mapGeminiError(err, apiKey)
      res.status(mapped.httpStatus).json({
        kind: mapped.kind,
        message: mapped.message,
        ...(mapped.retryAfterMs !== undefined ? { retryAfterMs: mapped.retryAfterMs } : {}),
      })
    } finally {
      res.off('close', onClose)
    }
  }

  return { modelsHandler, generateHandler }
}
