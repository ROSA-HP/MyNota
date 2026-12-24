import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { runPageBuildSample, type PageBuildSample } from '@/ai/eval/run'
import type { GenerateRequest, ProviderAdapter } from '@/ai/types'

const dir = join(import.meta.dirname, '../prompt-set/samples/pages')
const samples = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as PageBuildSample)
const sample = (id: string) => samples.find((s) => s.id === id) as PageBuildSample
const never = () => {
  throw new Error('no pictures here')
}

/** A model that lists the lines one after another, changed by the test. */
const model = (change: (blocks: Array<Record<string, unknown>>, prompt: string) => Array<Record<string, unknown>>) =>
  ({
    provider: 'gemini',
    model: 'fake',
    generate: vi.fn((r: GenerateRequest) => {
      const ns = [...r.prompt.matchAll(/^(\d+): /gm)].map((m) => Number(m[1]))
      const blocks = ns.map((s) => ({ key: `b${s}`, parent: null, type: 'text', parts: [{ s }] }))
      return Promise.resolve({
        text: JSON.stringify({ title: null, suggestedTitle: null, blocks: change(blocks, r.prompt), figures: [], takeaways: [], omitted: [], uncertain: [] }),
        truncated: false,
      })
    }),
  }) as unknown as ProviderAdapter

describe('the prompt set of the page builder', () => {
  it('has the nine sources, each with something to read', () => {
    expect(samples.map((s) => s.id).sort()).toEqual([
      'arabic-mixed',
      'bar-graph',
      'biology-diagram',
      'hostile-source',
      'merged-cells',
      'physics-equations',
      'questions-options',
      'two-column-scan',
      'vocabulary-de-en',
    ])
    for (const s of samples) {
      expect([s.text, s.html, s.images].filter(Boolean)).toHaveLength(1)
      if (s.images) expect(s.truth).toBeTruthy()
      for (const x of s.images ?? []) expect(readFileSync(join(dir, x.file)).length).toBeGreaterThan(1000)
    }
  })

  it('keeps every word whatever the model does, and counts what it skipped', async () => {
    const lazy = await runPageBuildSample(model((b) => b.slice(0, 1)), sample('hostile-source'), never)
    expect(lazy.error).toBeUndefined()
    expect(lazy.complete).toBe(1)
    expect(lazy.placed).toBeCloseTo(0.2)
    expect(lazy.problems).toContain('4 lines skipped by the model')
    const full = await runPageBuildSample(model((b) => b), sample('hostile-source'), never)
    expect(full).toMatchObject({ complete: 1, placed: 1, score: 100, problems: [] })
  })

  it('scores block types, hierarchy and cards', async () => {
    const s = sample('physics-equations')
    const bare = await runPageBuildSample(model((b) => b), s, never)
    expect(bare).toMatchObject({ complete: 1, placed: 1, hierarchy: 0 })
    expect(bare.types).toBeLessThan(1)
    const better = await runPageBuildSample(
      model((b, prompt) => b.map((x) => (/^(Definitions|Equations of motion|Example)$/.test((new RegExp(`^${String(x.key).slice(1)}: (.*?)(?:  \\[.*)?$`, 'm').exec(prompt)?.[1] ?? '').trim()) ? { ...x, type: 'h2' } : x))),
      s,
      never,
    )
    expect(better.hierarchy).toBe(1)
    expect(better.score).toBeGreaterThan(bare.score)
  })

  it('reports a model that fails instead of stopping the run', async () => {
    const broken = { provider: 'gemini', model: 'fake', generate: () => Promise.reject(new Error('down')) } as unknown as ProviderAdapter
    const r = await runPageBuildSample(broken, sample('biology-diagram'), (f) => new Uint8Array(readFileSync(join(dir, f))))
    expect(r).toMatchObject({ score: 0, error: 'down' })
  })
})
