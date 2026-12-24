import { AiError, isAbortError } from '@/ai/errors'
import type { GenerateRequest, GenerateResult, ProviderAdapter } from '@/ai/types'

/**
 * Makes the most of a small free quota: a request that hangs is given up, a model whose quota is
 * used up is replaced by the next one (free limits count per model), and an answer that was
 * already paid for is not asked for again.
 */

/** A page section takes a slow model about a minute; after this it will not come any more. */
export const REQUEST_TIMEOUT_MS = 200_000

export class ThriftyAdapter implements ProviderAdapter {
  readonly provider
  private at = 0

  constructor(
    private readonly models: readonly ProviderAdapter[],
    private readonly timeoutMs = REQUEST_TIMEOUT_MS,
  ) {
    const first = models[0]
    if (!first) throw new AiError('no_key', 'No model to ask.')
    this.provider = first.provider
  }

  get model(): string {
    return this.models[this.at]?.model ?? ''
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    for (;;) {
      const adapter = this.models[this.at] as ProviderAdapter
      try {
        return await this.inTime(adapter, req)
      } catch (e) {
        const busy = e instanceof AiError && (e.kind === 'rate_limited' || e.kind === 'overloaded')
        if (!busy || this.at + 1 >= this.models.length) throw e
        this.at += 1
      }
    }
  }

  private async inTime(adapter: ProviderAdapter, req: GenerateRequest): Promise<GenerateResult> {
    const limit = new AbortController()
    const timer = setTimeout(() => limit.abort(), this.timeoutMs)
    const stop = () => limit.abort()
    req.signal?.addEventListener('abort', stop, { once: true })
    try {
      return await adapter.generate({ ...req, signal: limit.signal })
    } catch (e) {
      // Our own limit, not the student's "Cancel".
      if (isAbortError(e) && !req.signal?.aborted) throw new AiError('overloaded', 'The model took too long.')
      throw e
    } finally {
      clearTimeout(timer)
      req.signal?.removeEventListener('abort', stop)
    }
  }
}

const MAX_KEPT = 60
const kept = new Map<string, unknown>()

/**
 * Checked answers of this session, so that "try again" after a pause goes on where it stopped.
 * Only for this tab: study material is not written anywhere.
 */
export async function onceAnswered<T>(parts: readonly string[], ask: () => Promise<T>): Promise<T> {
  const key = parts.join('\u0000')
  if (kept.has(key)) return structuredClone(kept.get(key)) as T
  const answer = await ask()
  kept.set(key, structuredClone(answer))
  const oldest = kept.keys().next()
  if (kept.size > MAX_KEPT && !oldest.done) kept.delete(oldest.value)
  return answer
}
export const forgetAnswers = () => kept.clear()

/** Tells two pictures apart without keeping them. */
export const pictureMark = (base64: string) => `${base64.length}:${base64.slice(-48)}`
