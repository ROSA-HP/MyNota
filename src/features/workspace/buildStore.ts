import { create } from 'zustand'
import { AiError, isAbortError, type AiErrorKind } from '@/ai/errors'
import { finishJob, startJob } from '@/ai/jobs'
import { toProviderSchema } from '@/ai/jsonSchema'
import { blockNodes, otherSectionsText, outlineText, sectionNodes } from '@/ai/pipeline/convert'
import { DETAILS_PROMPT_VERSION, detailsPrompt } from '@/ai/prompts/details.v6'
import { OUTLINE_PROMPT_VERSION, outlinePrompt } from '@/ai/prompts/outline.v2'
import { SYSTEM_PROMPT, versionFor, type Paragraph, type SourceMode } from '@/ai/prompts/shared'
import { createAdapter } from '@/ai/providers'
import { AiQueue } from '@/ai/queue'
import { DetailsResponseSchema, detailsSchemaFor } from '@/ai/schemas/details'
import { ensureCoverage, measureCoverage } from '@/ai/pipeline/coverage'
import { pruneRelations } from '@/ai/pipeline/relations'
import { foldSmallBlocks } from '@/ai/pipeline/simplify'
import type { SectionQuality } from './buildQuality'
import { ensureFormulas } from '@/ai/pipeline/formulas'
import { checkDetailsRules, checkOutlineRules } from '@/ai/schemas/rules'
import {
  OutlineResponseSchema,
  normalizeOutline,
  outlineSchemaFor,
  type OutlineResponse,
} from '@/ai/schemas/outline'
import { generateStructured } from '@/ai/structured'
import type { ProviderAdapter } from '@/ai/types'
import type { ActiveKey } from '@/features/settings/aiKeyStore'
import { useLinks } from './linksStore'
import { useWorkspace } from './workspaceStore'
import type { AiProvider, NodeRow } from '@/lib/database.types'

export type SectionStatus =
  | { state: 'queued' }
  | { state: 'running' }
  | { state: 'waiting'; until: number }
  | { state: 'done' }
  | { state: 'failed'; kind: AiErrorKind }

export interface BuildOptions {
  mapId: string
  rootId: string
  title: string
  paragraphs: Paragraph[]
  sourceLanguage: string | null
  explanationLanguage: string | null
  detailLevel: 'brief' | 'standard' | 'detailed'
  /** Book maps: the book's title for the prompts (each chapter is built under its own node). */
  bookTitle?: string
  /** Notes maps: lecture notes get the notes-mode rules (fix order, merge repeats). */
  mode?: SourceMode
}

export type ChapterBuildState = 'queued' | 'running' | 'done' | 'failed' | 'stopped'

/** A chapter to build. `resume` continues a chapter whose outline exists but some sections
 *  have no blocks yet (a closed tab, a failure): only those sections run again. */
export type BuildJob = BuildOptions & { resume?: boolean }

interface BuildState {
  mapId: string | null
  /** Provider of the running build, so retries use the same key. */
  provider: AiProvider | null
  phase: 'idle' | 'outline' | 'details' | 'done' | 'failed' | 'stopped'
  outlineStatus: SectionStatus
  /** sectionNodeId → status */
  sections: Record<string, SectionStatus>
  order: string[]
  failure: AiErrorKind | null
  /** Book builds: chapters run one after another; each chapter's sections run in parallel. */
  chapters: Record<string, ChapterBuildState>
  chapterOrder: string[]
  currentChapter: string | null
  start: (opts: BuildOptions, key: ActiveKey) => Promise<void>
  /** Adds chapters to the queue; starts it if idle. Chapters run one after another. */
  enqueue: (jobs: BuildJob[], key: ActiveKey) => void
  /** Continues a chapter from its saved outline (sections without blocks). */
  resume: (opts: BuildOptions, key: ActiveKey) => Promise<void>
  retrySection: (sectionId: string, key: ActiveKey) => Promise<void>
  /** Builds a section again: its blocks go, and the AI writes it anew (quality report). */
  redoSection: (sectionId: string, key: ActiveKey) => Promise<void>
  /** sectionNodeId → how the AI did on it (for the quality report after a build). */
  quality: Record<string, SectionQuality>
  retryOutline: (key: ActiveKey) => Promise<void>
  stop: () => void
  clear: () => void
}

// Run context outside React state (abort controller, outline, options).
let controller: AbortController | null = null
/**
 * Bumped by every new run (start, resume, retryOutline) and by clear(). A run that was replaced
 * or cleared (leaving the map, React StrictMode's test unmount) still settles later, usually
 * with an AbortError; its result must not land in the newer run's state, or a fresh build would
 * show "Stopped" (or another map's sections). A real Stop does not bump it: that run ends as
 * "stopped" as it should.
 */
let generation = 0
/** Set by stop(): the book queue does not start further chapters. */
let bookStopped = false
const pending: Array<{ job: BuildJob; key: ActiveKey }> = []
let looping = false
let ctx: {
  opts: BuildOptions
  outline: OutlineResponse | null
  sectionRanges: Record<string, { from: number; to: number; title: string; shape: string }>
} | null = null

/** Free keys allow few parallel requests; two sections at a time keeps the map growing steadily. */
const CONCURRENCY = 2

function adapterFor(key: ActiveKey): ProviderAdapter {
  return createAdapter(key)
}

const kindOf = (e: unknown): AiErrorKind =>
  e instanceof AiError ? e.kind : isAbortError(e) ? 'aborted' : 'unknown'

export const useBuild = create<BuildState>((set, get) => {
  const setSection = (id: string, status: SectionStatus) =>
    set({ sections: { ...get().sections, [id]: status } })

  function makeQueue() {
    return new AiQueue({
      concurrency: CONCURRENCY,
      onStart: (id) =>
        id === 'outline'
          ? set({ outlineStatus: { state: 'running' } })
          : setSection(id, { state: 'running' }),
      onWait: (id, until) =>
        id === 'outline'
          ? set({ outlineStatus: { state: 'waiting', until } })
          : setSection(id, { state: 'waiting', until }),
    })
  }

  async function runOutline(
    key: ActiveKey,
    queue: AiQueue,
    signal: AbortSignal,
    gen: number,
  ): Promise<boolean> {
    if (!ctx) return false
    const { opts } = ctx
    const adapter = adapterFor(key)
    set({ phase: 'outline', outlineStatus: { state: 'queued' } })
    // A book chapter's live document may not be open yet (books load chapters as they are
    // needed). Open it before asking the AI, so the sections land on the map at once and their
    // blocks can be built right after; without it they were skipped and the build never ended.
    if (!(await useWorkspace.getState().openChapter(opts.rootId))) {
      if (gen !== generation) return false
      set({
        outlineStatus: { state: 'failed', kind: 'network' },
        phase: 'failed',
        failure: 'network',
      })
      return false
    }
    const startedAt = performance.now()
    const jobId = await startJob({
      map_id: opts.mapId,
      pass: 'outline',
      provider: adapter.provider,
      model: adapter.model,
      prompt_version: versionFor(OUTLINE_PROMPT_VERSION, opts.mode),
      chapter_node_id: opts.rootId,
    })
    try {
      const result = await queue.run(
        'outline',
        () =>
          generateStructured({
            adapter,
            system: SYSTEM_PROMPT,
            prompt: outlinePrompt({
              chapterTitle: opts.title,
              sourceLanguage: opts.sourceLanguage,
              paragraphs: opts.paragraphs,
              mode: opts.mode,
            }),
            schema: outlineSchemaFor(opts.paragraphs.length),
            jsonSchema: toProviderSchema(OutlineResponseSchema),
            signal,
          }),
        signal,
      )
      void finishJob(jobId, {
        status: 'done',
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        durationMs: performance.now() - startedAt,
      })
      if (gen !== generation) return false
      const warnings = checkOutlineRules(result.data)
      if (warnings.length)
        console.warn(
          'outline style warnings',
          warnings.map((w) => w.rule),
        )

      const outline = normalizeOutline(result.data, opts.paragraphs.length)
      const nodes = sectionNodes(outline, {
        mapId: opts.mapId,
        rootId: opts.rootId,
        lang: opts.sourceLanguage,
      })
      ctx.outline = outline
      ctx.sectionRanges = Object.fromEntries(
        nodes.flatMap((n, i) => {
          const s = outline.sections[i]
          return s
            ? [
                [
                  n.id,
                  { from: s.paragraphs.from, to: s.paragraphs.to, title: s.title, shape: s.shape },
                ] as const,
              ]
            : []
        }),
      )
      useWorkspace.getState().addNodes(nodes, { saveNow: true, ai: true })
      set({
        outlineStatus: { state: 'done' },
        order: nodes.map((n) => n.id),
        sections: Object.fromEntries(
          nodes.map((n) => [n.id, { state: 'queued' } as SectionStatus]),
        ),
      })
      return true
    } catch (e) {
      const kind = kindOf(e)
      void finishJob(jobId, {
        status: 'failed',
        durationMs: performance.now() - startedAt,
        error: e instanceof Error ? e.message : String(e),
      })
      if (gen !== generation) return false
      set({
        outlineStatus: { state: 'failed', kind },
        phase: kind === 'aborted' ? 'stopped' : 'failed',
        failure: kind,
      })
      return false
    }
  }

  async function runSection(
    sectionId: string,
    key: ActiveKey,
    queue: AiQueue,
    signal: AbortSignal,
    gen: number,
  ): Promise<void> {
    if (!ctx?.outline) return
    const { opts, outline } = ctx
    const range = ctx.sectionRanges[sectionId]
    if (!range) return
    await useWorkspace.getState().openChapter(opts.rootId)
    if (gen !== generation) return
    const section = useWorkspace.getState().nodes[sectionId]
    // Never skip silently: a section that stays "queued" keeps the whole build running.
    if (!section) return setSection(sectionId, { state: 'failed', kind: 'network' })
    const paragraphs = opts.paragraphs.filter((p) => p.n >= range.from && p.n <= range.to)
    const adapter = adapterFor(key)
    setSection(sectionId, { state: 'queued' })
    const startedAt = performance.now()
    const jobId = await startJob({
      map_id: opts.mapId,
      pass: 'details',
      provider: adapter.provider,
      model: adapter.model,
      prompt_version: versionFor(DETAILS_PROMPT_VERSION, opts.mode),
      chapter_node_id: opts.rootId,
      node_id: sectionId,
    })
    try {
      const result = await queue.run(
        sectionId,
        () =>
          generateStructured({
            adapter,
            system: SYSTEM_PROMPT,
            prompt: detailsPrompt({
              bookTitle: opts.bookTitle ?? opts.title,
              chapterTitle: opts.title,
              outline: outlineText(outline),
              otherSections: otherSectionsText(outline, range.title),
              sectionTitle: range.title,
              shape: range.shape,
              sourceLanguage: opts.sourceLanguage,
              explanationLanguage: opts.explanationLanguage,
              detailLevel: opts.detailLevel,
              paragraphs,
              mode: opts.mode,
            }),
            schema: detailsSchemaFor(opts.paragraphs.length),
            jsonSchema: toProviderSchema(DetailsResponseSchema),
            signal,
          }),
        signal,
      )
      void finishJob(jobId, {
        status: 'done',
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        durationMs: performance.now() - startedAt,
      })
      if (gen !== generation) return
      // Nothing in the notes is lost: every equation ends up as a formula (models often drop
      // them), and every line the reply left out is added to the block it fits best. Then
      // small points become bullets (a simpler map), and only the links worth an arrow stay
      // (few, each with a specific label).
      const data = pruneRelations(
        foldSmallBlocks(ensureCoverage(ensureFormulas(result.data, paragraphs), paragraphs)),
      )
      const warnings = checkDetailsRules(data)
      if (warnings.length)
        console.warn(
          'details style warnings',
          warnings.map((w) => w.rule),
        )
      set({
        quality: {
          ...get().quality,
          [sectionId]: {
            title: range.title,
            ...measureCoverage(result.data, paragraphs),
            formulas: data.blocks.reduce(
              (n, b) => n + b.details.filter((d) => d.kind === 'formula').length,
              0,
            ),
            blocks: data.blocks.length,
          },
        },
      })
      const built = blockNodes(data, {
        mapId: opts.mapId,
        section,
        lang: opts.sourceLanguage,
      })
      // Sub-cards start folded under their card: the map first shows only the main ideas.
      const parents = new Set(built.nodes.map((n) => n.parent_id))
      const nodes = built.nodes.map((n) => (parents.has(n.id) ? { ...n, collapsed: true } : n))
      const relations = built.relations
      const ws = useWorkspace.getState()
      ws.addNodes(nodes, { saveNow: true, ai: true })
      ws.addRelations(relations, { saveNow: true, ai: true })
      setSection(sectionId, { state: 'done' })
    } catch (e) {
      void finishJob(jobId, {
        status: 'failed',
        durationMs: performance.now() - startedAt,
        error: e instanceof Error ? e.message : String(e),
      })
      if (gen !== generation) return
      setSection(sectionId, { state: 'failed', kind: kindOf(e) })
    }
  }

  function settle() {
    const statuses = Object.values(get().sections)
    if (get().phase === 'stopped') return
    if (statuses.every((s) => s.state === 'done')) set({ phase: 'done' })
    else if (statuses.every((s) => s.state === 'done' || s.state === 'failed'))
      set({ phase: 'failed' })
  }

  async function runDetails(key: ActiveKey, ids: string[], gen: number) {
    if (gen !== generation) return
    const ctrl = new AbortController()
    controller = ctrl
    const queue = makeQueue()
    set({ phase: 'details', failure: null })
    await Promise.all(ids.map((id) => runSection(id, key, queue, ctrl.signal, gen)))
    if (gen === generation) settle()
  }

  /** After a chapter (or a notes map) is fully built: suggest links between its sections. */
  async function suggestLinks(opts: BuildOptions, key: ActiveKey, gen: number) {
    if (gen !== generation || get().phase !== 'done' || bookStopped) return
    await useLinks.getState().run({ kind: 'chapter', chapterId: opts.rootId }, key)
  }

  return {
    mapId: null,
    provider: null,
    phase: 'idle',
    outlineStatus: { state: 'queued' },
    sections: {},
    quality: {},
    order: [],
    failure: null,
    chapters: {},
    chapterOrder: [],
    currentChapter: null,

    enqueue: (jobs, key) => {
      const fresh = jobs.filter(
        (j) => !pending.some((p) => p.job.rootId === j.rootId) && get().currentChapter !== j.rootId,
      )
      if (!fresh.length) return
      if (!looping) bookStopped = false
      pending.push(...fresh.map((job) => ({ job, key })))
      set({
        chapters: {
          ...get().chapters,
          ...Object.fromEntries(fresh.map((j) => [j.rootId, 'queued' as const])),
        },
        chapterOrder: [
          ...get().chapterOrder.filter((id) => !fresh.some((j) => j.rootId === id)),
          ...fresh.map((j) => j.rootId),
        ],
      })
      if (looping) return
      looping = true
      void (async () => {
        let built = 0
        let lastKey: ActiveKey = key
        for (let next = pending.shift(); next; next = pending.shift()) {
          if (bookStopped) break
          const { job, key: k } = next
          set({
            currentChapter: job.rootId,
            chapters: { ...get().chapters, [job.rootId]: 'running' },
          })
          if (job.resume) await get().resume(job, k)
          else await get().start(job, k)
          const phase = get().phase
          const state: ChapterBuildState =
            phase === 'done' ? 'done' : phase === 'stopped' ? 'stopped' : 'failed'
          set({ chapters: { ...get().chapters, [job.rootId]: state } })
          if (state === 'stopped') bookStopped = true
          if (state === 'done') {
            built += 1
            lastKey = k
          }
        }
        // A book with new chapters: one more pass for links between chapters.
        if (!bookStopped && built > 0 && useWorkspace.getState().map?.type === 'book')
          await useLinks.getState().run({ kind: 'book' }, lastKey)
        if (bookStopped) {
          pending.length = 0
          set({
            chapters: Object.fromEntries(
              Object.entries(get().chapters).map(([id, st]) => [
                id,
                st === 'queued' ? 'stopped' : st,
              ]),
            ),
          })
        }
        looping = false
        set({ currentChapter: null })
      })()
    },

    resume: async (opts, key) => {
      if (!looping) bookStopped = false
      controller?.abort()
      const gen = ++generation
      const nodes = useWorkspace.getState().nodes
      const all = Object.values(nodes)
      const sections = all
        .filter((n) => n.parent_id === opts.rootId)
        .sort((a, b) => a.sort_order - b.sort_order)
      const hasBlocks = (id: string) => all.some((n) => n.parent_id === id)
      const range = (n: NodeRow) => {
        const ps = n.source.paragraphs
        return { from: Math.min(...ps), to: Math.max(...ps) }
      }
      const usable = sections.filter((sec) => sec.source.paragraphs.length > 0)
      const outline: OutlineResponse = {
        sections: usable.map((sec) => ({
          title: sec.title,
          summary: sec.summary,
          shape: sec.branch_view,
          paragraphs: range(sec),
          subsections: [],
        })),
      }
      ctx = {
        opts,
        outline,
        sectionRanges: Object.fromEntries(
          usable.map((sec) => [
            sec.id,
            { ...range(sec), title: sec.title, shape: sec.branch_view },
          ]),
        ),
      }
      const todo = usable.filter((sec) => !hasBlocks(sec.id)).map((sec) => sec.id)
      set({
        mapId: opts.mapId,
        provider: key.provider,
        phase: 'details',
        outlineStatus: { state: 'done' },
        order: usable.map((sec) => sec.id),
        sections: Object.fromEntries(
          usable.map((sec) => [
            sec.id,
            (todo.includes(sec.id) ? { state: 'queued' } : { state: 'done' }) as SectionStatus,
          ]),
        ),
        failure: null,
      })
      if (!todo.length) {
        set({ phase: 'done' })
        return
      }
      await runDetails(key, todo, gen)
      await suggestLinks(opts, key, gen)
    },

    start: async (opts, key) => {
      if (!looping) bookStopped = false // a single build (notes map), not part of a book queue
      controller?.abort() // a previous run of this store, if any (not a book stop)
      const gen = ++generation
      ctx = { opts, outline: null, sectionRanges: {} }
      controller = new AbortController()
      set({
        mapId: opts.mapId,
        provider: key.provider,
        phase: 'outline',
        outlineStatus: { state: 'queued' },
        sections: {},
        quality: {},
        order: [],
        failure: null,
      })
      const ok = await runOutline(key, makeQueue(), controller.signal, gen)
      if (ok) await runDetails(key, get().order, gen)
      await suggestLinks(opts, key, gen)
    },

    retryOutline: async (key) => {
      if (!ctx) return
      controller?.abort()
      const gen = ++generation
      controller = new AbortController()
      const ok = await runOutline(key, makeQueue(), controller.signal, gen)
      if (ok) await runDetails(key, get().order, gen)
    },

    retrySection: async (sectionId, key) => {
      if (!ctx?.outline) return
      const queue = makeQueue()
      controller ??= new AbortController()
      set({ phase: 'details' })
      const gen = generation
      await runSection(sectionId, key, queue, controller.signal, gen)
      if (gen === generation) settle()
    },

    redoSection: async (sectionId, key) => {
      if (!ctx?.outline) return
      const ws = useWorkspace.getState()
      // Its blocks go first (with their links), so the new ones do not pile on top.
      for (const n of Object.values(ws.nodes)) if (n.parent_id === sectionId) ws.deleteNode(n.id)
      const { [sectionId]: _old, ...rest } = get().quality
      void _old
      set({ quality: rest })
      await get().retrySection(sectionId, key)
    },

    stop: () => {
      useLinks.getState().stop()
      bookStopped = true
      controller?.abort()
      controller = null
      if (get().phase === 'outline' || get().phase === 'details') set({ phase: 'stopped' })
    },

    clear: () => {
      get().stop()
      generation += 1 // the stopped run is gone: its late results are dropped
      useLinks.getState().reset()
      pending.length = 0
      ctx = null
      set({
        mapId: null,
        provider: null,
        phase: 'idle',
        sections: {},
        quality: {},
        order: [],
        failure: null,
        chapters: {},
        chapterOrder: [],
        currentChapter: null,
      })
    },
  }
})
