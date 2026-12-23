import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { cn } from '@/lib/cn'
import type { PageJsonContent } from '@/lib/database.types'
import { resolveInkCss, type StrokeRecord } from '../annotations/schema'
import { createCardViewExtensions } from '../editor/extensions'
import { StaticPageContent } from '../editor/StaticPageContent'
import { StickerSvg } from '../editor/StickerNode'
import { readDrawingStrokes } from '../ink/inkDoc'
import { getCachedStrokeRender } from '../ink/strokeRender'
import { getStickerDef } from '../stickers/catalog'
import { MAIN_CARD_ID, cardFragment, cardJson, growsWithContent, hasText, type BoardItem } from './boardModel'

const PADDING = { small: 8, normal: 16, large: 28 } as const

/** Read-only editor view of a card: exact look, follows other people's typing. */
function CardLiveView({ doc, id, label }: { doc: Y.Doc; id: string; label: string }) {
  const fragment = useMemo(() => cardFragment(doc, id), [doc, id])
  const editor = useEditor(
    {
      extensions: createCardViewExtensions(fragment),
      editable: false,
      editorProps: {
        attributes: { class: 'mynota-prosemirror', dir: 'auto', 'aria-label': label },
      },
    },
    [fragment],
  )
  return (
    <div className="mynota-editor">
      <EditorContent editor={editor} />
    </div>
  )
}

/** Light view for cards beyond the live limit; text is re-read when the card changes. */
function CardLightView({ doc, id }: { doc: Y.Doc; id: string }) {
  const [json, setJson] = useState<PageJsonContent>(() => cardJson(doc, id))
  useEffect(() => {
    const fragment = cardFragment(doc, id)
    let timer: ReturnType<typeof setTimeout> | null = null
    const onChange = () => {
      timer ??= setTimeout(() => {
        timer = null
        setJson(cardJson(doc, id))
      }, 300)
    }
    fragment.observeDeep(onChange)
    return () => {
      fragment.unobserveDeep(onChange)
      if (timer) clearTimeout(timer)
    }
  }, [doc, id])
  return <StaticPageContent json={json} />
}

/** Strokes as SVG paths, in the coordinates they were drawn in. */
export const StrokePaths = memo(function StrokePaths({ strokes }: { strokes: readonly StrokeRecord[] }) {
  return (
    <>
      {strokes.map((s) => {
        const r = getCachedStrokeRender(s)
        if (!r.path) return null
        return r.style.mode === 'fill' ? (
          <path key={s.id} d={r.path} fill={r.style.colorCss} fillOpacity={r.style.opacity} />
        ) : (
          <path
            key={s.id}
            d={r.path}
            fill="none"
            stroke={r.style.colorCss}
            strokeWidth={r.style.strokeWidth}
            strokeLinecap={r.style.strokeLinecap}
            strokeLinejoin={r.style.strokeLinejoin}
            strokeOpacity={r.style.opacity}
            style={r.style.mixBlendMode ? { mixBlendMode: r.style.mixBlendMode } : undefined}
          />
        )
      })}
    </>
  )
})

function DrawingItem({ doc, item }: { doc: Y.Doc; item: BoardItem }) {
  const drawingId = item.drawingId ?? ''
  const [strokes, setStrokes] = useState<StrokeRecord[]>(() => readDrawingStrokes(doc, drawingId))
  useEffect(() => {
    const ink = doc.getMap('ink')
    const read = () => setStrokes(readDrawingStrokes(doc, drawingId))
    read()
    ink.observeDeep(read)
    return () => ink.unobserveDeep(read)
  }, [doc, drawingId])
  return (
    <svg viewBox={`0 0 ${item.w} ${item.h}`} className="h-full w-full" role="img" aria-label={item.alt}>
      <StrokePaths strokes={strokes} />
    </svg>
  )
}

export interface BoardItemViewProps {
  doc: Y.Doc
  item: BoardItem
  /** Position on the board, already moved by a running drag. */
  x: number
  y: number
  mode: 'live' | 'light' | 'edit'
  selected: boolean
  canEdit: boolean
  rtl: boolean
  footer?: ReactNode
  label: string
  index: number
  total: number
  draggedBy?: string
  renderEditor: (item: BoardItem) => ReactNode
  renderImage: (item: BoardItem, selected: boolean) => ReactNode
  onMeasure: (id: string, height: number) => void
  onFocus: (id: string) => void
}

export const BoardItemView = memo(function BoardItemView({
  doc,
  item,
  x,
  y,
  mode,
  selected,
  canEdit,
  rtl,
  footer,
  label,
  index,
  total,
  draggedBy,
  renderEditor,
  renderImage,
  onMeasure,
  onFocus,
}: BoardItemViewProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const text = hasText(item)
  const grows = growsWithContent(item)

  useEffect(() => {
    const el = ref.current
    if (!el || !grows) return
    const measure = () => onMeasure(item.id, el.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [grows, item.id, onMeasure])

  const bg = item.bg ?? (item.type === 'note' ? 'yellow' : 'paper')
  const border = item.border ?? (item.id === MAIN_CARD_ID ? 'none' : 'line')

  let body: ReactNode
  if (text) {
    if (mode === 'edit') body = renderEditor(item)
    else if (mode === 'live') body = <CardLiveView doc={doc} id={item.id} label={label} />
    else body = <CardLightView doc={doc} id={item.id} />
  } else if (item.type === 'image') body = renderImage(item, selected)
  else if (item.type === 'drawing') body = <DrawingItem doc={doc} item={item} />
  else
    body = (
      <span className="block h-full w-full" style={{ color: resolveInkCss(item.color) }}>
        <StickerSvg
          def={getStickerDef(item.stickerId ?? 'star')}
          sizeEm={Math.min(item.w, item.h) / 16}
          color={resolveInkCss(item.color)}
        />
      </span>
    )

  return (
    <div
      ref={ref}
      data-board-item={item.id}
      data-card-border={text ? border : undefined}
      role="group"
      dir={rtl ? 'rtl' : 'ltr'}
      tabIndex={mode === 'edit' ? -1 : 0}
      aria-label={t('pages.board.cardLabel', { n: index, total, label })}
      aria-selected={selected}
      onFocus={(e) => {
        if (e.target === e.currentTarget) onFocus(item.id)
      }}
      className={cn(
        'mynota-board-item absolute outline-none',
        text && 'mynota-board-card',
        selected && 'mynota-board-selected',
        mode === 'edit' && 'mynota-board-editing',
        canEdit && !item.locked && mode !== 'edit' && 'cursor-move',
      )}
      style={{
        left: x,
        top: y,
        width: item.w,
        ...(grows ? { minHeight: MIN_CARD_HEIGHT } : { height: item.h }),
        zIndex: Math.round(item.z),
        ...(item.rot && !(item.type === 'image') ? { transform: `rotate(${item.rot}deg)` } : {}),
        ...(text
          ? {
              padding: PADDING[item.pad ?? 'normal'],
              backgroundColor:
                bg === 'none'
                  ? 'transparent'
                  : bg === 'paper'
                    ? 'var(--nb-paper)'
                    : `color-mix(in srgb, var(--ch-${bg}) 26%, var(--nb-paper))`,
              ...(item.fixedH ? { overflow: 'auto' } : {}),
            }
          : {}),
      }}
    >
      {body}
      {footer}
      {item.locked && (
        <Lock
          size={13}
          aria-label={t('pages.board.locked')}
          className="mynota-print-hide pointer-events-none absolute end-1 top-1 text-ink-faint"
        />
      )}
      {draggedBy && (
        <span
          dir="auto"
          className="mynota-print-hide pointer-events-none absolute -top-6 start-0 rounded-md border border-line bg-selected px-1.5 text-[11px] font-bold text-selected-ink"
        >
          {draggedBy}
        </span>
      )}
    </div>
  )
}, sameItem)

/** Only the card being edited cares about a new `renderEditor`. */
function sameItem(a: BoardItemViewProps, b: BoardItemViewProps): boolean {
  return (Object.keys(b) as Array<keyof BoardItemViewProps>).every(
    (k) => a[k] === b[k] || (k === 'renderEditor' && b.mode !== 'edit'),
  )
}

export const MIN_CARD_HEIGHT = 44
