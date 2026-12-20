import * as Y from 'yjs'
import { PAGE_LOCAL } from '../live/pageDoc'
import { parseAnnotation, type AnnotationItem } from './schema'

export const PAGE_ANN_MAP = 'ann'

export function getAnnMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap<unknown>(PAGE_ANN_MAP)
}

export function listAnnotations(doc: Y.Doc): AnnotationItem[] {
  const map = getAnnMap(doc)
  const out: AnnotationItem[] = []
  map.forEach((raw) => {
    const parsed = parseAnnotation(raw)
    if (parsed) out.push(parsed)
  })
  out.sort((a, b) => a.z - b.z || a.createdAt - b.createdAt)
  return out
}

export function upsertAnnotation(
  doc: Y.Doc,
  item: AnnotationItem,
  origin: unknown = PAGE_LOCAL,
): void {
  const map = getAnnMap(doc)
  doc.transact(() => {
    map.set(item.id, { ...item, updatedAt: Date.now() })
  }, origin)
}

export function deleteAnnotation(
  doc: Y.Doc,
  id: string,
  origin: unknown = PAGE_LOCAL,
): void {
  const map = getAnnMap(doc)
  if (!map.has(id)) return
  doc.transact(() => {
    map.delete(id)
  }, origin)
}

export function nextAnnotationZ(items: AnnotationItem[]): number {
  let max = 0
  for (const it of items) if (it.z > max) max = it.z
  return max + 1
}

export function encodeRelativePos(
  target: Parameters<typeof Y.createRelativePositionFromTypeIndex>[0],
  index: number,
): string {
  const rel = Y.createRelativePositionFromTypeIndex(target, index)
  const bytes = Y.encodeRelativePosition(rel)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] ?? 0)
  return btoa(bin)
}
