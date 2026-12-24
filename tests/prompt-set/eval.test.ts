import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
// @ts-expect-error jsdom comes without types, and only its HTML parser is used here.
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import {
  pageBuildTable,
  resultsTable,
  runPageBuildSample,
  runSample,
  type PageBuildSample,
  type PageBuildScore,
  type Sample,
  type SampleResult,
} from '@/ai/eval/run'
import { createAdapter } from '@/ai/providers'
import type { AiProvider } from '@/lib/database.types'

/**
 * Prompt test set (Phase 7.7, docs/ai-pipeline.md › Prompt quality testing). Runs only when a
 * key is given, with your own key, and never in CI:
 *
 *   MYNOTA_EVAL_PROVIDER=gemini MYNOTA_EVAL_MODEL=gemini-2.5-flash MYNOTA_EVAL_KEY=... npm run eval:prompts
 *
 * Optional: MYNOTA_EVAL_BASE_URL (OpenAI-compatible), MYNOTA_EVAL_ONLY=bio-cells-en,notes-…
 * MYNOTA_EVAL_SET=maps or pages runs only the maps or only the page builder. The page builder's
 * sources with pictures need a model that can see.
 * Results go to tests/prompt-set/results/ (Markdown + JSON, no key) and feed
 * src/ai/recommended.ts.
 */

const provider = process.env.MYNOTA_EVAL_PROVIDER as AiProvider | undefined
const model = process.env.MYNOTA_EVAL_MODEL ?? ''
const apiKey = process.env.MYNOTA_EVAL_KEY ?? ''
const only = (process.env.MYNOTA_EVAL_ONLY ?? '').split(',').filter(Boolean)

const dir = join(import.meta.dirname, 'samples')
const samples: Sample[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Sample)
  .filter((s) => !only.length || only.includes(s.id))

// Reading pasted HTML needs a browser's parser; the rest runs in plain Node.
globalThis.DOMParser ??= (new JSDOM() as { window: { DOMParser: typeof DOMParser } }).window.DOMParser

const set = process.env.MYNOTA_EVAL_SET ?? ''
const pagesDir = join(dir, 'pages')
const pageSamples: PageBuildSample[] = readdirSync(pagesDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(pagesDir, f), 'utf8')) as PageBuildSample)
  .filter((s) => !only.length || only.includes(s.id))

describe.skipIf(!provider || !model || !apiKey)('prompt test set', () => {
  it.skipIf(set === 'pages')(`${provider ?? '?'} / ${model}`, async () => {
    const adapter = createAdapter({
      provider: provider as AiProvider,
      model,
      apiKey,
      baseUrl: process.env.MYNOTA_EVAL_BASE_URL,
    })
    const results: SampleResult[] = []
    for (const s of samples) {
      const r = await runSample(adapter, s)
      results.push(r)
      const note = r.outlineError ? ` (outline failed: ${r.outlineError})` : ''
      process.stdout.write(`${s.id}: score ${r.report.score}${note}\n`)
    }
    const table = resultsTable(`${provider} / ${model}`, results)
    process.stdout.write(`\n${table}\n\n`)
    const out = join(import.meta.dirname, 'results')
    mkdirSync(out, { recursive: true })
    const name = `${new Date().toISOString().slice(0, 10)}-${provider}-${model.replace(/[^\w.-]/g, '_')}`
    writeFileSync(join(out, `${name}.md`), `${table}\n`)
    writeFileSync(
      join(out, `${name}.json`),
      JSON.stringify({ provider, model, date: new Date().toISOString(), results }, null, 2),
    )
    expect(results).toHaveLength(samples.length)
  })

  it.skipIf(set === 'maps' || !pageSamples.length)(`page builder, ${provider ?? '?'} / ${model}`, async () => {
    const adapter = createAdapter({ provider: provider as AiProvider, model, apiKey, baseUrl: process.env.MYNOTA_EVAL_BASE_URL })
    const results: PageBuildScore[] = []
    for (const s of pageSamples) {
      const r = await runPageBuildSample(adapter, s, (file) => new Uint8Array(readFileSync(join(pagesDir, file))))
      results.push(r)
      process.stdout.write(`${s.id}: score ${r.score}${r.error ? ` (failed: ${r.error})` : ''}\n`)
    }
    const table = pageBuildTable(`${provider} / ${model}`, results)
    process.stdout.write(`\n${table}\n\n`)
    const out = join(import.meta.dirname, 'results')
    mkdirSync(out, { recursive: true })
    const name = `${new Date().toISOString().slice(0, 10)}-pages-${provider}-${model.replace(/[^\w.-]/g, '_')}`
    writeFileSync(join(out, `${name}.md`), `${table}\n`)
    writeFileSync(join(out, `${name}.json`), JSON.stringify({ provider, model, date: new Date().toISOString(), results }, null, 2))
    // The app must never lose a word of the source, whatever the model does.
    expect(results.filter((r) => !r.error && r.complete < 1).map((r) => r.id)).toEqual([])
  })
})
