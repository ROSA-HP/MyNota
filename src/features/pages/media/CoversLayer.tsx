import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { cn } from '@/lib/cn'
import { polygonBox, rectToOriginal, rectToShown, toOriginal, toShown, type Rect } from './imageGeometry'
import { patchCover, removeCovers } from './imgxDoc'
import { clamp, followPointer } from './pictureDrag'
import type { Crop, ImageCover, Rotation } from './mediaTypes'

const pct = (n: number) => `${n * 100}%`

/** Hidden areas. Revealing them happens on this screen only and is never saved. */
export function CoversLayer({
  covers,
  crop,
  rot,
  editing,
  doc,
  imageId,
  selected,
  onSelect,
  revealed,
  onToggle,
  asked,
  stage,
}: {
  /** In reading order. */
  covers: readonly ImageCover[]
  crop: Crop | null
  rot: Rotation
  editing: boolean
  doc: Y.Doc | null
  imageId: string
  selected: string | null
  onSelect: (id: string | null) => void
  revealed: ReadonlySet<string>
  onToggle: (id: string) => void
  /** The part a flashcard asks for. */
  asked?: string
  stage: () => HTMLElement | null
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<{ id: string; box: Rect } | null>(null)

  const save = (c: ImageCover, box: Rect) => {
    if (!doc) return
    const next = rectToOriginal(box, crop, rot)
    const scale = (p: { x: number; y: number }) => ({
      x: clamp(next.x + ((p.x - c.x) / Math.max(1e-6, c.w)) * next.w, 0, 1),
      y: clamp(next.y + ((p.y - c.y) / Math.max(1e-6, c.h)) * next.h, 0, 1),
    })
    patchCover(doc, imageId, c.id, { ...next, ...(c.pts ? { pts: c.pts.map(scale) } : {}) })
  }

  const drag = (e: React.PointerEvent, c: ImageCover, box: Rect, part: 'move' | 'resize') => {
    const el = stage()
    if (!editing || !el || e.button !== 0) return
    e.stopPropagation()
    onSelect(c.id)
    let last = box
    followPointer(
      e,
      el,
      (_at, d, ev) => {
        if (part === 'move')
          last = { ...box, x: clamp(box.x + d.x, 0, 1 - box.w), y: clamp(box.y + d.y, 0, 1 - box.h) }
        else {
          const w = clamp(box.w + d.x, 0.015, 1 - box.x)
          last = {
            ...box,
            w,
            h: clamp(ev.shiftKey ? (box.h / box.w) * w : box.h + d.y, 0.015, 1 - box.y),
          }
        }
        setDraft({ id: c.id, box: last })
      },
      (moved) => {
        setDraft(null)
        if (moved) save(c, last)
      },
    )
  }

  return (
    <>
      {covers.map((c, i) => {
        const raw = rectToShown(c, crop, rot)
        if (raw.x > 1 || raw.y > 1 || raw.x + raw.w < 0 || raw.y + raw.h < 0) return null
        const box = draft?.id === c.id ? draft.box : raw
        const open = !editing && revealed.has(c.id)
        const outline = c.shape === 'polygon' && c.pts?.length ? c.pts.map((p) => toShown(p, crop, rot)) : null
        const frame = outline ? polygonBox(outline) : null
        const clip =
          outline && frame
            ? `polygon(${outline
                .map((p) => `${(((p.x - frame.x) / Math.max(1e-6, frame.w)) * 100).toFixed(2)}% ${(((p.y - frame.y) / Math.max(1e-6, frame.h)) * 100).toFixed(2)}%`)
                .join(', ')})`
            : undefined
        const n = i + 1
        return (
          <span key={c.id}>
            <button
              type="button"
              data-cover-id={c.id}
              data-fill={c.fill}
              data-shape={c.shape}
              aria-pressed={editing ? undefined : open}
              aria-label={
                editing
                  ? t('pages.img.coverN', { n })
                  : open
                    ? t('pages.img.coverOpen', { n, note: c.note ?? '' })
                    : t('pages.img.coverClosed', { n })
              }
              className={cn(
                'mynota-cover',
                open && 'is-open',
                asked === c.id && 'is-asked',
                editing && 'is-editing',
                editing && selected === c.id && 'is-selected',
              )}
              style={{
                left: pct(box.x),
                top: pct(box.y),
                width: pct(box.w),
                height: pct(box.h),
                opacity: open ? undefined : editing ? Math.min(0.72, c.opacity) : c.opacity,
                clipPath: open ? undefined : clip,
              }}
              onPointerDown={(e) => (editing ? drag(e, c, box, 'move') : e.stopPropagation())}
              onClick={(e) => {
                e.stopPropagation()
                if (editing) onSelect(c.id)
                else onToggle(c.id)
              }}
              onKeyDown={(e) => {
                if (!editing || !doc) return
                const step = e.shiftKey ? 0.05 : 0.01
                const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
                if (by) {
                  e.preventDefault()
                  e.stopPropagation()
                  save(c, {
                    ...raw,
                    x: clamp(raw.x + (by[0] ?? 0), 0, 1 - raw.w),
                    y: clamp(raw.y + (by[1] ?? 0), 0, 1 - raw.h),
                  })
                } else if (e.key === 'Delete' || e.key === 'Backspace') {
                  e.preventDefault()
                  e.stopPropagation()
                  removeCovers(doc, imageId, [c.id])
                  onSelect(null)
                }
              }}
            >
              {editing && <span aria-hidden>{n}</span>}
              {asked === c.id && !open && <span aria-hidden>?</span>}
            </button>
            {editing && selected === c.id && (
              <span
                aria-hidden
                className="mynota-cover-handle"
                style={{ left: pct(box.x + box.w), top: pct(box.y + box.h) }}
                onPointerDown={(e) => drag(e, c, box, 'resize')}
              />
            )}
            {open && c.note && !asked && (
              <span
                dir="auto"
                className="mynota-cover-note"
                style={{ left: pct(clamp(box.x + box.w / 2, 0.15, 0.85)), top: pct(clamp(box.y + box.h, 0, 1)) }}
              >
                {c.note}
              </span>
            )}
          </span>
        )
      })}
    </>
  )
}

/** A freshly drawn area in shown fractions, as a cover of the original picture. */
export function coverFromDraw(
  shape: ImageCover['shape'],
  points: ReadonlyArray<{ x: number; y: number }>,
  crop: Crop | null,
  rot: Rotation,
): Pick<ImageCover, 'shape' | 'x' | 'y' | 'w' | 'h' | 'pts'> | null {
  const pts = points.map((p) => ({ x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) }))
  const box = polygonBox(pts)
  if (!pts.length || box.w < 0.01 || box.h < 0.01) return null
  if (shape !== 'polygon') return { shape, ...rectToOriginal(box, crop, rot) }
  const outline = pts.map((p) => {
    const o = toOriginal(p, crop, rot)
    return { x: clamp(o.x, 0, 1), y: clamp(o.y, 0, 1) }
  })
  return { shape, ...polygonBox(outline), pts: outline }
}
