import { useEffect, useRef, useState, type RefObject } from 'react'
import { toPng } from 'html-to-image'
import { Download, Printer } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Alert, Button, Dialog } from '@/components/ui'
import { download, fileName } from '@/features/export/download'
import { cn } from '@/lib/cn'
import { resolveCssColorForExport } from '../ink/strokeRender'
import type { BoardApi } from './BoardCanvas'
import { a4Tiles, padBox, visibleBox, type Box } from './boardGeometry'

const AREAS = ['visible', 'all', 'tiles'] as const
type Area = (typeof AREAS)[number]

/** Browsers refuse larger canvases, so a huge board is drawn a little less sharp. */
const MAX_SIDE = 8000
const MAX_PIXELS = 32_000_000

/** Resolution for a region: twice the board size, less when the picture would get too big. */
export function captureRatio(box: Box): number {
  return Math.min(2, MAX_SIDE / Math.max(box.w, box.h), Math.sqrt(MAX_PIXELS / (box.w * box.h)))
}

async function capture(api: BoardApi, box: Box): Promise<string> {
  const ratio = captureRatio(box)
  return toPng(api.world, {
    width: Math.ceil(box.w),
    height: Math.ceil(box.h),
    pixelRatio: ratio,
    backgroundColor: resolveCssColorForExport('--nb-paper', api.world) || '#ffffff',
    style: { transform: `translate(${-box.x}px, ${-box.y}px)`, transformOrigin: '0 0' },
    filter: (node) =>
      !(node instanceof HTMLElement) ||
      (!node.classList.contains('mynota-print-hide') && !node.hasAttribute('data-board-paper')),
  })
}

const settle = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function BoardExportDialog({
  open,
  title,
  apiRef,
  onClose,
}: {
  open: boolean
  title: string
  apiRef: RefObject<(() => BoardApi | null) | null>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [area, setArea] = useState<Area>('all')
  const [busy, setBusy] = useState<'print' | 'png' | null>(null)
  const [failed, setFailed] = useState(false)
  const [pictures, setPictures] = useState<string[] | null>(null)
  const loaded = useRef(0)

  useEffect(() => {
    if (!pictures) return
    document.body.classList.add('mynota-printing-bundle')
    const done = () => {
      document.body.classList.remove('mynota-printing-bundle')
      setPictures(null)
    }
    window.addEventListener('afterprint', done)
    return () => {
      window.removeEventListener('afterprint', done)
      document.body.classList.remove('mynota-printing-bundle')
    }
  }, [pictures])

  const run = async (kind: 'print' | 'png') => {
    const api = apiRef.current?.()
    if (!api) return
    setBusy(kind)
    setFailed(false)
    try {
      api.renderAll(true)
      // Cards that were off screen need a moment to draw and measure themselves.
      await settle(500)
      const now = apiRef.current?.() ?? api
      const boxes =
        area === 'visible'
          ? [visibleBox(now.view, now.size.w, now.size.h)]
          : area === 'all'
            ? [padBox(now.content, 24)]
            : a4Tiles(padBox(now.content, 24))
      const shots: string[] = []
      for (const box of boxes) shots.push(await capture(now, box))
      if (kind === 'print') {
        loaded.current = 0
        setPictures(shots)
      } else
        shots.forEach((url, i) =>
          download(fileName(shots.length > 1 ? `${title} ${i + 1}` : title, 'png'), url),
        )
      onClose()
    } catch {
      setFailed(true)
    } finally {
      api.renderAll(false)
      setBusy(null)
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title={t('pages.board.exportTitle')}
        className="w-[min(94vw,28rem)]"
        footer={
          <>
            <Button
              variant="secondary"
              loading={busy === 'png'}
              disabled={busy !== null}
              icon={<Download size={16} aria-hidden />}
              onClick={() => void run('png')}
            >
              {t('pages.board.savePng')}
            </Button>
            <Button
              loading={busy === 'print'}
              disabled={busy !== null}
              icon={<Printer size={16} aria-hidden />}
              onClick={() => void run('print')}
            >
              {t('pages.header.print')}
            </Button>
          </>
        }
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">{t('pages.board.exportTitle')}</legend>
          {AREAS.map((a) => (
            <label
              key={a}
              className={cn(
                'flex min-h-10 cursor-pointer items-center gap-2.5 rounded-neo border-2 px-3 text-sm font-bold',
                area === a ? 'border-line bg-brand-soft/50' : 'border-line-soft hover:bg-surface-muted',
              )}
            >
              <input
                type="radio"
                name="board-export-area"
                checked={area === a}
                onChange={() => setArea(a)}
                className="size-4 accent-[var(--brand)]"
              />
              {t(
                a === 'visible'
                  ? 'pages.board.exportVisible'
                  : a === 'all'
                    ? 'pages.board.exportAll'
                    : 'pages.board.exportTiles',
              )}
            </label>
          ))}
        </fieldset>
        {failed && (
          <div className="mt-3">
            <Alert tone="danger">{t('pages.board.exportFailed')}</Alert>
          </div>
        )}
      </Dialog>
      {pictures &&
        createPortal(
          <div className="mynota-print-bundle hidden">
            {pictures.map((src, i) => (
              <img
                key={i}
                src={src}
                alt=""
                className="mynota-board-print"
                onLoad={() => {
                  loaded.current += 1
                  if (loaded.current === pictures.length) window.print()
                }}
              />
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}
