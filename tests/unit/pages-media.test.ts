import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import type { PageJsonContent } from '@/lib/database.types'
import { buildBoardJson, seedBoardFromJson } from '@/features/pages/board/boardSnapshot'
import { diffPageCards, pageCardDrafts } from '@/features/pages/cards/pageCardDrafts'
import { getPageSchema } from '@/features/pages/editor/extensions'
import { sanitizePastedHtml } from '@/features/pages/editor/paste'
import { parsePictureData } from '@/features/pages/media/ImageNode'
import {
  coverForLabel,
  coverOrder,
  cropFromShown,
  labelsUnder,
  rectToOriginal,
  rectToShown,
  renumber,
  shownAspect,
  simplifyPolygon,
  toOriginal,
  toShown,
} from '@/features/pages/media/imageGeometry'
import { ImageError, fitSide, pixelsLookFlat, processImage, sniffImage, type ProcessDeps } from '@/features/pages/media/imageProcess'
import {
  addCover,
  addLabel,
  copyExtras,
  patchLabel,
  prepareExtras,
  readExtras,
  removeLabels,
  setCoverCards,
} from '@/features/pages/media/imgxDoc'
import { pickEvictions } from '@/features/pages/media/mediaCache'
import { altFromLabels, MAX_COVERS, MAX_LABELS, type ImageCover, type ImageLabel } from '@/features/pages/media/mediaTypes'
import { cardFaces, imageToken, partsToText, withoutImages } from '@/features/study/cardFace'
import { buildCsp } from '../../server/csp'
import { handleSign, MAX_IDS, type SignDeps } from '../../supabase/functions/media-sign/handler'

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const file = (head: number[], size = 64) => {
  const bytes = new Uint8Array(size)
  bytes.set(head)
  return new Blob([bytes])
}
const label = (id: string, more: Partial<ImageLabel> = {}): ImageLabel => ({
  id,
  x: 0.4,
  y: 0.5,
  tx: 0.2,
  ty: 0.3,
  style: 'pin',
  text: id,
  color: 'palette',
  size: 'normal',
  ...more,
})
const cover = (id: string, more: Partial<ImageCover> = {}): ImageCover => ({
  id,
  shape: 'rect',
  x: 0.1,
  y: 0.2,
  w: 0.2,
  h: 0.1,
  fill: 'solid',
  opacity: 1,
  ...more,
})

describe('preparing a picture', () => {
  it('knows the three types by their first bytes only', () => {
    expect(sniffImage(new Uint8Array(PNG))).toBe('image/png')
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(sniffImage(new TextEncoder().encode('RIFF....WEBP'))).toBe('image/webp')
    for (const other of ['<svg xmlns=""/>', 'GIF89a', '....ftypheic', 'RIFF....WAVE'])
      expect(sniffImage(new TextEncoder().encode(other))).toBeNull()
  })

  /** Pretends each encoded file has `size(w, q)` bytes. */
  const deps = (
    width: number,
    height: number,
    size: (w: number, q: number) => number,
    opts: { webp?: boolean; flat?: boolean } = {},
  ): ProcessDeps & { calls: string[] } => {
    const calls: string[] = []
    return {
      calls,
      decode: () =>
        Promise.resolve({
          width,
          height,
          surface: {
            encode: (w, h, mime, q, opaque) => {
              calls.push(`${w}x${h} ${mime} ${q} ${opaque}`)
              const type = mime === 'image/webp' && opts.webp === false ? 'image/png' : mime
              return Promise.resolve(new Blob([new Uint8Array(size(w, q))], { type }))
            },
            looksFlat: () => opts.flat ?? false,
          },
        }),
    }
  }

  it('shrinks to 2000 px and writes WebP', async () => {
    const d = deps(4000, 3000, () => 500)
    const out = await processImage(file(PNG), { deps: d })
    expect(out).toMatchObject({ mime: 'image/webp', width: 2000, height: 1500 })
    expect(out.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(fitSide(300, 200, 2000)).toEqual({ w: 300, h: 200 })
  })

  it('lowers the quality first, then the size', async () => {
    const d = deps(2000, 1000, (w, q) => (w > 1700 ? 5000 : q < 0.7 ? 900 : 5000))
    const out = await processImage(file(PNG), { deps: d, maxBytes: 1000 })
    expect(out.width).toBe(1600)
    expect(d.calls[0]).toContain('0.82')
  })

  it('uses JPEG on white for photos and PNG for drawings when WebP cannot be written', async () => {
    const photo = deps(100, 100, () => 50, { webp: false })
    expect((await processImage(file(PNG), { deps: photo })).mime).toBe('image/jpeg')
    expect(photo.calls.at(-1)).toMatch(/jpeg .* true$/)
    const drawing = deps(100, 100, () => 50, { webp: false, flat: true })
    expect((await processImage(file(PNG), { deps: drawing })).mime).toBe('image/png')
  })

  it('refuses with a reason', async () => {
    const why = async (blob: Blob, d = deps(100, 100, () => 50)) => {
      const e: unknown = await processImage(blob, { deps: d, maxBytes: 1000 }).catch((x: unknown) => x)
      return e instanceof ImageError ? e.problem : 'none'
    }
    expect(await why(new Blob(['<svg/>'], { type: 'image/png' }))).toBe('type')
    expect(await why(file(PNG, 12 * 1024 * 1024 + 1))).toBe('too_big')
    expect(await why(file(PNG), deps(8001, 10, () => 50))).toBe('too_large_side')
    expect(await why(file(PNG), deps(100, 100, () => 5000))).toBe('cannot_shrink')
    expect(await why(file(PNG), { calls: [], decode: () => Promise.reject(new Error('bad')) })).toBe('damaged')
  })

  it('tells drawings from photos', () => {
    expect(pixelsLookFlat([10, 20, 30, 255, 10, 20, 30, 255])).toBe(true)
    expect(pixelsLookFlat([10, 20, 30, 0])).toBe(true)
    const noisy = Array.from({ length: 4 * 400 }, (_, i) => (i % 4 === 3 ? 255 : Math.floor(128 + 127 * Math.sin(i * 1.7 + i * i * 0.013))))
    expect(pixelsLookFlat(noisy)).toBe(false)
  })
})

describe('positions on a picture', () => {
  const crop = { x: 0.1, y: 0.2, w: 0.5, h: 0.6 }

  it.each([0, 90, 180, 270] as const)('come back the same through crop and %i° rotation', (rot) => {
    const p = toOriginal(toShown({ x: 0.3, y: 0.4 }, crop, rot), crop, rot)
    expect(p.x).toBeCloseTo(0.3)
    expect(p.y).toBeCloseTo(0.4)
    const r = rectToOriginal(rectToShown({ x: 0.2, y: 0.3, w: 0.1, h: 0.2 }, crop, rot), crop, rot)
    expect([r.x, r.y, r.w, r.h].map((n) => +n.toFixed(6))).toEqual([0.2, 0.3, 0.1, 0.2])
  })

  it('puts the top left corner top right after a quarter turn', () => {
    expect(toShown({ x: 0, y: 0 }, null, 90)).toEqual({ x: 1, y: 0 })
    expect(shownAspect(200, 100, null, 90)).toBe(0.5)
  })

  it('crops the original, however it is turned', () => {
    const c = cropFromShown({ x: 0.5, y: 0, w: 0.5, h: 1 }, null, 90)
    expect(c && [c.x, c.y, c.w, c.h].map((n) => +n.toFixed(6))).toEqual([0, 0, 1, 0.5])
    expect(cropFromShown({ x: 0, y: 0, w: 1, h: 1 }, null, 0)).toBeNull()
  })

  it('keeps a drawn outline within 40 points', () => {
    const ring = Array.from({ length: 500 }, (_, i) => ({
      x: 0.5 + 0.3 * Math.cos((i / 500) * 2 * Math.PI),
      y: 0.5 + 0.3 * Math.sin((i / 500) * 2 * Math.PI),
    }))
    const out = simplifyPolygon(ring)
    expect(out.length).toBeLessThanOrEqual(40)
    expect(out.length).toBeGreaterThan(8)
    expect(Math.max(...out.map((p) => p.x))).toBeCloseTo(0.8, 1)
  })

  it('numbers labels without gaps and orders covers by reading direction', () => {
    const labels = [label('a', { style: 'number', n: 4 }), label('b', { style: 'number', n: 1 }), label('c')]
    expect([...renumber(labels)]).toEqual([['b', 1], ['a', 2]])
    const row = [cover('right', { x: 0.7 }), cover('left', { y: 0.21 }), cover('below', { y: 0.6 })]
    expect(coverOrder(row, null, 0).map((c) => c.id)).toEqual(['left', 'right', 'below'])
    expect(coverOrder(row, null, 0, true).map((c) => c.id)).toEqual(['right', 'left', 'below'])
  })

  it.each([0, 90] as const)('covers the words of a label at %i°', (rot) => {
    const l = label('Mitochondrion', { tx: 0.3, ty: 0.6 })
    const c = coverForLabel(l, 'c', null, rot, 1.5)
    expect(labelsUnder([l, label('other', { tx: 0.9, ty: 0.05 })], [c])).toEqual(new Set(['Mitochondrion']))
    const seen = rectToShown(c, null, rot)
    expect(seen.w).toBeGreaterThan(seen.h)
  })

  it('describes the picture by its labels', () => {
    expect(altFromLabels([label('Nucleus'), label('Membrane')], 'Diagram with labels:')).toBe(
      'Diagram with labels: 1 Nucleus, 2 Membrane',
    )
  })
})

const imageDoc = (uid: string, attrs: Record<string, unknown> = {}): PageJsonContent => ({
  type: 'doc',
  content: [{ type: 'image', attrs: { uid, ...attrs } }],
})
const withPicture = () => {
  const doc = new Y.Doc()
  const img = new Y.XmlElement('image')
  img.setAttribute('uid', 'img1')
  doc.getXmlFragment('content').insert(0, [img])
  prepareExtras(doc, 'img1')
  return doc
}
const join = (a: Y.Doc, b: Y.Doc) => {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
}

describe('labels and covers in the shared document', () => {
  it('merge when two people add and edit at once', () => {
    const a = withPicture()
    const b = new Y.Doc()
    join(a, b)
    addLabel(a, 'img1', label('one'))
    addCover(b, 'img1', cover('c1'))
    addLabel(b, 'img1', label('two'))
    join(a, b)
    expect(readExtras(a, 'img1')).toEqual(readExtras(b, 'img1'))
    expect(readExtras(a, 'img1').labels.map((l) => l.id).sort()).toEqual(['one', 'two'])
    patchLabel(a, 'img1', 'one', { text: 'Nucleus' })
    patchLabel(b, 'img1', 'one', { x: 0.9 })
    join(a, b)
    expect(readExtras(b, 'img1').labels.find((l) => l.id === 'one')).toMatchObject({ text: 'Nucleus', x: 0.9 })
  })

  it('a deleted label stays deleted while someone edits it', () => {
    const a = withPicture()
    addLabel(a, 'img1', label('one'))
    const b = new Y.Doc()
    join(a, b)
    removeLabels(a, 'img1', ['one'])
    patchLabel(b, 'img1', 'one', { text: 'late' })
    join(a, b)
    expect(readExtras(a, 'img1').labels).toEqual([])
    expect(readExtras(b, 'img1').labels).toEqual([])
  })

  it('stops at 40 labels and 60 covers', () => {
    const doc = withPicture()
    for (let i = 0; i < MAX_LABELS; i += 1) expect(addLabel(doc, 'img1', label(`l${i}`))).toBe(true)
    expect(addLabel(doc, 'img1', label('more'))).toBe(false)
    for (let i = 0; i < MAX_COVERS; i += 1) addCover(doc, 'img1', cover(`c${i}`))
    expect(addCover(doc, 'img1', cover('more'))).toBe(false)
  })

  it('are saved for a page that is no board, and come back', () => {
    const doc = withPicture()
    addLabel(doc, 'img1', label('one'))
    addCover(doc, 'img1', cover('c1', { note: 'hello' }))
    copyExtras(doc, 'img1', 'gone')
    const json = buildBoardJson(doc)
    expect(json).toMatchObject({ items: [] })
    // Only pictures that are on the page.
    expect(Object.keys(json?.imgx ?? {})).toEqual(['img1'])
    const back = withPicture()
    seedBoardFromJson(back, getPageSchema(), json)
    expect(readExtras(back, 'img1')).toEqual(readExtras(doc, 'img1'))
    expect(buildBoardJson(withPicture())).toBeNull()
  })
})

describe('pasting', () => {
  it('keeps the checked settings of our own pictures and drops foreign ones', () => {
    const own = `<figure data-picture='${JSON.stringify({ w: 500, frame: 'tape', rot: 90, mediaId: 'javascript:1' })}'><img src=x onerror=alert(1)></figure>`
    const html = sanitizePastedHtml(own)
    expect(html).not.toMatch(/img|onerror|javascript/)
    const data = new DOMParser().parseFromString(html, 'text/html').querySelector('figure')?.getAttribute('data-picture') ?? ''
    expect(parsePictureData(data)).toMatchObject({ w: 100, frame: 'tape', rot: 90, mediaId: null })
    expect(sanitizePastedHtml('<p>a<img src="https://evil.example/x.png"></p>')).not.toContain('evil')
  })
})

describe('the cache on the device', () => {
  it('drops the least recently used first', () => {
    const e = (id: string, bytes: number, lastUsed: number) => ({ id, bytes, lastUsed })
    expect(pickEvictions([e('new', 60, 3), e('old', 30, 1), e('mid', 30, 2)], 100)).toEqual(['old'])
    expect(pickEvictions([e('a', 10, 1)], 100)).toEqual([])
  })
})

describe('media-sign', () => {
  const A = '11111111-1111-4111-8111-111111111111'
  const B = '22222222-2222-4222-8222-222222222222'
  const token = 'x'.repeat(43)
  const deps = (over: Partial<SignDeps> = {}): SignDeps => ({
    allowed: () => Promise.resolve(true),
    paths: (ids) => Promise.resolve({ rows: ids.filter((id) => id === A).map((id) => ({ id, path: `m/p/${id}.webp` })), error: null }),
    sign: (paths) => Promise.resolve(paths.map((path) => ({ path, url: `https://s/${path}` }))),
    ...over,
  })

  it('gives a member the pictures of their maps and nothing about others', async () => {
    const r = await handleSign({ mediaIds: [A, B] }, true, deps())
    expect(r).toEqual({ status: 200, body: { urls: { [A]: `https://s/m/p/${A}.webp` }, expiresIn: 3600 } })
  })
  it('accepts a share link without an account', async () => {
    let seen: string | null = 'none'
    const paths: SignDeps['paths'] = (ids, t) => {
      seen = t
      return deps().paths(ids, t)
    }
    expect((await handleSign({ mediaIds: [A], token }, false, deps({ paths }))).status).toBe(200)
    expect(seen).toBe(token)
  })
  it('refuses everything else', async () => {
    const status = async (body: unknown, signedIn = true, d = deps()) => (await handleSign(body, signedIn, d)).status
    expect(await status({ mediaIds: [A] }, false)).toBe(401)
    expect(await status({ mediaIds: [] })).toBe(400)
    expect(await status({ mediaIds: ["'; drop table"] })).toBe(400)
    expect(await status({ mediaIds: Array.from({ length: MAX_IDS + 1 }, () => A) })).toBe(400)
    expect(await status({ mediaIds: [A], token: 'short' })).toBe(404)
    expect(await status({ mediaIds: [A] }, true, deps({ allowed: () => Promise.resolve(false) }))).toBe(429)
    const failing = (error: string) => deps({ paths: () => Promise.resolve({ rows: [], error }) })
    expect(await status({ mediaIds: [A], token }, false, failing('MN404'))).toBe(404)
    expect(await status({ mediaIds: [A], token }, false, failing('MN410'))).toBe(410)
  })
})

describe('flashcards from covers', () => {
  const M = '33333333-3333-4333-8333-333333333333'
  const U = '44444444-4444-4444-8444-444444444444'
  const C1 = '55555555-5555-4555-8555-555555555555'
  const C2 = '66666666-6666-4666-8666-666666666666'
  const imgx = (cards?: 'one' | 'all') => ({
    v: 1,
    items: [],
    imgx: { [U]: { labels: [label('Nucleus', { tx: 0.2, ty: 0.25 })], covers: [cover(C1), cover(C2, { y: 0.8, note: 'Wall' })], ...(cards ? { cards } : {}) } },
  })
  const content = imageDoc(U, { mediaId: M, caption: 'A cell' })

  it('are made only when asked for, one per cover', () => {
    expect(pageCardDrafts(content, 'p', imgx())).toEqual([])
    const drafts = pageCardDrafts(content, 'p', imgx('one'))
    expect(drafts.map((d) => d.source_key)).toEqual([`pg:${U}:io:${C1}`, `pg:${U}:io:${C2}`])
    expect(drafts.every((d) => d.source_key.length <= 80 && d.anchor === U)).toBe(true)
    expect(drafts.map((d) => withoutImages(d.back, '').trim())).toEqual(['Nucleus', 'Wall'])
  })

  it('show the picture on both sides', () => {
    const [d] = pageCardDrafts(content, 'p', imgx('all'))
    if (!d) throw new Error('no card')
    const faces = cardFaces(d)
    expect(faces.front).toEqual([
      { kind: 'image', mediaId: M, picture: U, hide: C1, mode: 'all', open: false },
      { kind: 'text', text: 'A cell' },
    ])
    expect(faces.back[0]).toMatchObject({ kind: 'image', open: true })
    expect(partsToText(faces.front, 'Image card')).toBe('Image card A cell')
  })

  it('leave when their cover goes, and other cards stay as they were', () => {
    const drafts = pageCardDrafts(content, 'p', imgx('one'))
    const rows = drafts.map((d, i) => ({ ...d, id: `r${i}` })) as never
    expect(diffPageCards(drafts.slice(0, 1), rows).suspend).toEqual(['r1'])
    expect(cardFaces({ type: 'basic', front: 'a [[link]] b', back: '$x$' })).toEqual({
      front: [{ kind: 'text', text: 'a [[link]] b' }],
      back: [{ kind: 'formula', latex: 'x' }],
      reversed: false,
    })
    expect(imageToken({ mediaId: M, picture: U, hide: C1, mode: 'one', open: false })).toBe(`[[img:${M}|at=${U}|hide=${C1}|mode=one]]`)
  })

  it('can be turned on in the shared document', () => {
    const doc = withPicture()
    setCoverCards(doc, 'img1', 'all')
    expect(readExtras(doc, 'img1').cards).toBe('all')
    setCoverCards(doc, 'img1', null)
    expect(readExtras(doc, 'img1').cards).toBeUndefined()
  })
})

describe('content security policy', () => {
  it('allows pictures from our storage and blob addresses, nothing broader', () => {
    const img = buildCsp('https://abc.supabase.co').split('; ').find((d) => d.startsWith('img-src'))
    expect(img).toBe("img-src 'self' data: blob: https://*.googleusercontent.com https://abc.supabase.co")
  })
})
