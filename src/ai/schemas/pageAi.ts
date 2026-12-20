import { z } from 'zod'

export const PAGE_AI_ACTIONS = [
  'summarise',
  'simplify',
  'expand',
  'translate',
  'example',
  'to_table',
  'to_cornell',
  'key_terms',
  'make_questions',
  'fix_equation',
] as const

export type PageAiAction = (typeof PAGE_AI_ACTIONS)[number]

export const PAGE_AI_BLOCK_TYPES = [
  'heading',
  'paragraph',
  'bulletList',
  'callout',
  'table',
  'cornell',
  'mathBlock',
  'flowChain',
] as const

export const PageAiCalloutVariantSchema = z.enum([
  'note',
  'key',
  'definition',
  'example',
  'warning',
  'tip',
  'question',
  'summary',
  'formula',
])

/**
 * Provider-friendly flat block shape (converted to structured Tiptap JSON in `aiBlocksToDoc.ts`).
 * Using nullable fields without nested `anyOf` unions avoids schema rejections across Gemini/OpenAI.
 */
export const PageAiBlockSchema = z.object({
  type: z.enum(PAGE_AI_BLOCK_TYPES),
  text: z.string().trim().max(2000).nullable(),
  level: z.number().int().min(1).max(4).nullable(),
  items: z.array(z.string().trim().min(1).max(500)).max(24).nullable(),
  variant: PageAiCalloutVariantSchema.nullable(),
  title: z.string().trim().max(120).nullable(),
  headers: z.array(z.string().trim().max(120)).max(8).nullable(),
  rows: z.array(z.array(z.string().trim().max(400)).max(8)).max(25).nullable(),
  cues: z.array(z.string().trim().min(1).max(300)).max(12).nullable(),
  notes: z.array(z.string().trim().min(1).max(500)).max(20).nullable(),
  summary: z.string().trim().max(800).nullable(),
  latex: z.string().trim().max(800).nullable(),
  steps: z.array(z.string().trim().min(1).max(160)).max(10).nullable(),
})

export type PageAiBlock = z.infer<typeof PageAiBlockSchema>

export const PageAiBaseResponseSchema = z.object({
  blocks: z.array(PageAiBlockSchema).min(1).max(40),
})

export const PageAiResponseSchema = PageAiBaseResponseSchema.superRefine((val, ctx) => {
  val.blocks.forEach((b, i) => {
    if ((b.type === 'paragraph' || b.type === 'heading') && !b.text) {
      ctx.addIssue({
        code: 'custom',
        path: ['blocks', i, 'text'],
        message: `${b.type} block requires non-empty text`,
      })
    }
    if (b.type === 'bulletList' && (!b.items || b.items.length === 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['blocks', i, 'items'],
        message: 'bulletList requires at least one item',
      })
    }
    if (b.type === 'table' && (!b.headers || b.headers.length === 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['blocks', i, 'headers'],
        message: 'table requires non-empty headers',
      })
    }
    if (b.type === 'mathBlock' && !b.latex) {
      ctx.addIssue({
        code: 'custom',
        path: ['blocks', i, 'latex'],
        message: 'mathBlock requires latex',
      })
    }
    if (b.type === 'flowChain' && (!b.steps || b.steps.length < 2)) {
      ctx.addIssue({
        code: 'custom',
        path: ['blocks', i, 'steps'],
        message: 'flowChain requires at least 2 steps',
      })
    }
  })
})

export type PageAiResponse = z.infer<typeof PageAiResponseSchema>
