import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { cn } from '@/lib/cn'
import { resolveInkCss } from '../annotations/schema'
import { leaderPath, toOriginal, toShown, type Pt } from './imageGeometry'
import { patchLabel, removeLabels } from './imgxDoc'
import { clamp, followPointer } from './pictureDrag'
import { MAX_LABEL_CHARS, type Crop, type ImageLabel, type Rotation } from './mediaTypes'

const inside = (p: Pt) => p.x >= -0.001 && p.x <= 1.001 && p.y >= -0.001 && p.y <= 1.001

/** Labels of a picture: pins, arrows, boxes and numbers, upright however the picture is turned. */
export function LabelsLayer({
  labels,
  hidden,
  crop,
  rot,
  aspect,
  editing,
  doc,
  imageId,
  selected,
  onSelect,
  typing,
  onTyping,
  stage,
}: {
  labels: readonly ImageLabel[]
  /** Under a closed cover: not drawn, not read out. */
  hidden: ReadonlySet<string>
  crop: Crop | null
  rot: Rotation
  aspect: number
  editing: boolean
  doc: Y.Doc | null
  imageId: string
  selected: string | null
  onSelect: (id: string | null) => void
  typing: string | null
  onTyping: (id: string | null) => void
  stage: () => HTMLElement | null
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<{ id: string; pin?: Pt; text?: Pt } | null>(null)
  const H = 1000 / aspect

  const placed = labels.flatMap((l) => {
    const pin = draft?.id === l.id && draft.pin ? draft.pin : toShown(l, crop, rot)
    if (!inside(pin) || hidden.has(l.id)) return []
    const text = draft?.id === l.id && draft.text ? draft.text : toShown({ x: l.tx, y: l.ty }, crop, rot)
    return [{ l, pin, text: { x: clamp(text.x, -0.12, 1.12), y: clamp(text.y, -0.12, 1.12) } }]
  })

  const drag = (e: React.PointerEvent, item: (typeof placed)[number], part: 'pin' | 'text') => {
    const el = stage()
    if (!editing || !doc || !el || e.button !== 0) return
    e.stopPropagation()
    onSelect(item.l.id)
    const start = part === 'pin' ? item.pin : item.text
    let last: { pin?: Pt; text?: Pt } = {}
    followPointer(
      e,
      el,
      (_at, d) => {
        const to = { x: start.x + d.x, y: start.y + d.y }
        last =
          part === 'pin'
            ? { pin: { x: clamp(to.x, 0, 1), y: clamp(to.y, 0, 1) } }
            : { text: { x: clamp(to.x, -0.12, 1.12), y: clamp(to.y, -0.12, 1.12) } }
        setDraft({ id: item.l.id, ...last })
      },
      (moved) => {
        setDraft(null)
        if (!moved) return
        if (last.pin) {
          const p = toOriginal(last.pin, crop, rot)
          patchLabel(doc, imageId, item.l.id, { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) })
        }
        if (last.text) {
          const p = toOriginal(last.text, crop, rot)
          patchLabel(doc, imageId, item.l.id, { tx: clamp(p.x, -0.5, 1.5), ty: clamp(p.y, -0.5, 1.5) })
        }
      },
    )
  }

  const onKeyDown = (e: React.KeyboardEvent, id: string) => {
    if (!editing || !doc) return
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      e.stopPropagation()
      removeLabels(doc, imageId, [id])
      onSelect(null)
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault()
      e.stopPropagation()
      onTyping(id)
    }
  }

  return (
    <>
      <svg
        aria-hidden
        viewBox={`0 0 1000 ${H}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        {placed.map(({ l, pin, text }) => {
          if (l.style === 'box' || l.style === 'number' || (!l.text && !editing)) return null
          const color = resolveInkCss(l.color)
          const to = { x: pin.x * 1000, y: pin.y * H }
          const from = { x: text.x * 1000, y: text.y * H }
          // The head follows the end of the bent line, not the straight way.
          const angle =
            (Math.atan2(to.y - from.y - (to.x - from.x) * 0.24, to.x - from.x + (to.y - from.y) * 0.24) * 180) / Math.PI
          return (
            <g key={l.id} className={cn('mynota-label-line', selected === l.id && 'is-active')}>
              <path d={leaderPath(from, to)} fill="none" stroke={color} vectorEffect="non-scaling-stroke" />
              {l.style === 'arrow' && (
                <path
                  d="M -18 -8 L 0 0 L -18 8"
                  transform={`translate(${to.x} ${to.y}) rotate(${angle})`}
                  fill="none"
                  stroke={color}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
          )
        })}
      </svg>
      {placed.map((item) => {
        const { l, pin, text } = item
        const color = resolveInkCss(l.color)
        const at = l.style === 'box' || l.style === 'number' ? pin : text
        const name = l.text || t('pages.img.emptyLabel')
        return (
          <span key={l.id} className={cn('mynota-label', selected === l.id && 'is-active')} data-size={l.size}>
            {(l.style === 'pin' || (editing && l.style === 'arrow')) && (
              <span
                aria-hidden
                data-pin
                data-style={l.style}
                className="mynota-label-pin"
                style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%`, backgroundColor: color }}
                onPointerDown={(e) => drag(e, item, 'pin')}
              />
            )}
            {typing === l.id && doc ? (
              <input
                autoFocus
                dir="auto"
                defaultValue={l.text}
                maxLength={MAX_LABEL_CHARS}
                aria-label={t('pages.img.labelText')}
                className="mynota-label-input"
                style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, borderColor: color }}
                onPointerDown={(e) => e.stopPropagation()}
                onBlur={(e) => {
                  patchLabel(doc, imageId, l.id, { text: e.target.value.trim().slice(0, MAX_LABEL_CHARS) })
                  onTyping(null)
                }}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    e.preventDefault()
                    e.currentTarget.blur()
                  }
                }}
              />
            ) : (
              <button
                type="button"
                dir="auto"
                data-label-id={l.id}
                data-style={l.style}
                className="mynota-label-text"
                aria-label={l.style === 'number' ? `${l.n ?? ''} ${name}` : name}
                style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, borderColor: color, color: l.style === 'number' ? undefined : color, backgroundColor: l.style === 'number' ? color : undefined }}
                onPointerDown={(e) => drag(e, item, l.style === 'box' || l.style === 'number' ? 'pin' : 'text')}
                onPointerEnter={() => !editing && onSelect(l.id)}
                onPointerLeave={() => !editing && onSelect(null)}
                onFocus={() => onSelect(l.id)}
                onBlur={() => !editing && onSelect(null)}
                onDoubleClick={(e) => {
                  if (!editing) return
                  e.stopPropagation()
                  onTyping(l.id)
                }}
                onKeyDown={(e) => onKeyDown(e, l.id)}
              >
                {l.style === 'number' ? l.n : l.text || (editing ? '…' : '')}
              </button>
            )}
          </span>
        )
      })}
    </>
  )
}
