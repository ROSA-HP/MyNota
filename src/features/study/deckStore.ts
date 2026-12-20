import { create } from 'zustand'
import { newId } from '@/ai/pipeline/convert'
import type { CardProgressRow, CardRow, NodeRow } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'
import { missingCards, type CardDraft } from './autoCards'
import { diffPageCards, type PageCardDraft } from '../pages/cards/pageCardDrafts'

export const CARD_COLUMNS =
  'id, map_id, node_id, page_id, anchor, type, front, back, languages, origin, source_key, suspended, created_by, created_at, updated_at'
export const PROGRESS_COLUMNS =
  'card_id, user_id, map_id, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review, updated_at'

type Status = 'idle' | 'loading' | 'ready' | 'error'

interface DeckState {
  mapId: string | null
  status: Status
  /** All cards of the map, suspended ones included (they keep made cards from coming back). */
  cards: Record<string, CardRow>
  /** The student's own progress, by card id. */
  progress: Record<string, CardProgressRow>
  load: (mapId: string) => Promise<void>
  /** Makes the cards that the map's blocks call for and that do not exist yet. Editors only. */
  syncMade: (nodes: NodeRow[]) => Promise<number>
  /** Syncs flashcards parsed from one page (editors/owners only). */
  syncPageCards: (pageId: string, drafts: PageCardDraft[]) => Promise<number>
  /** Adds made cards (from the AI's "make cards"); returns how many were saved. */
  addDrafts: (drafts: CardDraft[]) => Promise<number>
  addCard: (card: Pick<CardRow, 'type' | 'front' | 'back'> & Partial<CardRow>) => Promise<CardRow>
  updateCard: (
    id: string,
    patch: Partial<Pick<CardRow, 'type' | 'front' | 'back'>>,
  ) => Promise<void>
  /** Forgets the student's own progress on one card (it becomes new again for them). */
  resetProgress: (id: string) => Promise<void>
  /** Manual cards are deleted; made cards are hidden so a sync never makes them again. */
  removeCard: (id: string) => Promise<void>
  setProgress: (rows: CardProgressRow[]) => void
  /** Puts one card's progress back as it was (undefined: the card was new). */
  restoreProgress: (cardId: string, prev: CardProgressRow | undefined) => void
  reset: () => void
}

let syncing: Promise<number> | null = null

type Get = () => DeckState
type Set = (patch: Partial<DeckState>) => void

/** Inserts drafts in chunks of 100; a chunk someone else already made (23505) is skipped. */
async function insertDrafts(mapId: string, drafts: CardDraft[], get: Get, set: Set) {
  const now = new Date().toISOString()
  const rows: CardRow[] = drafts.map((d) => ({
    ...d,
    id: newId(),
    map_id: mapId,
    page_id: null,
    anchor: null,
    suspended: false,
    created_by: null,
    created_at: now,
    updated_at: now,
  }))
  let added = 0
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100)
    const { error } = await supabase.from('cards').insert(
      chunk.map((r) => ({
        id: r.id,
        map_id: r.map_id,
        node_id: r.node_id,
        page_id: r.page_id,
        anchor: r.anchor,
        type: r.type,
        front: r.front,
        back: r.back,
        languages: r.languages,
        origin: r.origin,
        source_key: r.source_key,
      })),
    )
    // 23505: made by someone else meanwhile (or another tab); reload picks theirs up.
    if (error && error.code !== '23505') throw error
    if (!error) {
      added += chunk.length
      if (get().mapId === mapId)
        set({ cards: { ...get().cards, ...Object.fromEntries(chunk.map((c) => [c.id, c])) } })
    }
  }
  return added
}

export const useDeck = create<DeckState>((set, get) => ({
  mapId: null,
  status: 'idle',
  cards: {},
  progress: {},

  load: async (mapId) => {
    if (get().mapId !== mapId) set({ mapId, status: 'loading', cards: {}, progress: {} })
    const [cards, progress] = await Promise.all([
      supabase.from('cards').select(CARD_COLUMNS).eq('map_id', mapId),
      supabase.from('card_progress').select(PROGRESS_COLUMNS).eq('map_id', mapId),
    ])
    if (get().mapId !== mapId) return
    // Without the Phase 4 migration the tables do not exist yet: the map still works.
    if (cards.error || progress.error) return set({ status: 'error' })
    set({
      status: 'ready',
      cards: Object.fromEntries(cards.data.map((c) => [c.id, c])),
      progress: Object.fromEntries(progress.data.map((p) => [p.card_id, p])),
    })
  },

  syncMade: async (nodes) => {
    if (syncing) await syncing.catch(() => 0)
    const { mapId, status } = get()
    if (!mapId || status !== 'ready') return 0
    const drafts = missingCards(
      nodes.filter((n) => n.map_id === mapId),
      Object.values(get().cards),
    )
    if (!drafts.length) return 0
    syncing = insertDrafts(mapId, drafts, get, set)
    try {
      return await syncing
    } finally {
      syncing = null
    }
  },

  syncPageCards: async (pageId, drafts) => {
    const { mapId, status } = get()
    if (!mapId || status !== 'ready') return 0
    const existing = Object.values(get().cards).filter((c) => c.page_id === pageId)
    const diff = diffPageCards(drafts, existing)
    let changed = 0
    const now = new Date().toISOString()

    if (diff.insert.length > 0) {
      const rows: CardRow[] = diff.insert.map((d) => ({
        id: newId(),
        map_id: mapId,
        node_id: null,
        page_id: d.page_id,
        anchor: d.anchor,
        type: d.type,
        front: d.front,
        back: d.back,
        languages: d.languages,
        origin: d.origin,
        source_key: d.source_key,
        suspended: d.suspended,
        created_by: null,
        created_at: now,
        updated_at: now,
      }))
      for (let i = 0; i < rows.length; i += 100) {
        const chunk = rows.slice(i, i + 100)
        const { error } = await supabase.from('cards').insert(
          chunk.map((r) => ({
            id: r.id,
            map_id: r.map_id,
            node_id: null,
            page_id: r.page_id,
            anchor: r.anchor,
            type: r.type,
            front: r.front,
            back: r.back,
            languages: r.languages,
            origin: r.origin,
            source_key: r.source_key,
            suspended: r.suspended,
          })),
        )
        if (error && error.code !== '23505') throw error
        if (!error) {
          changed += chunk.length
          if (get().mapId === mapId) {
            set({ cards: { ...get().cards, ...Object.fromEntries(chunk.map((c) => [c.id, c])) } })
          }
        }
      }
    }

    for (const u of diff.update) {
      const cur = get().cards[u.id]
      if (!cur) continue
      const { error } = await supabase.from('cards').update(u.patch).eq('id', u.id)
      if (!error) {
        changed += 1
        set({ cards: { ...get().cards, [u.id]: { ...cur, ...u.patch, updated_at: now } } })
      }
    }

    if (diff.suspend.length > 0) {
      const { error } = await supabase
        .from('cards')
        .update({ suspended: true })
        .in('id', diff.suspend)
      if (!error) {
        changed += diff.suspend.length
        const next = { ...get().cards }
        for (const id of diff.suspend) {
          const cur = next[id]
          if (cur) next[id] = { ...cur, suspended: true, updated_at: now }
        }
        set({ cards: next })
      }
    }

    return changed
  },

  addDrafts: async (drafts) => {
    const { mapId } = get()
    if (!mapId || !drafts.length) return 0
    return insertDrafts(mapId, drafts, get, set)
  },

  addCard: async (card) => {
    const { mapId } = get()
    if (!mapId) throw new Error('no deck')
    const now = new Date().toISOString()
    const row: CardRow = {
      id: newId(),
      map_id: mapId,
      node_id: null,
      page_id: null,
      anchor: null,
      languages: [],
      origin: 'manual',
      source_key: null,
      suspended: false,
      created_by: null,
      created_at: now,
      updated_at: now,
      ...card,
    }
    const { error } = await supabase.from('cards').insert({
      id: row.id,
      map_id: row.map_id,
      node_id: row.node_id,
      page_id: row.page_id,
      anchor: row.anchor,
      type: row.type,
      front: row.front,
      back: row.back,
      languages: row.languages,
      origin: row.origin,
      source_key: row.source_key,
    })
    if (error) throw error
    set({ cards: { ...get().cards, [row.id]: row } })
    return row
  },

  updateCard: async (id, patch) => {
    const cur = get().cards[id]
    if (!cur) return
    set({ cards: { ...get().cards, [id]: { ...cur, ...patch } } })
    const { error } = await supabase.from('cards').update(patch).eq('id', id)
    if (error) {
      set({ cards: { ...get().cards, [id]: cur } })
      throw error
    }
  },

  removeCard: async (id) => {
    const cur = get().cards[id]
    if (!cur) return
    const made = cur.source_key !== null
    const next = { ...get().cards }
    if (made) next[id] = { ...cur, suspended: true }
    else Reflect.deleteProperty(next, id)
    set({ cards: next })
    const { error } = made
      ? await supabase.from('cards').update({ suspended: true }).eq('id', id)
      : await supabase.from('cards').delete().eq('id', id)
    if (error) {
      set({ cards: { ...get().cards, [id]: cur } })
      throw error
    }
  },

  resetProgress: async (id) => {
    const prev = get().progress[id]
    if (!prev) return
    get().restoreProgress(id, undefined)
    const { error } = await supabase
      .from('card_progress')
      .delete()
      .eq('card_id', id)
      .eq('user_id', prev.user_id)
    if (error) {
      get().restoreProgress(id, prev)
      throw error
    }
  },

  setProgress: (rows) =>
    set({
      progress: {
        ...get().progress,
        ...Object.fromEntries(
          rows.filter((p) => p.map_id === get().mapId).map((p) => [p.card_id, p]),
        ),
      },
    }),

  restoreProgress: (cardId, prev) => {
    const next = { ...get().progress }
    if (prev) next[cardId] = prev
    else Reflect.deleteProperty(next, cardId)
    set({ progress: next })
  },

  reset: () => set({ mapId: null, status: 'idle', cards: {}, progress: {} }),
}))
