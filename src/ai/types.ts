import type { AiProvider } from '@/lib/database.types'

export interface ModelInfo {
  id: string
  label: string
  /** Max input tokens, used to decide whether a text fits in one request. */
  inputTokenLimit?: number
  outputTokenLimit?: number
}

/** A page image or picture sent along with the prompt. */
export interface PromptImage {
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp'
  /** The file without the `data:` prefix. */
  base64: string
  /** Written before the image, so the model can refer to it ("Page 3"). */
  label: string
}

/** At most this many images go into one request. */
export const MAX_PROMPT_IMAGES = 8

export interface GenerateRequest {
  system: string
  prompt: string
  images?: readonly PromptImage[]
  /** JSON Schema for structured output (see toProviderSchema). */
  jsonSchema: Record<string, unknown>
  maxOutputTokens?: number
  signal?: AbortSignal
}

export interface GenerateResult {
  text: string
  tokensIn?: number
  tokensOut?: number
}

/** One adapter per provider. */
export interface ProviderAdapter {
  readonly provider: AiProvider
  readonly model: string
  generate(req: GenerateRequest): Promise<GenerateResult>
}

export interface KeyTestResult {
  models: ModelInfo[]
}
