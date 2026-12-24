import { toProviderSchema } from '@/ai/jsonSchema'
import { PAGE_ELEMENT_SYSTEM } from '@/ai/prompts/pageElement.v1'
import { createAdapter } from '@/ai/providers'
import { AiQueue } from '@/ai/queue'
import { ElementReplySchema, OP_FIELDS, type ElementReply } from '@/ai/schemas/pageElement'
import { generateStructured } from '@/ai/structured'
import { AiError } from '@/ai/errors'
import type { PromptImage, ProviderAdapter } from '@/ai/types'
import type { ActiveKey } from '@/features/settings/aiKeyStore'
import { coordsFor } from '../build/coords'
import { blobToBase64, blobToCanvas, PAGE_IMAGE_SIDE } from '../build/readSource'
import { readChart } from '../chart/chartData'
import type { ElementState } from './elementOps'
import { plainText, readGrid } from './tableGrid'

const queue = new AiQueue({ concurrency: 1 })

export function elementAsData({ node, extras }: Pick<ElementState, 'node' | 'extras'>): unknown {
  if (node.type === 'table') {
    const g = readGrid(node)
    return {
      kind: 'table',
      rows: g.rows,
      columns: g.cols,
      cells: g.cells.map((c) => ({
        row: c.r,
        col: c.c,
        ...(c.rs > 1 ? { rowSpan: c.rs } : {}),
        ...(c.cs > 1 ? { colSpan: c.cs } : {}),
        ...(c.header ? { header: true } : {}),
        text: plainText(c.content),
      })),
    }
  }
  if (node.type === 'chart') return { kind: 'chart', ...readChart(node.attrs?.data) }
  const a = node.attrs ?? {}
  return { kind: 'image', caption: a.caption ?? '', alt: a.alt ?? '', crop: a.crop ?? null, rotation: a.rot ?? 0, labels: extras.labels.map(({ id, text, x, y }) => ({ id, text, x, y })), covers: extras.covers.map(({ id, x, y, w, h, note }) => ({ id, x, y, w, h, note })) }
}

export interface SentPicture {
  image: PromptImage
  width: number
  height: number
}

export async function pictureForPrompt(blob: Blob, label: string): Promise<SentPicture> {
  const full = await blobToCanvas(blob)
  const k = Math.min(1, PAGE_IMAGE_SIDE / Math.max(full.width, full.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(full.width * k))
  canvas.height = Math.max(1, Math.round(full.height * k))
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(full, 0, 0, canvas.width, canvas.height)
  }
  const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88))
  if (!out) throw new AiError('unknown', 'The picture could not be prepared.')
  return { image: { mediaType: 'image/jpeg', base64: await blobToBase64(out), label }, width: canvas.width, height: canvas.height }
}

export interface ElementAnswer extends ElementReply {
  fraction: (value: number, side: 'w' | 'h') => number
  /** The model reads no images, so it answered from the text alone. */
  withoutPicture: boolean
}

export async function askElement(input: {
  key?: ActiveKey
  adapter?: ProviderAdapter
  state: Pick<ElementState, 'node' | 'extras'>
  picture: SentPicture | null
  source: string
  request: string
  signal?: AbortSignal
}): Promise<ElementAnswer> {
  const adapter = input.adapter ?? (input.key ? createAdapter(input.key) : null)
  if (!adapter) throw new AiError('no_key', 'No key')
  const coords = coordsFor(adapter.provider)
  const ask = (picture: SentPicture | null) =>
    generateStructured({
      adapter,
      system: PAGE_ELEMENT_SYSTEM.replaceAll('{{coords}}', coords.text),
      prompt: [
        `<element>\n${JSON.stringify(elementAsData(input.state))}\n</element>`,
        `<picture>\n${picture ? `The attached image, ${picture.width} × ${picture.height} pixels.` : 'none'}\n</picture>`,
        `<source>\n${input.source.slice(0, 12_000) || 'none'}\n</source>`,
        `<operation_fields>\n${OP_FIELDS}\n</operation_fields>`,
        `<request>\n${input.request.slice(0, 2000)}\n</request>`,
      ].join('\n\n'),
      images: picture ? [picture.image] : [],
      schema: ElementReplySchema,
      jsonSchema: toProviderSchema(ElementReplySchema),
      maxOutputTokens: 8192,
      signal: input.signal,
    })
  return queue.run(
    'page-element',
    async () => {
      let picture = input.picture
      let result
      try {
        result = await ask(picture)
      } catch (e) {
        // A table can be changed without seeing it; a picture cannot.
        if (!(e instanceof AiError) || e.kind !== 'no_images' || !picture || input.state.node.type === 'image') throw e
        picture = null
        result = await ask(null)
      }
      const size = { w: picture?.width ?? 1, h: picture?.height ?? 1 }
      return { ...result.data, withoutPicture: Boolean(input.picture) && !picture, fraction: (v, side) => coords.toFraction(v, size[side]) }
    },
    input.signal,
  )
}
