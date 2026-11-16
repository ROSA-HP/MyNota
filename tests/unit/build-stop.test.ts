import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeNode } from '@/ai/pipeline/convert'
import type { MapRow, NodeRow } from '@/lib/database.types'
import { shouldStartBuild, type BuildStartCheck } from '@/features/workspace/buildStart'

// Regression (2026-11-16): every new build stopped at once with "Stopped. Sections already
// built are saved." and only the title card. The map page started the build on its first
// render using the previous map's "ready" state, and React StrictMode's test unmount then ran
// the page's cleanup (useBuild.clear()), whose aborted outline later wrote phase "stopped".

const MAP = '3c9e1f2a-7b4d-4e8f-9a0b-1c2d3e4f5a6b'
const OTHER = '8f7e6d5c-4b3a-4291-8f7e-6d5c4b3a2918'
const USER = '1f0e7c3a-2b4d-4e6f-8a9b-0c1d2e3f4a5b'
const server = new Map<string, Uint8Array[]>()
let savedRows: NodeRow[] = []
/** What the fake AI does: answer, or fail like a provider would. */
let providerFails = false

vi.mock('@/features/workspace/live/transport', () => ({
  supabaseDocStore: {
    load: async (_m: string, keys: string[]) => {
      await new Promise((r) => setTimeout(r, 20))
      return keys
        .filter((k) => server.has(k))
        .map((k) => ({ key: k, state: null, updates: server.get(k) ?? [], upto: 0 }))
    },
    push: async (_m: string, key: string, u: Uint8Array) => {
      server.set(key, [...(server.get(key) ?? []), u])
      return 1
    },
    compact: async () => true,
  },
  openSupabaseChannel: undefined,
}))
vi.mock('@/features/workspace/live/docCache', () => ({
  dexieDocCache: { load: async () => new Map(), save: async () => undefined },
}))
vi.mock('@/features/workspace/mapRepo', () => ({
  MapNotFoundError: class extends Error {},
  fetchMap: async () => ({
    map: { id: MAP, type: 'notes', title: 'Polarization' } as MapRow,
    nodes: savedRows,
    relations: [],
    sources: [],
    role: 'owner',
  }),
  readCachedMap: async () => undefined,
  cacheMap: async () => undefined,
  saveNodes: async () => undefined,
  deleteNodes: async () => undefined,
  saveRelations: async () => undefined,
  deleteRelations: async () => undefined,
}))
vi.mock('@/ai/jobs', () => ({ startJob: async () => null, finishJob: async () => undefined }))
vi.mock('@/features/workspace/linksStore', () => ({
  useLinks: {
    getState: () => ({ run: async () => undefined, stop: () => undefined, reset: () => undefined }),
  },
}))
vi.mock('@/ai/providers', async () => {
  const { AiError } = await import('@/ai/errors')
  return {
    createAdapter: () => ({
      provider: 'gemini',
      model: 'fake',
      generate: async (req: { jsonSchema: { properties?: Record<string, unknown> } }) => {
        await new Promise((r) => setTimeout(r, 10))
        if (providerFails) throw new AiError('invalid_key', 'API key not valid')
        const text = req.jsonSchema.properties?.sections
          ? {
              sections: [1, 3].map((from) => ({
                title: `Part ${from}`,
                summary: 'A part',
                shape: 'tree',
                paragraphs: { from, to: from + 1 },
                subsections: [],
              })),
            }
          : {
              blocks: [
                {
                  key: 'b1',
                  parent: null,
                  title: 'Dipole',
                  summary: 'Charges separate',
                  type: 'concept',
                  importance: 'core',
                  details: [],
                  source: [1],
                  added: false,
                },
              ],
              relations: [],
              flashcards: [],
            }
        return { text: JSON.stringify(text), tokensIn: 10, tokensOut: 10 }
      },
    }),
  }
})

const { useWorkspace } = await import('@/features/workspace/workspaceStore')
const { useBuild } = await import('@/features/workspace/buildStore')

const KEY = { provider: 'gemini', apiKey: 'test', model: 'fake' } as never
let root: NodeRow

function opts() {
  return {
    mapId: MAP,
    rootId: root.id,
    title: 'Polarization',
    paragraphs: [1, 2, 3, 4].map((n) => ({ n, text: `Paragraph ${n} about polarization.` })),
    sourceLanguage: 'en',
    explanationLanguage: 'en',
    detailLevel: 'standard' as const,
    mode: 'notes' as const,
  }
}

/** Resolves once the build store reaches one of these phases. */
function phaseBecomes(...phases: string[]) {
  return new Promise<void>((resolve) => {
    if (phases.includes(useBuild.getState().phase)) return resolve()
    const off = useBuild.subscribe((s) => {
      if (phases.includes(s.phase)) {
        off()
        resolve()
      }
    })
  })
}

const sectionCount = () =>
  Object.values(useWorkspace.getState().nodes).filter(
    (n) => n.level === 'section' && n.parent_id === root.id,
  ).length
const blockCount = () =>
  Object.values(useWorkspace.getState().nodes).filter((n) => n.level === 'block').length

beforeEach(async () => {
  providerFails = false
  useBuild.getState().clear()
  useWorkspace.getState().reset()
  server.clear()
  root = makeNode({ map_id: MAP, level: 'chapter', title: 'Polarization' })
  savedRows = [root]
  await useWorkspace.getState().load(MAP, USER)
  expect(useWorkspace.getState().status).toBe('ready')
})

describe('when the map page starts a requested build', () => {
  const ready: BuildStartCheck = {
    requested: true,
    started: false,
    status: 'ready',
    fromCache: false,
    hasKey: true,
    mapId: MAP,
    loadedMapId: MAP,
    buildMapId: null,
  }

  it('starts once this map is loaded', () => {
    expect(shouldStartBuild(ready)).toBe(true)
  })

  it('waits while the store still holds the previous map as "ready"', () => {
    expect(shouldStartBuild({ ...ready, loadedMapId: OTHER })).toBe(false)
    expect(shouldStartBuild({ ...ready, loadedMapId: undefined })).toBe(false)
  })

  it('never starts twice, from a cached copy, without a key or while loading', () => {
    expect(shouldStartBuild({ ...ready, started: true })).toBe(false)
    expect(shouldStartBuild({ ...ready, buildMapId: MAP })).toBe(false)
    expect(shouldStartBuild({ ...ready, fromCache: true })).toBe(false)
    expect(shouldStartBuild({ ...ready, hasKey: false })).toBe(false)
    expect(shouldStartBuild({ ...ready, status: 'loading' })).toBe(false)
    expect(shouldStartBuild({ ...ready, requested: false })).toBe(false)
  })
})

describe('a build that was cleared or replaced', () => {
  it('does not report "stopped" after the page cleared it (StrictMode test unmount)', async () => {
    const first = useBuild.getState().start(opts(), KEY)
    useBuild.getState().clear()
    await first
    expect(useBuild.getState().phase).toBe('idle')
    expect(useBuild.getState().failure).toBeNull()
    expect(sectionCount()).toBe(0)
  })

  it('lets the next build carry on past the outline and build its sections', async () => {
    const phases: string[] = []
    const first = useBuild.getState().start(opts(), KEY)
    useBuild.getState().clear()
    const unsubscribe = useBuild.subscribe((s) => phases.push(s.phase))
    await Promise.all([first, useBuild.getState().start(opts(), KEY)])
    unsubscribe()
    expect(useBuild.getState().phase).toBe('done')
    expect(phases).not.toContain('stopped')
    expect(phases).not.toContain('failed')
    expect(sectionCount()).toBe(2)
    expect(blockCount()).toBe(2)
  })
})

describe('real stop and error states keep their own messages', () => {
  it('ends as "stopped" when the student presses Stop', async () => {
    const run = useBuild.getState().start(opts(), KEY)
    await phaseBecomes('outline')
    useBuild.getState().stop()
    await run
    expect(useBuild.getState().phase).toBe('stopped')
    expect(sectionCount()).toBe(0)
  })

  it('ends as "stopped" when Stop comes during the sections', async () => {
    const run = useBuild.getState().start(opts(), KEY)
    await phaseBecomes('details')
    useBuild.getState().stop()
    await run
    expect(useBuild.getState().phase).toBe('stopped')
  })

  it('ends as "failed" with the provider error, not "stopped"', async () => {
    providerFails = true
    await useBuild.getState().start(opts(), KEY)
    expect(useBuild.getState().phase).toBe('failed')
    expect(useBuild.getState().failure).toBe('invalid_key')
  })
})
