import {
  IMAGE_MIMES,
  MAX_SOURCE_BYTES,
  MAX_SOURCE_SIDE,
  MAX_STORED_SIDE,
  TARGET_BYTES,
  type ImageMime,
} from './mediaTypes'

/**
 * Turns a photo or screenshot into the small file that is stored. Drawing it on a canvas drops
 * everything that is not the picture itself: camera, date and place (EXIF/GPS).
 */
export type ImageProblem = 'type' | 'too_big' | 'too_large_side' | 'damaged' | 'cannot_shrink'
export class ImageError extends Error {
  constructor(readonly problem: ImageProblem) {
    super(problem)
  }
}

/** Reads the type from the first bytes; the file name and the announced type prove nothing. */
export function sniffImage(bytes: Uint8Array): ImageMime | null {
  const at = (i: number, ...want: number[]) => want.every((b, k) => bytes[i + k] === b)
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'
  return null
}

export function fitSide(w: number, h: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

export interface Surface {
  /** Draws the picture at this size; `opaque` puts white behind it (JPEG has no transparency). */
  encode: (w: number, h: number, mime: ImageMime, quality: number, opaque: boolean) => Promise<Blob | null>
  /** Has see-through parts, or is a drawing / screenshot with few colours. */
  looksFlat: () => boolean
}
export interface ProcessDeps {
  decode: (blob: Blob) => Promise<{ width: number; height: number; surface: Surface; close?: () => void }>
}

export interface ProcessedImage {
  blob: Blob
  mime: ImageMime
  width: number
  height: number
  sha256: string
}

const QUALITIES = [0.82, 0.74, 0.66, 0.56, 0.46]
const SHRINK = [1, 0.8, 0.64, 0.5]

export async function processImage(
  file: Blob,
  opts: { maxBytes?: number; deps?: ProcessDeps } = {},
): Promise<ProcessedImage> {
  if (file.size > MAX_SOURCE_BYTES) throw new ImageError('too_big')
  const head = new Uint8Array(await readBytes(file.slice(0, 16)))
  if (!sniffImage(head)) throw new ImageError('type')
  const limit = Math.min(opts.maxBytes ?? TARGET_BYTES, TARGET_BYTES)

  let picture: Awaited<ReturnType<ProcessDeps['decode']>>
  try {
    picture = await (opts.deps ?? browserDeps).decode(file)
  } catch {
    throw new ImageError('damaged')
  }
  try {
    const { width, height, surface } = picture
    if (!width || !height) throw new ImageError('damaged')
    if (Math.max(width, height) > MAX_SOURCE_SIDE) throw new ImageError('too_large_side')
    const full = fitSide(width, height, MAX_STORED_SIDE)
    let fallback: ImageMime | null = null
    for (const shrink of SHRINK) {
      const w = Math.max(1, Math.round(full.w * shrink))
      const h = Math.max(1, Math.round(full.h * shrink))
      for (const q of QUALITIES) {
        let mime: ImageMime = fallback ?? 'image/webp'
        let blob = await surface.encode(w, h, mime, q, mime === 'image/jpeg')
        // Browsers that cannot write WebP hand back a PNG instead of saying so.
        if (!fallback && (!blob || blob.type !== 'image/webp')) {
          fallback = surface.looksFlat() ? 'image/png' : 'image/jpeg'
          mime = fallback
          blob = await surface.encode(w, h, mime, q, mime === 'image/jpeg')
        }
        if (blob && (IMAGE_MIMES as readonly string[]).includes(blob.type) && blob.size > 0 && blob.size <= limit)
          return { blob, mime: blob.type as ImageMime, width: w, height: h, sha256: await sha256Hex(blob) }
        // PNG has no quality setting: only a smaller size helps.
        if (mime === 'image/png') break
      }
    }
    throw new ImageError('cannot_shrink')
  } finally {
    picture.close?.()
  }
}

const readBytes = (blob: Blob): Promise<ArrayBuffer> => blob.arrayBuffer()

export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await readBytes(blob))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const browserDeps: ProcessDeps = {
  decode: async (blob) => {
    // Turns the picture upright as the camera noted; that note is gone afterwards.
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
    const draw = (w: number, h: number, opaque: boolean) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('no canvas')
      if (opaque) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
      }
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, w, h)
      return { canvas, ctx }
    }
    return {
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
      surface: {
        encode: (w, h, mime, quality, opaque) => {
          const { canvas } = draw(w, h, opaque)
          return new Promise((resolve) => canvas.toBlob(resolve, mime, quality))
        },
        looksFlat: () => {
          const { ctx } = draw(48, 48, false)
          return pixelsLookFlat(ctx.getImageData(0, 0, 48, 48).data)
        },
      },
    }
  },
}

export function pixelsLookFlat(data: Uint8ClampedArray | readonly number[]): boolean {
  const colours = new Set<number>()
  for (let i = 0; i + 3 < data.length; i += 4) {
    if ((data[i + 3] ?? 255) < 250) return true
    colours.add((((data[i] ?? 0) >> 4) << 8) | (((data[i + 1] ?? 0) >> 4) << 4) | ((data[i + 2] ?? 0) >> 4))
  }
  return colours.size <= 48
}
