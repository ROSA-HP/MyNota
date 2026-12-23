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
  type Db,
} from './helpers'

let owner: string, editor: string, viewer: string, outsider: string
let mapId: string, otherMapId: string, pageId: string, otherPageId: string
const token = 'media-share-token-0123456789abcdefghijklmnopqrstuvwxyz'
const sha = (c: string) => c.repeat(64)

const id = async (sql: string, args: unknown[]) =>
  ((await admin(sql, args)).rows[0] as { id: string }).id

type Reserved = { id: string; path: string; reused: boolean }
const reserve = async (
  db: Db,
  over: { map?: string; page?: string; bytes?: number; sha?: string; mime?: string } = {},
): Promise<Reserved> =>
  (
    await db.query('select public.media_reserve($1, $2, $3, 800, 600, $4, $5) as r', [
      over.map ?? mapId,
      over.page ?? pageId,
      over.bytes ?? 1000,
      over.sha ?? sha('a'),
      over.mime ?? 'image/webp',
    ])
  ).rows[0].r as Reserved
const upload = (db: Db, path: string, size = 1000) =>
  db.query(`insert into storage.objects (bucket_id, name, metadata) values ('page-media', $1, $2)`, [
    path,
    JSON.stringify({ size }),
  ])
/** A stored picture, committed. */
async function stored(hash: string, map = mapId, page = pageId, by = owner, age = '0 hours') {
  const media = await id(
    `insert into public.page_media (map_id, page_id, path, mime, bytes, width, height, sha256, created_by, created_at)
     values ($1::uuid, $2::uuid, $1::uuid || '/' || $2::uuid || '/' || gen_random_uuid() || '.webp', 'image/webp', 1000, 10, 10, $3, $4, now() - $5::interval)
     returning id`,
    [map, page, hash, by, age],
  )
  const path = (await admin('select path from public.page_media where id = $1', [media])).rows[0].path as string
  await admin(`insert into storage.objects (bucket_id, name, metadata) values ('page-media', $1, '{"size":1000}')`, [path])
  return { id: media, path }
}

/** Inserts too: resetData() empties the settings along with the accounts. */
const setting = (key: string, value: string) =>
  admin(
    `insert into public.app_settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`,
    [key, value],
  )

beforeAll(async () => {
  await resetData()
  owner = await createUser('m-owner@test.dev', { username: 'm_owner' })
  editor = await createUser('m-editor@test.dev', { username: 'm_editor' })
  viewer = await createUser('m-viewer@test.dev', { username: 'm_viewer' })
  outsider = await createUser('m-outsider@test.dev', { username: 'm_outsider' })
  mapId = await id(
    `insert into public.maps (owner_id, type, title, link_access, link_token) values ($1, 'notes', 'Cells', 'view', $2) returning id`,
    [owner, token],
  )
  otherMapId = await id(`insert into public.maps (owner_id, type, title) values ($1, 'notes', 'Other') returning id`, [outsider])
  await admin(
    `insert into public.map_members (map_id, user_id, role, invited_by) values ($1, $2, 'editor', $4), ($1, $3, 'viewer', $4)`,
    [mapId, editor, viewer, owner],
  )
  const page = `insert into public.pages (map_id, kind, title) values ($1, 'page', 'Organelles') returning id`
  pageId = await id(page, [mapId])
  otherPageId = await id(page, [otherMapId])
})
afterAll(async () => {
  await resetData()
  await pool.end()
})

describe('media_reserve', () => {
  it('lets owner and editor reserve and upload, and nobody else', async () => {
    for (const who of [owner, editor])
      await asUser(who, async (db) => {
        const r = await reserve(db)
        expect(r.reused).toBe(false)
        expect(r.path).toBe(`${mapId}/${pageId}/${r.id}.webp`)
        await upload(db, r.path)
        expect((await reserve(db)).reused).toBe(true)
      })
    for (const who of [viewer, outsider])
      expect(await asUser(who, (db) => errorCode(reserve(db)))).toBe(PERMISSION_DENIED)
    expect(await asAnon((db) => errorCode(reserve(db)))).toBe(PERMISSION_DENIED)
  })

  it('refuses other types, sizes and pages of another map', async () => {
    const code = (over: Parameters<typeof reserve>[1]) => asUser(owner, (db) => errorCode(reserve(db, over)))
    expect(await code({ mime: 'image/svg+xml' })).toBe('MN400')
    expect(await code({ bytes: 2_097_153 })).toBe('MN400')
    expect(await code({ bytes: 0 })).toBe('MN400')
    expect(await code({ sha: 'nope' })).toBe('MN400')
    expect(await code({ page: otherPageId })).toBe('MN404')
  })

  it('stops at the person’s and the map’s space, counting what was really stored', async () => {
    await setting('media.user_quota_bytes', '3000')
    await asUser(owner, async (db) => {
      const r = await reserve(db, { bytes: 10 })
      await upload(db, r.path, 2500)
      expect(await errorCode(reserve(db, { sha: sha('b'), bytes: 1000 }))).toBe('MN413')
    })
    await setting('media.user_quota_bytes', '104857600')
    await setting('media.map_quota_bytes', '1500')
    await asUser(editor, async (db) => {
      await reserve(db)
      expect(await errorCode(reserve(db, { sha: sha('b') }))).toBe('MN413')
    })
    await setting('media.map_quota_bytes', '314572800')
  })

  it('can be switched off, and gives space back when an upload failed', async () => {
    await asUser(owner, async (db) => {
      const r = await reserve(db)
      await db.query('select public.media_release($1)', [r.id])
      expect((await db.query('select 1 from public.page_media')).rowCount).toBe(0)
      const again = await reserve(db)
      await upload(db, again.path)
      await db.query('select public.media_release($1)', [again.id])
      expect((await db.query('select 1 from public.page_media')).rowCount).toBe(1)
    })
    await setting('features.images', 'false')
    expect(await asUser(owner, (db) => errorCode(reserve(db)))).toBe('MN403')
    await setting('features.images', 'true')
  })
})

describe('who sees and removes files', () => {
  it('guards the table and the bucket', async () => {
    const pic = await stored(sha('c'))
    const rows = (who: string) =>
      asUser(who, async (db) => [
        (await db.query('select id from public.page_media')).rowCount,
        (await db.query(`select id from storage.objects where bucket_id = 'page-media'`)).rowCount,
      ])
    for (const who of [owner, editor, viewer]) expect(await rows(who)).toEqual([1, 1])
    expect(await rows(outsider)).toEqual([0, 0])

    // Only a reserved path can be written, whatever the role.
    const free = `${mapId}/${pageId}/11111111-1111-4111-8111-111111111111.webp`
    for (const who of [owner, viewer, outsider])
      expect(await asUser(who, (db) => errorCode(upload(db, free)))).toBe(PERMISSION_DENIED)
    // The table is never written directly.
    expect(
      await asUser(owner, (db) => errorCode(db.query('update public.page_media set bytes = 1 where id = $1', [pic.id]))),
    ).toBe(PERMISSION_DENIED)

    const drop = (who: string) =>
      asUser(who, async (db) => (await db.query('delete from storage.objects where name = $1', [pic.path])).rowCount)
    expect(await drop(viewer)).toBe(0)
    expect(await drop(outsider)).toBe(0)
    expect(await drop(editor)).toBe(1)
    expect(await asUser(viewer, (db) => errorCode(db.query('select public.media_delete($1)', [pic.id])))).toBe('MN404')
    expect(await asUser(editor, (db) => errorCode(db.query('select public.media_delete($1)', [pic.id])))).toBeNull()
  })

  it('gives paths to members and link visitors, for this map only', async () => {
    const mine = await stored(sha('d'))
    const theirs = await stored(sha('d'), otherMapId, otherPageId, outsider)
    const ids = [mine.id, theirs.id]
    const paths = async (db: Db, link: string | null) =>
      (await db.query('select path from public.media_paths($1, $2)', [ids, link])).rows.map((r) => r.path as string)
    expect(await asUser(viewer, (db) => paths(db, null))).toEqual([mine.path])
    expect(await asUser(outsider, (db) => paths(db, null))).toEqual([theirs.path])
    const byLink = await admin('select path from public.media_paths($1, $2)', [ids, token])
    expect(byLink.rows).toEqual([{ path: mine.path }])
    expect(await errorCode(admin('select * from public.media_paths($1, $2)', [ids, `${token}x`]))).toBe('MN404')
    expect(await errorCode(admin('select * from public.media_paths($1)', [Array(51).fill(mine.id)]))).toBe('MN400')
    await admin(`update public.maps set link_expires_at = now() - interval '1 minute' where id = $1`, [mapId])
    expect(await errorCode(admin('select * from public.media_paths($1, $2)', [ids, token]))).toBe('MN410')
    await admin(`update public.maps set link_expires_at = null where id = $1`, [mapId])
    expect(await asAnon((db) => errorCode(paths(db, token)))).toBe(PERMISSION_DENIED)
  })
})

describe('cleaning up', () => {
  const take = async () =>
    (await admin('select path from public.media_gc_take()')).rows.map((r) => (r as { path: string }).path)

  it('waits a day after a picture stopped being used, and never touches one in use', async () => {
    await admin('delete from public.page_media')
    await admin('delete from public.media_trash')
    const used = await stored(sha('e'), mapId, pageId, owner, '3 days')
    const onBoard = await stored(sha('f'), mapId, pageId, owner, '3 days')
    const unused = await stored(sha('1'), mapId, pageId, owner, '3 days')
    const fresh = await stored(sha('2'), mapId, pageId, owner)
    await admin(`update public.pages set content_json = $2, board_json = $3 where id = $1`, [
      pageId,
      JSON.stringify({ type: 'doc', content: [{ type: 'image', attrs: { mediaId: used.id } }] }),
      JSON.stringify({ v: 1, items: [{ id: 'x', mediaId: onBoard.id }] }),
    ])
    expect(await take()).toEqual([])
    expect(await take()).toEqual([])
    await admin(`update public.page_media set unused_since = now() - interval '25 hours' where unused_since is not null`)
    expect(await take()).toEqual([unused.path])
    await admin('select public.media_gc_done($1)', [[unused.path]])
    expect(await take()).toEqual([])
    const left = (await admin('select id from public.page_media where deleted_at is null')).rows.map(
      (r) => (r as { id: string }).id,
    )
    expect(left.sort()).toEqual([used.id, onBoard.id, fresh.id].sort())
  })

  it('does not lose files when a whole map goes', async () => {
    const pic = await stored(sha('3'), otherMapId, otherPageId, outsider)
    await admin('delete from public.maps where id = $1', [otherMapId])
    expect(await take()).toContain(pic.path)
    expect(await asUser(owner, (db) => errorCode(db.query('select * from public.media_gc_take()')))).toBe(PERMISSION_DENIED)
  })
})

describe('board_json', () => {
  it('is written by editors, limited in size, copied, searchable and shown to link visitors', async () => {
    const board = { v: 1, items: [{ id: 'c1', type: 'text', doc: { type: 'doc', content: [] } }] }
    await asUser(editor, async (db) => {
      await db.query('update public.pages set board_json = $2 where id = $1', [pageId, JSON.stringify(board)])
      const copy = (await db.query('select public.copy_map($1) as id', [mapId])).rows[0].id as string
      const rows = await db.query('select board_json from public.pages where map_id = $1', [copy])
      expect(rows.rows[0].board_json).toEqual(board)
      expect(await errorCode(db.query(`update public.pages set board_json = '[]' where id = $1`, [pageId]))).toBe('23514')
    })
    await admin('update public.pages set board_json = $2 where id = $1', [pageId, JSON.stringify(board)])
    await asAnon(async (db) => {
      const open = (await db.query('select public.link_open($1) as v', [token])).rows[0].v
      expect(open.pages[0].board_json).toEqual(board)
    })
  })
})
