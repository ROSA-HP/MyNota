import { z } from 'zod'
import type { PageBoardJson, PageJsonContent, PageKind, PageOutlineItem, PageRow, PageSettings } from '@/lib/database.types'

export const MAX_PAGE_DEPTH = 6
export const MAX_PAGE_TITLE = 200
export const MAX_PAGE_BODY_CHARS = 300_000
export const MAX_PAGE_CONTENT_BYTES = 3_145_728

export const EMPTY_PAGE_DOC: PageJsonContent = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}

export type PageSaveState = 'saved' | 'saving' | 'pending' | 'error'

export interface PageTreeNode {
  row: PageRow
  depth: number
  children: PageTreeNode[]
}

export interface PageSnapshotPayload {
  id: string
  title: string
  outline: PageOutlineItem[]
  body_text: string
  content_json: PageJsonContent | null
  /** Undefined: leave the stored copy as it is. */
  board_json?: PageBoardJson | null
  word_count: number
}

export const pageKindSchema = z.enum(['page', 'folder', 'sketch'])

export const pageOutlineItemSchema = z.object({
  uid: z.string(),
  level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  text: z.string(),
})

export const pageRowSchema = z.object({
  id: z.string().uuid(),
  map_id: z.string().uuid(),
  parent_id: z.string().uuid().nullable(),
  sort_order: z.number().int(),
  kind: pageKindSchema,
  title: z.string().max(MAX_PAGE_TITLE),
  icon: z.string().max(40).nullable(),
  settings: z.record(z.string(), z.unknown()),
  outline: z.array(pageOutlineItemSchema),
  body_text: z.string(),
  content_json: z.record(z.string(), z.unknown()).nullable(),
  board_json: z.record(z.string(), z.unknown()).nullable().optional(),
  word_count: z.number().int().min(0),
  created_by: z.string().uuid().nullable(),
  updated_by: z.string().uuid().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})

export type { PageJsonContent, PageKind, PageOutlineItem, PageRow, PageSettings }
