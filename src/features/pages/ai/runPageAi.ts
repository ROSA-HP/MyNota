import { toProviderSchema } from '@/ai/jsonSchema'
import { pageAiPrompt } from '@/ai/prompts/pageAi.v1'
import { SYSTEM_PROMPT } from '@/ai/prompts/shared'
import { createAdapter } from '@/ai/providers'
import { AiQueue } from '@/ai/queue'
import {
  PageAiBaseResponseSchema,
  PageAiResponseSchema,
  type PageAiAction,
  type PageAiBlock,
} from '@/ai/schemas/pageAi'
import { generateStructured } from '@/ai/structured'
import type { ActiveKey } from '@/features/settings/aiKeyStore'

const NOTICE_SESSION_KEY = 'mynota.pages.aiNoticeAccepted'

const pageAiQueue = new AiQueue({ concurrency: 1 })

export function hasAcceptedPageAiNotice(): boolean {
  try {
    return sessionStorage.getItem(NOTICE_SESSION_KEY) === '1'
  } catch {
    return false
  }
}

export function markAcceptedPageAiNotice(): void {
  try {
    sessionStorage.setItem(NOTICE_SESSION_KEY, '1')
  } catch {
    /* ignore storage limits */
  }
}

export async function runPageAi(input: {
  key: ActiveKey
  action: PageAiAction
  text: string
  pageTitle: string
  language: string | null
  targetLang?: 'en' | 'ar' | 'de'
  signal?: AbortSignal
}): Promise<PageAiBlock[]> {
  const adapter = createAdapter(input.key)
  return pageAiQueue.run(
    `page-ai:${input.action}`,
    async () => {
      const result = await generateStructured({
        adapter,
        system: SYSTEM_PROMPT,
        prompt: pageAiPrompt({
          action: input.action,
          text: input.text,
          pageTitle: input.pageTitle,
          language: input.language,
          targetLang: input.targetLang,
        }),
        schema: PageAiResponseSchema,
        jsonSchema: toProviderSchema(PageAiBaseResponseSchema),
        maxOutputTokens: 2048,
        signal: input.signal,
      })
      return result.data.blocks
    },
    input.signal,
  )
}
