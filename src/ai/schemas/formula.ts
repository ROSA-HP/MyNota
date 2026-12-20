import { z } from 'zod'

/** Response schema for the optional equation AI helper. */
export const FormulaResponseSchema = z.object({
  latex: z.string().trim().min(1).max(1000),
})

export type FormulaResponse = z.infer<typeof FormulaResponseSchema>
