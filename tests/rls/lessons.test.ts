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

let owner: string, viewer: string, stranger: string
let physics: string, biology: string
let mapId: string, pageId: string

const id = async (sql: string, params: unknown[]) =>
  ((await admin<{ id: string }>(sql, params)).rows[0] as { id: string }).id
const lessons = (user: string) =>
  asUser(
    user,
    async (db) =>
      (
        await db.query(
          'select id, title, map_title, subject_id, subject_name from public.lessons order by title',
        )
      ).rows as Array<Record<string, string | null>>,
  )

beforeAll(async () => {
  await resetData()
  owner = await createUser('l-owner@test.dev', { username: 'l_owner' })
  viewer = await createUser('l-viewer@test.dev', { username: 'l_viewer' })
  stranger = await createUser('l-stranger@test.dev', { username: 'l_stranger' })
  physics = await id(
    `insert into public.subjects (owner_id, name) values ($1, 'Physics') returning id`,
    [owner],
  )
  biology = await id(
    `insert into public.subjects (owner_id, name) values ($1, 'Biology') returning id`,
    [owner],
  )
  mapId = await id(
    `insert into public.maps (owner_id, subject_id, type, title) values ($1, $2, 'notes', 'Optics') returning id`,
    [owner, physics],
  )
  await admin(
    `insert into public.map_members (map_id, user_id, role, invited_by) values ($1, $2, 'viewer', $3)`,
    [mapId, viewer, owner],
  )
  const folder = await id(
    `insert into public.pages (map_id, kind, title) values ($1, 'folder', 'Week 1') returning id`,
    [mapId],
  )
  pageId = await id(
    `insert into public.pages (map_id, parent_id, kind, title) values ($1, $2, 'page', 'Diffraction') returning id`,
    [mapId, folder],
  )
  await admin(
    `insert into public.pages (map_id, kind, title, deleted_at) values ($1, 'page', 'In the trash', now())`,
    [mapId],
  )
})

afterAll(() => pool.end())

describe('lessons under their subject', () => {
  it('lists pages with subject and map, without folders and deleted pages', async () => {
    expect(await lessons(owner)).toEqual([
      {
        id: pageId,
        title: 'Diffraction',
        map_title: 'Optics',
        subject_id: physics,
        subject_name: 'Physics',
      },
    ])
  })

  it('shows a shared lesson without the name of the owner’s subject', async () => {
    expect(await lessons(viewer)).toEqual([
      expect.objectContaining({ id: pageId, subject_name: null }),
    ])
  })

  it('is empty for strangers and closed to visitors', async () => {
    expect(await lessons(stranger)).toEqual([])
    expect(await errorCode(asAnon((db) => db.query('select id from public.lessons')))).toBe(
      PERMISSION_DENIED,
    )
  })

  it('cannot be written', async () => {
    const NOT_UPDATABLE = '55000'
    expect(
      await errorCode(asUser(owner, (db) => db.query(`update public.lessons set title = 'x'`))),
    ).toBe(NOT_UPDATABLE)
    expect(await errorCode(asUser(owner, (db) => db.query('delete from public.lessons')))).toBe(
      NOT_UPDATABLE,
    )
  })

  it('moves along when its map gets another subject, and stays when the subject is deleted', async () => {
    await admin('update public.maps set subject_id = $2 where id = $1', [mapId, biology])
    expect((await lessons(owner))[0]).toMatchObject({
      subject_id: biology,
      subject_name: 'Biology',
    })
    await admin('delete from public.subjects where id = $1', [biology])
    expect((await lessons(owner))[0]).toMatchObject({
      id: pageId,
      subject_id: null,
      subject_name: null,
    })
  })
})
