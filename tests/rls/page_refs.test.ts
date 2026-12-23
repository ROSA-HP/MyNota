import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  admin,
  asAnon,
  asUser,
  createUser,
  pool,
  resetData,
} from './helpers'

let owner: string, editor: string, viewer: string, stranger: string
let mapId: string, pageA: string, pageB: string

beforeAll(async () => {
  await resetData()
  owner = await createUser('pr-owner@test.dev', { username: 'pr_owner' })
  editor = await createUser('pr-editor@test.dev', { username: 'pr_editor' })
  viewer = await createUser('pr-viewer@test.dev', { username: 'pr_viewer' })
  stranger = await createUser('pr-stranger@test.dev', { username: 'pr_stranger' })

  mapId = (
    await admin(
      `insert into public.maps (owner_id, type, title) values ($1, 'notes', 'Backlinks Map') returning id`,
      [owner],
    )
  ).rows[0].id

  await admin(
    `insert into public.map_members (map_id, user_id, role, invited_by) values ($1, $2, 'editor', $4), ($1, $3, 'viewer', $4)`,
    [mapId, editor, viewer, owner],
  )

  pageA = (
    await admin(
      `insert into public.pages (map_id, title, body_text, created_by, updated_by)
       values ($1, 'Target Page', 'Target summary', $2, $2) returning id`,
      [mapId, owner],
    )
  ).rows[0].id

  pageB = (
    await admin(
      `insert into public.pages (map_id, title, body_text, created_by, updated_by)
       values ($1, 'Source Page', 'Points to Target Page', $2, $2) returning id`,
      [mapId, owner],
    )
  ).rows[0].id
})

afterAll(async () => {
  await pool.end()
})

describe('page_refs RLS and page_backlinks()', () => {
  it('allows owner/editor writes, viewer read-only, blocks outsiders and anon', async () => {
    await asUser(owner, async (c) => {
      await c.query(
        `insert into public.page_refs (map_id, page_id, target_kind, target_id, target_uid)
         values ($1, $2, 'page', $3, '')`,
        [mapId, pageB, pageA],
      )
    })

    // asUser() rolls back at the end, so the row the viewer reads is saved here.
    await admin(
      `insert into public.page_refs (map_id, page_id, target_kind, target_id, target_uid)
       values ($1, $2, 'page', $3, '')`,
      [mapId, pageB, pageA],
    )

    await asUser(viewer, async (c) => {
      const bl = await c.query<{ page_id: string }>(
        `select page_id from public.page_backlinks($1, 'page', $2, '')`,
        [mapId, pageA],
      )
      expect(bl.rows).toHaveLength(1)
      expect(bl.rows[0]?.page_id).toBe(pageB)

      await expect(
        c.query(
          `insert into public.page_refs (map_id, page_id, target_kind, target_id, target_uid)
           values ($1, $2, 'node', gen_random_uuid(), '')`,
          [mapId, pageB],
        ),
      ).rejects.toThrow()
    })

    await asUser(stranger, async (c) => {
      const res = await c.query(`select * from public.page_refs where map_id = $1`, [mapId])
      expect(res.rows).toHaveLength(0)
    })

    await asAnon(async (c) => {
      await expect(
        c.query(`select * from public.page_refs where map_id = $1`, [mapId]),
      ).rejects.toThrow()
    })
  })
})
