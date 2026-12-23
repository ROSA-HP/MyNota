import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  PERMISSION_DENIED,
  admin,
  asAnon,
  asUser,
  createUser,
  errorCode,
  pool,
  resetData,
} from './helpers'

let owner: string, editor: string, viewer: string, stranger: string
let mapId: string, otherMapId: string
let folderId: string, pageId: string, otherFolderId: string
const token = 'pages-share-token-0123456789abcdefghijklmnopqrstuvwxyz'

const RLS = PERMISSION_DENIED

beforeAll(async () => {
  await resetData()
  owner = await createUser('p-owner@test.dev', { username: 'p_owner' })
  editor = await createUser('p-editor@test.dev', { username: 'p_editor' })
  viewer = await createUser('p-viewer@test.dev', { username: 'p_viewer' })
  stranger = await createUser('p-stranger@test.dev', { username: 'p_stranger' })

  mapId = (
    await admin(
      `insert into public.maps (owner_id, type, title, link_access, link_token) values ($1, 'notes', 'Biology Pages', 'view', $2) returning id`,
      [owner, token],
    )
  ).rows[0].id
  otherMapId = (
    await admin(
      `insert into public.maps (owner_id, type, title) values ($1, 'notes', 'Stranger Map') returning id`,
      [stranger],
    )
  ).rows[0].id

  await admin(
    `insert into public.map_members (map_id, user_id, role, invited_by) values ($1, $2, 'editor', $4), ($1, $3, 'viewer', $4)`,
    [mapId, editor, viewer, owner],
  )

  folderId = (
    await admin(
      `insert into public.pages (map_id, kind, title, created_by, updated_by) values ($1, 'folder', 'Week 1', $2, $2) returning id`,
      [mapId, owner],
    )
  ).rows[0].id
  pageId = (
    await admin(
      `insert into public.pages (map_id, parent_id, kind, title, body_text, word_count, content_json, created_by, updated_by)
       values ($1, $2, 'page', 'Membranes', 'Phospholipid bilayer', 2, '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb, $3, $3)
       returning id`,
      [mapId, folderId, owner],
    )
  ).rows[0].id
  otherFolderId = (
    await admin(
      `insert into public.pages (map_id, kind, title) values ($1, 'folder', 'Other Folder') returning id`,
      [otherMapId],
    )
  ).rows[0].id
})

afterAll(async () => {
  await resetData()
  await pool.end()
})

describe('pages RLS & hierarchy', () => {
  it('everyone on the map reads; strangers see nothing', async () => {
    for (const u of [owner, editor, viewer]) {
      const r = await asUser(u, (db) =>
        db.query('select id from public.pages where map_id = $1', [mapId]),
      )
      expect(r.rowCount).toBe(2)
    }
    const s = await asUser(stranger, (db) =>
      db.query('select id from public.pages where map_id = $1', [mapId]),
    )
    expect(s.rowCount).toBe(0)
  })

  it('owner and editor can create, update and delete; viewers and strangers cannot', async () => {
    for (const u of [owner, editor]) {
      await asUser(u, async (db) => {
        const ins = await db.query(
          `insert into public.pages (map_id, parent_id, kind, title, body_text, word_count)
           values ($1, $2, 'page', 'Osmosis', 'Water moves', 2) returning id, created_by`,
          [mapId, folderId],
        )
        expect(ins.rows[0].created_by).toBe(u)
        const upd = await db.query(
          `update public.pages set title = 'Osmosis v2' where id = $1`,
          [ins.rows[0].id],
        )
        expect(upd.rowCount).toBe(1)
        const del = await db.query(`delete from public.pages where id = $1`, [ins.rows[0].id])
        expect(del.rowCount).toBe(1)
      })
    }

    for (const u of [viewer, stranger]) {
      expect(
        await errorCode(
          asUser(u, (db) =>
            db.query(`insert into public.pages (map_id, title) values ($1, 'Blocked')`, [mapId]),
          ),
        ),
      ).toBe(RLS)
      const upd = await asUser(u, (db) =>
        db.query(`update public.pages set title = 'Hacked' where id = $1`, [pageId]),
      )
      expect(upd.rowCount).toBe(0)
      const del = await asUser(u, (db) =>
        db.query(`delete from public.pages where id = $1`, [pageId]),
      )
      expect(del.rowCount).toBe(0)
    }
  })

  it('requires parent to be a folder in the same map and rejects cycles and depth > 6', async () => {
    expect(
      await errorCode(
        asUser(owner, (db) =>
          db.query(
            `insert into public.pages (map_id, parent_id, kind, title) values ($1, $2, 'page', 'Cross map')`,
            [mapId, otherFolderId],
          ),
        ),
      ),
    ).toBe('23503')

    expect(
      await errorCode(
        asUser(owner, (db) =>
          db.query(
            `insert into public.pages (map_id, parent_id, kind, title) values ($1, $2, 'page', 'Under page')`,
            [mapId, pageId],
          ),
        ),
      ),
    ).toBe('23514')

    expect(
      await errorCode(
        asUser(owner, (db) =>
          db.query(`update public.pages set map_id = $1 where id = $2`, [otherMapId, folderId]),
        ),
      ),
    ).toBe(RLS)

    await asUser(owner, async (db) => {
      const f2 = (
        await db.query(
          `insert into public.pages (map_id, parent_id, kind, title) values ($1, $2, 'folder', 'D2') returning id`,
          [mapId, folderId],
        )
      ).rows[0].id
      const f3 = (
        await db.query(
          `insert into public.pages (map_id, parent_id, kind, title) values ($1, $2, 'folder', 'D3') returning id`,
          [mapId, f2],
        )
      ).rows[0].id
      const f4 = (
        await db.query(
          `insert into public.pages (map_id, parent_id, kind, title) values ($1, $2, 'folder', 'D4') returning id`,
          [mapId, f3],
        )
      ).rows[0].id
      const f5 = (
        await db.query(
          `insert into public.pages (map_id, parent_id, kind, title) values ($1, $2, 'folder', 'D5') returning id`,
          [mapId, f4],
        )
      ).rows[0].id
      const p6 = (
        await db.query(
          `insert into public.pages (map_id, parent_id, kind, title) values ($1, $2, 'folder', 'D6') returning id`,
          [mapId, f5],
        )
      ).rows[0].id

      // A failed statement ends the transaction, so each one gets a savepoint.
      await db.query('savepoint s')
      expect(
        await errorCode(
          db.query(
            `insert into public.pages (map_id, parent_id, kind, title) values ($1, $2, 'page', 'D7')`,
            [mapId, p6],
          ),
        ),
      ).toBe('23514')

      await db.query('rollback to savepoint s')
      expect(
        await errorCode(
          db.query(`update public.pages set parent_id = $1 where id = $2`, [f2, folderId]),
        ),
      ).toBe('23514')

      await db.query('rollback to savepoint s')
      await db.query(`delete from public.pages where id = $1`, [f2])
    })
  })
})

describe('pages topic & sharing', () => {
  it('recognizes map:<id>:pages in live_topic_map', async () => {
    const res = await asUser(owner, (db) =>
      db.query(`select public.live_topic_map($1) as m`, [`map:${mapId}:pages`]),
    )
    expect(res.rows[0].m).toBe(mapId)
  })

  it('link_open includes pages for anonymous visitors and copy_map duplicates page hierarchy', async () => {
    const view = await asAnon((db) => db.query(`select public.link_open($1) as v`, [token]))
    const payload = view.rows[0].v as { pages: Array<{ id: string; title: string }> }
    expect(payload.pages).toHaveLength(2)
    expect(payload.pages.map((p) => p.title)).toEqual(['Week 1', 'Membranes'])

    // One transaction: asUser() rolls back at the end, copy included.
    const copiedPages = await asUser(stranger, async (db) => {
      const copyRes = await db.query(`select public.copy_map(null, $1) as id`, [token])
      return db.query(
        `select id, parent_id, kind, title, body_text from public.pages where map_id = $1 order by kind desc`,
        [copyRes.rows[0].id],
      )
    })
    expect(copiedPages.rowCount).toBe(2)
    const copiedFolder = copiedPages.rows.find((p) => p.kind === 'folder')
    const copiedPage = copiedPages.rows.find((p) => p.kind === 'page')
    expect(copiedFolder?.id).not.toBe(folderId)
    expect(copiedPage?.parent_id).toBe(copiedFolder?.id)
  })
})
