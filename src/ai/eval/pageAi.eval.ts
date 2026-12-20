import { toProviderSchema } from '@/ai/jsonSchema'
import { pageAiPrompt } from '@/ai/prompts/pageAi.v1'
import { SYSTEM_PROMPT } from '@/ai/prompts/shared'
import {
  PageAiBaseResponseSchema,
  PageAiResponseSchema,
  type PageAiAction,
  type PageAiBlock,
} from '@/ai/schemas/pageAi'
import { generateStructured } from '@/ai/structured'
import type { ProviderAdapter } from '@/ai/types'
import { aiBlocksToPageNodes } from '@/features/pages/ai/aiBlocksToDoc'

export interface PageAiEvalSample {
  id: string
  action: PageAiAction
  language: 'en' | 'ar' | 'de'
  targetLang?: 'en' | 'ar' | 'de'
  title: string
  text: string
}

export interface PageAiEvalResult {
  id: string
  ok: boolean
  blockCount: number
  nodeCount: number
  error?: string
}

export function blockTextContent(blocks: PageAiBlock[]): string {
  const parts: string[] = []
  for (const b of blocks) {
    if (b.text) parts.push(b.text)
    if (b.title) parts.push(b.title)
    if (b.items) parts.push(...b.items)
    if (b.headers) parts.push(...b.headers)
    if (b.rows) parts.push(...b.rows.flat())
    if (b.cues) parts.push(...b.cues)
    if (b.notes) parts.push(...b.notes)
    if (b.summary) parts.push(b.summary)
    if (b.latex) parts.push(b.latex)
    if (b.steps) parts.push(...b.steps)
  }
  return parts.join('\n')
}

export async function runPageAiEval(
  adapter: ProviderAdapter,
  samples: PageAiEvalSample[],
): Promise<PageAiEvalResult[]> {
  const results: PageAiEvalResult[] = []
  for (const s of samples) {
    try {
      const r = await generateStructured({
        adapter,
        system: SYSTEM_PROMPT,
        prompt: pageAiPrompt({
          action: s.action,
          text: s.text,
          pageTitle: s.title,
          language: s.language,
          targetLang: s.targetLang,
        }),
        schema: PageAiResponseSchema,
        jsonSchema: toProviderSchema(PageAiBaseResponseSchema),
      })
      const nodes = aiBlocksToPageNodes(r.data.blocks)
      const combined = blockTextContent(r.data.blocks)
      const expectedLang = s.action === 'translate' ? (s.targetLang ?? s.language) : s.language
      if (expectedLang === 'ar' && !/[\u0600-\u06FF]/.test(combined)) {
        throw new Error('Expected Arabic script in output')
      }
      if (s.action === 'make_questions' && !combined.includes('>>')) {
        throw new Error('Expected question >> answer flashcards')
      }
      results.push({
        id: s.id,
        ok: nodes.length > 0,
        blockCount: r.data.blocks.length,
        nodeCount: nodes.length,
      })
    } catch (e) {
      results.push({
        id: s.id,
        ok: false,
        blockCount: 0,
        nodeCount: 0,
        error: e instanceof Error ? e.message : String(e),
      })
    }
  }
  return results
}
