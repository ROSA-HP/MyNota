import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog } from '@/components/ui'
import type { Box, SourcePage } from './types'

const MIN = 0.03
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n))
type Grip = 'move' | 'nw' | 'ne' | 'sw' | 'se'

/** Cuts a figure out of its page again, larger or smaller than the AI did. */
export function CropDialog({ page, box, onDone, onClose }: { page: SourcePage; box: Box; onDone: (box: Box) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const [b, setB] = useState(box)
  const [url, setUrl] = useState<string | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ grip: Grip; x: number; y: number; from: Box } | null>(null)
  useEffect(() => {
    if (!page.image) return
    const u = URL.createObjectURL(page.image)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address belongs to this effect, which also frees it
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [page.image])

  const change = (grip: Grip, from: Box, dx: number, dy: number): Box => {
    if (grip === 'move') {
      const x = clamp(from.x0 + dx, 0, 1 - (from.x1 - from.x0))
      const y = clamp(from.y0 + dy, 0, 1 - (from.y1 - from.y0))
      return { x0: x, y0: y, x1: x + from.x1 - from.x0, y1: y + from.y1 - from.y0 }
    }
    const next = { ...from }
    if (grip.includes('w')) next.x0 = clamp(from.x0 + dx, 0, from.x1 - MIN)
    else next.x1 = clamp(from.x1 + dx, from.x0 + MIN, 1)
    if (grip.includes('n')) next.y0 = clamp(from.y0 + dy, 0, from.y1 - MIN)
    else next.y1 = clamp(from.y1 + dy, from.y0 + MIN, 1)
    return next
  }
  const start = (grip: Grip, e: ReactPointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    frame.current?.setPointerCapture(e.pointerId)
    drag.current = { grip, x: e.clientX, y: e.clientY, from: b }
  }
  const keys = (grip: Grip) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.005
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (!d) return
    e.preventDefault()
    setB((now) => change(grip, now, d[0] ?? 0, d[1] ?? 0))
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('pages.build.figure.crop')}
      className="w-[min(96vw,44rem)]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => onDone(b)}>{t('common.save')}</Button>
        </>
      }
    >
      <p className="mb-2 text-sm text-ink-muted">{t('pages.build.figure.cropHint')}</p>
      <div
        ref={frame}
        dir="ltr"
        className="relative mx-auto max-h-[70vh] touch-none overflow-hidden border border-line-soft select-none"
        style={{ aspectRatio: `${page.width} / ${page.height}`, maxWidth: `calc(70vh * ${page.width / Math.max(1, page.height)})` }}
        onPointerMove={(e) => {
          const d = drag.current
          const r = frame.current?.getBoundingClientRect()
          if (d && r) setB(change(d.grip, d.from, (e.clientX - d.x) / r.width, (e.clientY - d.y) / r.height))
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {url ? <img src={url} alt="" draggable={false} className="absolute inset-0 size-full" /> : null}
        <div
          role="group"
          tabIndex={0}
          aria-label={t('pages.build.figure.cropMove')}
          onPointerDown={(e) => start('move', e)}
          onKeyDown={keys('move')}
          className="mynota-crop-frame absolute cursor-move"
          style={{ left: `${b.x0 * 100}%`, top: `${b.y0 * 100}%`, width: `${(b.x1 - b.x0) * 100}%`, height: `${(b.y1 - b.y0) * 100}%` }}
        >
          {(['nw', 'ne', 'sw', 'se'] as const).map((g) => (
            <button
              key={g}
              type="button"
              aria-label={t(`pages.build.figure.corner.${g}`)}
              onPointerDown={(e) => start(g, e)}
              onKeyDown={(e) => {
                e.stopPropagation()
                keys(g)(e)
              }}
              className="absolute size-6 -translate-1/2 rounded-full border-2 border-line bg-surface pointer-coarse:size-9"
              style={{ left: g.includes('w') ? 0 : '100%', top: g.includes('n') ? 0 : '100%', cursor: g === 'nw' || g === 'se' ? 'nwse-resize' : 'nesw-resize' }}
            />
          ))}
        </div>
      </div>
    </Dialog>
  )
}
