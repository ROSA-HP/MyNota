import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CloudOff, ImageIcon, ImageOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Spinner } from '@/components/ui'
import { toast } from '@/components/ui/toast'
import { cn } from '@/lib/cn'
import { CoversLayer, coverFromDraw } from './CoversLayer'
import { LabelsLayer } from './LabelsLayer'
import { PictureImage } from './PictureImage'
import { CoversBar, CropBar, LabelsBar, MainPictureBar, StudyBar, type PictureMode } from './PictureToolbar'
import { coverForLabel, coverOrder, cropFromShown, labelsUnder, rectToShown, shownAspect, simplifyPolygon, toOriginal, type Pt, type Rect } from './imageGeometry'
import { pickImages, readyAttrs, startImageUpload, useImageUploads } from './imageUploads'
import { addCover, addLabel, patchCover, patchLabel, removeCovers, removeLabels, setCoverCards } from './imgxDoc'
import { loadMedia, useMediaUrl } from './mediaClient'
import {
  altFromLabels,
  type CoverFill,
  type CoverShape,
  type Crop,
  type ImageAlign,
  type ImageCover,
  type ImageLabel,
  type ImageStatus,
  type LabelStyle,
  type PictureLook,
  type Rotation,
} from './mediaTypes'
import { PAGE_LOCAL } from '../live/pageDoc'
import { clamp, followPointer, pointIn } from './pictureDrag'
import { problemText } from './problemText'
import { useImageExtras, usePageMedia } from './pictureContext'

export interface PicturePatch {
  alt?: string
  caption?: string
  crop?: Crop | null
  rot?: Rotation
  frame?: PictureLook['frame']
  mediaId?: string
  nw?: number
  nh?: number
  status?: ImageStatus
}

/**
 * One picture with everything on it. The same component draws the image block of a page and the
 * picture item of a board; only size and place differ.
 */
export function PictureBlock({
  id,
  look,
  status,
  caption,
  canEdit,
  selected,
  layout,
  toolbarHost,
  toolbarExtra,
  handles,
  onPatch,
  onDuplicate,
  onRemove,
}: {
  id: string
  look: PictureLook
  status: ImageStatus
  caption: string
  canEdit: boolean
  selected: boolean
  layout?: { w: number; align: ImageAlign; onWidth: (w: number) => void; onAlign: (a: ImageAlign) => void }
  /** Where tools go when the picture itself is zoomed (boards). */
  toolbarHost?: HTMLElement | null
  toolbarExtra?: ReactNode
  handles?: ReactNode
  onPatch: (patch: PicturePatch) => void
  onDuplicate: () => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const media = usePageMedia()
  const doc = media?.doc ?? null
  const extras = useImageExtras(media, id)
  const upload = useImageUploads((s) => s.uploads[id])
  const stageRef = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined')
  const file = useMediaUrl(look.mediaId, near)
  const [mode, setMode] = useState<PictureMode>('view')
  const [captionOpen, setCaptionOpen] = useState(false)
  const [label, setLabel] = useState<string | null>(null)
  const [typing, setTyping] = useState<string | null>(null)
  const [cover, setCover] = useState<string | null>(null)
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set())
  const [order, setOrder] = useState<readonly string[] | null>(null)
  const [said, setSaid] = useState('')
  const [labelLook, setLabelLook] = useState<Pick<ImageLabel, 'style' | 'size' | 'color'>>({
    style: 'pin',
    size: 'normal',
    color: 'palette',
  })
  const [coverLook, setCoverLook] = useState<Pick<ImageCover, 'fill' | 'opacity'> & { shape: CoverShape }>({
    shape: 'rect',
    fill: 'solid',
    opacity: 1,
  })
  const [drawing, setDrawing] = useState<readonly Pt[]>([])
  const [cropBox, setCropBox] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 })

  const editable = canEdit && Boolean(doc)
  const active: PictureMode = editable ? mode : 'view'

  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), {
      rootMargin: '900px',
    })
    io.observe(el)
    // Printing draws everything at once, also what nobody has scrolled to.
    const all = () => setNear(true)
    window.addEventListener('beforeprint', all)
    return () => {
      io.disconnect()
      window.removeEventListener('beforeprint', all)
    }
  }, [])

  // The upload finished while the picture was undone, and "redo" has just brought it back.
  const late = upload?.state === 'done' ? upload.stored : undefined
  useEffect(() => {
    if (!late || !editable) return
    onPatch(readyAttrs(late) as PicturePatch)
    useImageUploads.getState().set(id, null)
  }, [late, editable, id, onPatch])

  const crop = active === 'crop' ? null : look.crop
  const aspect = shownAspect(look.nw, look.nh, crop, look.rot)
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl'
  const covers = useMemo(() => coverOrder(extras.covers, crop, look.rot, rtl), [extras.covers, crop, look.rot, rtl])
  const altIdea = altFromLabels(covers.length ? [] : extras.labels, t('pages.img.altLabels'))
  const alt = look.alt || altIdea
  const url = file.status === 'ready' ? file.url : (upload?.preview ?? null)
  const stage = () => stageRef.current
  const numbered = extras.labels.filter((l) => l.style === 'number')
  const activeLabel = extras.labels.find((l) => l.id === label) ?? null
  const activeCover = covers.find((c) => c.id === cover) ?? null
  /** Neither the picture nor the list below may give away what a closed cover hides. */
  const hidden = labelsUnder(extras.labels, active === 'view' ? covers.filter((c) => !revealed.has(c.id)) : [])
  const openCount = covers.filter((c) => revealed.has(c.id)).length

  const leave = () => {
    setMode('view')
    setLabel(null)
    setCover(null)
    setTyping(null)
    setDrawing([])
  }
  const enter = (m: PictureMode) => {
    setLabel(null)
    setCover(null)
    if (m === 'crop') setCropBox(look.crop ? rectToShown(look.crop, null, look.rot) : { x: 0, y: 0, w: 1, h: 1 })
    setMode(m)
  }

  const toggle = (cid: string) => {
    const next = new Set(revealed)
    if (next.delete(cid)) setSaid('')
    else {
      next.add(cid)
      const n = covers.findIndex((c) => c.id === cid) + 1
      setSaid(t('pages.img.coverOpen', { n, note: covers[n - 1]?.note ?? '' }))
    }
    setRevealed(next)
  }

  const onStageDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current
    if (active === 'view' || !doc || !el || e.button !== 0) return
    e.stopPropagation()
    if (typing) return // the first click only finishes typing
    const at = pointIn(el, e)
    if (active === 'labels') {
      if (label) return setLabel(null)
      const side = at.x < 0.5 ? -1 : 1
      const p = toOriginal(at, crop, look.rot)
      const q = toOriginal({ x: clamp(at.x + side * 0.16, 0.05, 0.95), y: clamp(at.y - 0.1, 0.04, 0.96) }, crop, look.rot)
      const next: ImageLabel = {
        id: crypto.randomUUID(),
        x: clamp(p.x, 0, 1),
        y: clamp(p.y, 0, 1),
        tx: clamp(q.x, -0.5, 1.5),
        ty: clamp(q.y, -0.5, 1.5),
        text: '',
        ...labelLook,
        ...(labelLook.style === 'number' ? { n: numbered.length + 1 } : {}),
      }
      if (!addLabel(doc, id, next)) return toast(t('pages.img.labelsFull'), 'danger')
      setLabel(next.id)
      setTyping(next.id)
      e.preventDefault()
    } else if (active === 'covers') {
      setCover(null)
      const { shape } = coverLook
      let points: Pt[] = [at]
      followPointer(
        e,
        el,
        (now, _d, ev) => {
          const to = { x: clamp(now.x, 0, 1), y: clamp(now.y, 0, 1) }
          if (shape === 'polygon') points = [...points, to]
          else if (ev.shiftKey) {
            // A square on the screen, not in fractions.
            const side = Math.max(Math.abs(to.x - at.x), Math.abs(to.y - at.y) / aspect)
            points = [at, { x: at.x + Math.sign(to.x - at.x || 1) * side, y: at.y + Math.sign(to.y - at.y || 1) * side * aspect }]
          } else points = [at, to]
          setDrawing(points)
        },
        (moved) => {
          setDrawing([])
          if (!moved) return
          const drawn = coverFromDraw(shape, shape === 'polygon' ? simplifyPolygon(points) : points, crop, look.rot)
          if (!drawn) return
          const next: ImageCover = { id: crypto.randomUUID(), ...drawn, fill: coverLook.fill, opacity: coverLook.opacity }
          if (addCover(doc, id, next)) setCover(next.id)
          else toast(t('pages.img.coversFull'), 'danger')
        },
      )
    }
  }

  const download = async () => {
    const blob = look.mediaId ? await loadMedia(look.mediaId) : upload?.file
    if (!blob || typeof blob === 'string') return toast(t('pages.img.missing'), 'danger')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${(alt || t('pages.img.image')).slice(0, 60).replace(/[\\/:*?"<>|]/g, ' ')}.${blob.type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'webp'}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }
  const copy = async () => {
    try {
      const png = (async () => {
        const blob = look.mediaId ? await loadMedia(look.mediaId) : upload?.file
        if (!blob || typeof blob === 'string') throw new Error('missing')
        const bitmap = await createImageBitmap(blob)
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
        return await new Promise<Blob>((ok, no) =>
          canvas.toBlob((b) => (b ? ok(b) : no(new Error('canvas'))), 'image/png'),
        )
      })()
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      toast(t('pages.img.copied'), 'success')
    } catch {
      toast(t('pages.img.copyFailed'), 'danger')
    }
  }
  const replace = () => pickImages(([f]) => f && media && void startImageUpload(media, id, f), { multiple: false })

  const coverLabels = () => {
    if (!doc) return
    let room = true
    doc.transact(() => {
      const bare = labelsUnder(extras.labels, extras.covers)
      for (const l of extras.labels) {
        if (bare.has(l.id)) continue
        const next = coverForLabel(l, crypto.randomUUID(), look.crop, look.rot, aspect)
        room = addCover(doc, id, { ...next, note: l.text || undefined }) && room
      }
    }, PAGE_LOCAL)
    if (!room) toast(t('pages.img.coversFull'), 'danger')
  }
  const applyLabelLook = (next: Partial<typeof labelLook>) => {
    setLabelLook({ ...labelLook, ...next })
    if (doc && label)
      patchLabel(doc, id, label, {
        ...next,
        ...(next.style ? { n: next.style === 'number' ? numbered.length + 1 : undefined } : {}),
      })
  }

  const bar = !editable ? null : active === 'labels' ? (
    <LabelsBar
      style={(activeLabel?.style ?? labelLook.style) as LabelStyle}
      size={activeLabel?.size ?? labelLook.size}
      color={activeLabel?.color ?? labelLook.color}
      selected={Boolean(activeLabel)}
      onStyle={(style) => applyLabelLook({ style })}
      onSize={(size) => applyLabelLook({ size })}
      onColor={(color) => applyLabelLook({ color })}
      onRemove={() => {
        if (doc && label) removeLabels(doc, id, [label])
        setLabel(null)
      }}
      onDone={leave}
    />
  ) : active === 'covers' ? (
    <CoversBar
      shape={coverLook.shape}
      fill={(activeCover?.fill ?? coverLook.fill) as CoverFill}
      opacity={activeCover?.opacity ?? coverLook.opacity}
      cover={activeCover}
      canCoverLabels={extras.labels.length > 0}
      cards={extras.cards}
      count={covers.length}
      onShape={(shape) => setCoverLook({ ...coverLook, shape })}
      onFill={(fill) => {
        setCoverLook({ ...coverLook, fill })
        if (doc && cover) patchCover(doc, id, cover, { fill })
      }}
      onOpacity={(opacity) => {
        setCoverLook({ ...coverLook, opacity })
        if (doc && cover) patchCover(doc, id, cover, { opacity })
      }}
      onNote={(note) => doc && cover && patchCover(doc, id, cover, { note: note || undefined })}
      onDuplicate={() => {
        if (!doc || !activeCover) return
        const by = { x: Math.min(0.03, 1 - activeCover.x - activeCover.w), y: Math.min(0.03, 1 - activeCover.y - activeCover.h) }
        const next = {
          ...activeCover,
          id: crypto.randomUUID(),
          x: activeCover.x + by.x,
          y: activeCover.y + by.y,
          ...(activeCover.pts ? { pts: activeCover.pts.map((p) => ({ x: clamp(p.x + by.x, 0, 1), y: clamp(p.y + by.y, 0, 1) })) } : {}),
        }
        if (addCover(doc, id, next)) setCover(next.id)
        else toast(t('pages.img.coversFull'), 'danger')
      }}
      onRemove={() => {
        if (doc && cover) removeCovers(doc, id, [cover])
        setCover(null)
      }}
      onCoverLabels={coverLabels}
      onCards={(m) => doc && setCoverCards(doc, id, m)}
      onDone={leave}
    />
  ) : active === 'crop' ? (
    <CropBar
      onReset={() => setCropBox({ x: 0, y: 0, w: 1, h: 1 })}
      onCancel={leave}
      onApply={() => {
        onPatch({ crop: cropFromShown(cropBox, null, look.rot) })
        leave()
      }}
    />
  ) : selected && (status === 'ready' || look.mediaId) ? (
    <MainPictureBar
      frame={look.frame}
      alt={look.alt}
      altIdea={altIdea}
      caption={caption}
      layout={layout}
      onFrame={(frame) => onPatch({ frame })}
      onAlt={(next) => next !== look.alt && onPatch({ alt: next })}
      onCaption={() => setCaptionOpen(true)}
      onRotate={() => onPatch({ rot: ((look.rot + 90) % 360) as Rotation })}
      onMode={enter}
      onReplace={replace}
      onDownload={() => void download()}
      onCopy={() => void copy()}
      onDuplicate={onDuplicate}
      onRemove={onRemove}
      extra={toolbarExtra}
    />
  ) : null

  const working = upload?.state === 'working'

  return (
    <figure
      className="mynota-picture"
      data-frame={look.frame}
      data-picture-editing={active !== 'view' || undefined}
      onKeyDown={(e) => {
        if (active === 'view') return
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          leave()
        }
      }}
    >
      {bar && !toolbarHost && <div className="mynota-picture-bar">{bar}</div>}
      {bar && toolbarHost && createPortal(<div data-picture-editing>{bar}</div>, toolbarHost)}
      <div className="mynota-picture-frame">
        <div
          ref={stageRef}
          dir="ltr"
          className={cn('mynota-picture-stage', active === 'labels' || active === 'covers' ? 'cursor-crosshair' : undefined)}
          style={{ aspectRatio: String(aspect) }}
          onPointerDown={onStageDown}
          onDoubleClick={(e) => active !== 'view' && e.stopPropagation()}
        >
          <PictureImage look={{ ...look, crop }} url={url} alt={alt}>
            <div className="mynota-picture-empty" dir="auto">
              {file.status === 'offline' ? (
                <>
                  <CloudOff size={20} aria-hidden />
                  <span>{t('pages.img.offlineOnly')}</span>
                </>
              ) : file.status === 'missing' && look.mediaId ? (
                <>
                  <ImageOff size={20} aria-hidden />
                  <span>{t('pages.img.missing')}</span>
                  <Button size="sm" variant="secondary" onClick={file.retry}>
                    {t('pages.img.retry')}
                  </Button>
                </>
              ) : look.mediaId ? (
                <ImageIcon size={22} aria-hidden />
              ) : (
                <>
                  <ImageIcon size={22} aria-hidden />
                  <span>{canEdit ? t('pages.img.notFinished') : t('pages.img.adding')}</span>
                  {editable && !upload && (
                    <Button size="sm" variant="secondary" onClick={replace}>
                      {t('pages.img.chooseAgain')}
                    </Button>
                  )}
                </>
              )}
            </div>
          </PictureImage>

          {active !== 'crop' && (
            <>
              <LabelsLayer
                labels={extras.labels}
                hidden={hidden}
                crop={crop}
                rot={look.rot}
                aspect={aspect}
                editing={active === 'labels'}
                doc={doc}
                imageId={id}
                selected={label}
                onSelect={setLabel}
                typing={typing}
                onTyping={setTyping}
                stage={stage}
              />
              <CoversLayer
                covers={covers}
                crop={crop}
                rot={look.rot}
                editing={active === 'covers'}
                doc={doc}
                imageId={id}
                selected={cover}
                onSelect={setCover}
                revealed={active === 'labels' ? new Set(covers.map((c) => c.id)) : revealed}
                onToggle={toggle}
                stage={stage}
              />
            </>
          )}
          {drawing.length > 1 && (
            <svg aria-hidden viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
              {coverLook.shape === 'polygon' ? (
                <polygon points={drawing.map((p) => `${p.x},${p.y}`).join(' ')} className="mynota-cover-draft" />
              ) : (
                (() => {
                  const [a, b] = [drawing[0], drawing[1]]
                  if (!a || !b) return null
                  const [x, y, w, h] = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y)]
                  return coverLook.shape === 'rect' ? (
                    <rect x={x} y={y} width={w} height={h} className="mynota-cover-draft" />
                  ) : (
                    <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} className="mynota-cover-draft" />
                  )
                })()
              )}
            </svg>
          )}
          {active === 'crop' && <CropFrame box={cropBox} onBox={setCropBox} stage={stage} />}

          {working && (
            <div role="status" className="mynota-picture-status">
              <Spinner size={16} />
              <span>{t('pages.img.uploading')}</span>
            </div>
          )}
          {upload?.state === 'failed' && upload.problem && (
            <div role="alert" dir="auto" className="mynota-picture-status is-problem">
              <span>{problemText(upload.problem)}</span>
              {media && (
                <Button size="sm" onClick={() => void startImageUpload(media, id, upload.file)}>
                  {t('pages.img.retry')}
                </Button>
              )}
              {upload.problem.kind === 'quota' && (
                <Button size="sm" variant="secondary" onClick={() => window.dispatchEvent(new CustomEvent('mynota:manage-images'))}>
                  {t('pages.img.manage')}
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={onRemove}>
                {t('common.delete')}
              </Button>
            </div>
          )}
          {active === 'view' && handles}
        </div>
        {numbered.length > 0 && (
          <ol className="mynota-picture-legend" dir="auto">
            {numbered.map((l) => (
              <li key={l.id} className={cn(label === l.id && 'is-active')} onPointerEnter={() => active === 'view' && setLabel(l.id)} onPointerLeave={() => active === 'view' && setLabel(null)}>
                <span aria-hidden>{l.n}</span>
                {active === 'labels' && doc ? (
                  <button type="button" className="cursor-text" onClick={() => setTyping(l.id)}>
                    {l.text || '…'}
                  </button>
                ) : (
                  <span>{hidden.has(l.id) ? '…' : l.text}</span>
                )}
              </li>
            ))}
          </ol>
        )}
        {(caption || captionOpen || (selected && editable && Boolean(caption))) && (
          <figcaption dir="auto">
            {editable ? (
              <input
                key={caption}
                dir="auto"
                autoFocus={captionOpen && !caption}
                defaultValue={caption}
                maxLength={500}
                placeholder={t('pages.img.captionPlaceholder')}
                aria-label={t('pages.img.caption')}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
                }}
                onBlur={(e) => {
                  setCaptionOpen(false)
                  const next = e.target.value.trim()
                  if (next !== caption) onPatch({ caption: next })
                }}
              />
            ) : (
              caption
            )}
          </figcaption>
        )}
      </div>
      {active === 'view' && covers.length > 0 && url && (
        <StudyBar
          open={openCount}
          total={covers.length}
          onHideAll={() => setRevealed(new Set())}
          onShowAll={() => setRevealed(new Set(covers.map((c) => c.id)))}
          onShuffle={() => {
            setRevealed(new Set())
            setOrder(
              covers
                .map((c) => ({ id: c.id, r: Math.random() }))
                .sort((a, b) => a.r - b.r)
                .map((c) => c.id),
            )
          }}
          onNext={() => {
            const ids = order ? [...order.filter((o) => covers.some((c) => c.id === o)), ...covers.map((c) => c.id)] : covers.map((c) => c.id)
            const next = ids.find((c) => !revealed.has(c))
            if (next) toggle(next)
          }}
        />
      )}
      <span role="status" className="sr-only">
        {said}
      </span>
    </figure>
  )
}

function CropFrame({ box, onBox, stage }: { box: Rect; onBox: (r: Rect) => void; stage: () => HTMLElement | null }) {
  const { t } = useTranslation()
  const pct = (n: number) => `${n * 100}%`
  const start = (e: React.PointerEvent, part: 'move' | 'nw' | 'ne' | 'sw' | 'se') => {
    const el = stage()
    if (!el || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    followPointer(
      e,
      el,
      (_at, d) => {
        if (part === 'move')
          return onBox({ ...box, x: clamp(box.x + d.x, 0, 1 - box.w), y: clamp(box.y + d.y, 0, 1 - box.h) })
        const min = 0.05
        const left = part === 'nw' || part === 'sw' ? clamp(box.x + d.x, 0, box.x + box.w - min) : box.x
        const right = part === 'ne' || part === 'se' ? clamp(box.x + box.w + d.x, box.x + min, 1) : box.x + box.w
        const top = part === 'nw' || part === 'ne' ? clamp(box.y + d.y, 0, box.y + box.h - min) : box.y
        const bottom = part === 'sw' || part === 'se' ? clamp(box.y + box.h + d.y, box.y + min, 1) : box.y + box.h
        onBox({ x: left, y: top, w: right - left, h: bottom - top })
      },
      () => undefined,
    )
  }
  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={t('pages.img.crop')}
      className="mynota-crop"
      style={{ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) }}
      onPointerDown={(e) => start(e, 'move')}
      onKeyDown={(e) => {
        const by = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key]
        if (!by) return
        e.preventDefault()
        e.stopPropagation()
        const [dx = 0, dy = 0] = by
        onBox(
          e.shiftKey
            ? { ...box, w: clamp(box.w + dx, 0.05, 1 - box.x), h: clamp(box.h + dy, 0.05, 1 - box.y) }
            : { ...box, x: clamp(box.x + dx, 0, 1 - box.w), y: clamp(box.y + dy, 0, 1 - box.h) },
        )
      }}
    >
      {(['nw', 'ne', 'sw', 'se'] as const).map((c) => (
        <span key={c} aria-hidden data-corner={c} onPointerDown={(e) => start(e, c)} />
      ))}
    </div>
  )
}
