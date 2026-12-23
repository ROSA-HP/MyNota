import Dexie, { type EntityTable } from 'dexie'

/** Files of the in-browser stand-in for Supabase (`localSupabase.ts`); not used with a real project. */
class LocalMediaDb extends Dexie {
  files!: EntityTable<{ path: string; blob: Blob }, 'path'>
  constructor() {
    super('mynota-local-media')
    this.version(1).stores({ files: 'path' })
  }
}
const db = new LocalMediaDb()

export const localStorageApi = {
  from: () => ({
    upload: async (path: string, blob: Blob) => {
      await db.files.put({ path, blob })
      return { data: { path }, error: null }
    },
    remove: async (paths: string[]) => {
      await db.files.bulkDelete(paths)
      return { data: [], error: null }
    },
  }),
}

export async function localSignedUrls(
  rows: ReadonlyArray<{ id: string; path: string }>,
): Promise<Record<string, string>> {
  const urls: Record<string, string> = {}
  for (const row of rows) {
    const file = await db.files.get(row.path)
    if (file) urls[row.id] = URL.createObjectURL(file.blob)
  }
  return urls
}
