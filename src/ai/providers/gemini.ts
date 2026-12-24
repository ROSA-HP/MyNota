import { AiError, isAbortError, isDailyLimit, type AiErrorKind } from '../errors'
import type {
  GenerateRequest,
  GenerateResult,
  KeyTestResult,
  ModelInfo,
  ProviderAdapter,
} from '../types'

export const GEMINI_DEFAULT_MODEL = 'gemini-4-hydrogen'

/** Preferred defaults, best first. */
export const GEMINI_PREFERRED = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const

export const GEMINI_BUILTIN_MODELS: readonly ModelInfo[] = [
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

type Fetch = typeof fetch

interface ServerErrorBody {
  kind?: AiErrorKind
  message?: string
  retryAfterMs?: number
}

interface ServerGenerateResponse {
  text?: string
  tokensIn?: number
  tokensOut?: number
}

interface ServerModelsResponse {
  configured?: boolean
  defaultModel?: string
  models?: ModelInfo[]
}

const VALID_KINDS = new Set<AiErrorKind>([
  'no_key',
  'invalid_key',
  'rate_limited',
  'overloaded',
  'blocked',
  'truncated',
  'invalid_output',
  'too_long',
  'no_images',
  'network',
  'unreachable',
  'aborted',
  'bad_request',
  'unknown',
])

function fallbackKind(status: number): AiErrorKind {
  if (status === 429) return 'rate_limited'
  if (status === 401 || status === 403) return 'invalid_key'
  // A host that only serves the built files (no server.ts) has no built-in Gemini: ask for a key.
  if (status === 404 || status === 405) return 'no_key'
  if (status === 400) return 'bad_request'
  if (status >= 500) return 'overloaded'
  return 'unknown'
}

async function toAiError(res: Response): Promise<AiError> {
  let body: ServerErrorBody = {}
  try {
    body = (await res.json()) as ServerErrorBody
  } catch {
    /* non-JSON error body */
  }
  const kind = body.kind && VALID_KINDS.has(body.kind) ? body.kind : fallbackKind(res.status)
  const message = body.message || `HTTP ${res.status}`
  const headerRetry = Number(res.headers.get('retry-after'))
  const retryAfterMs =
    body.retryAfterMs ??
    (Number.isFinite(headerRetry) && headerRetry > 0 ? Math.round(headerRetry * 1000) : undefined)
  return new AiError(kind, message, {
    status: res.status,
    retryAfterMs,
    final: kind === 'rate_limited' && isDailyLimit(message),
  })
}

/**
 * Gemini adapter backed by the app server (`/api/gemini/*`), which uses the server-side
 * `GEMINI_API_KEY` via the `@google/genai` Interactions API.
 */
export class GeminiAdapter implements ProviderAdapter {
  readonly provider = 'gemini' as const

  constructor(
    readonly model: string = GEMINI_DEFAULT_MODEL,
    private readonly fetchImpl: Fetch = (...a) => fetch(...a),
  ) {}

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    let res: Response
    try {
      res = await this.fetchImpl('/api/gemini/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          system: req.system,
          prompt: req.prompt,
          ...(req.images?.length ? { images: req.images } : {}),
          jsonSchema: req.jsonSchema,
          ...(req.maxOutputTokens !== undefined ? { maxOutputTokens: req.maxOutputTokens } : {}),
        }),
        signal: req.signal,
      })
    } catch (e) {
      if (isAbortError(e)) throw e
      throw new AiError('network', 'Could not reach Gemini.')
    }

    if (!res.ok) throw await toAiError(res)

    const data = (await res.json()) as ServerGenerateResponse
    if (!data.text) throw new AiError('invalid_output', 'Gemini returned an empty reply.')

    return {
      text: data.text,
      tokensIn: data.tokensIn,
      tokensOut: data.tokensOut,
    }
  }
}

/** Orders models: preferred defaults first, then other Flash models, then the rest. */
export function rankGeminiModels(models: ModelInfo[]): ModelInfo[] {
  const score = (m: ModelInfo) => {
    const i = (GEMINI_PREFERRED as readonly string[]).indexOf(m.id)
    if (i >= 0) return i
    if (/flash/.test(m.id) && !/preview|exp|image|tts|live|audio/.test(m.id)) return 10
    if (/preview|exp|image|tts|live|audio|embedding/.test(m.id)) return 100
    return 50
  }
  return [...models].sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))
}

/** Fetches the Gemini models supported by the server proxy. */
export async function listGeminiModels(
  fetchImpl: Fetch = (...a) => fetch(...a),
  signal?: AbortSignal,
): Promise<KeyTestResult> {
  let res: Response
  try {
    res = await fetchImpl('/api/gemini/models', { signal })
  } catch (e) {
    if (isAbortError(e)) throw e
    throw new AiError('network', 'Could not reach Gemini.')
  }
  if (!res.ok) throw await toAiError(res)
  const body = (await res.json()) as ServerModelsResponse
  const models = body.models?.length ? body.models : [...GEMINI_BUILTIN_MODELS]
  return { models: rankGeminiModels(models) }
}
