import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { Editor } from '@tiptap/core'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { cn } from '@/lib/cn'
import { StickerSvg } from '../editor/StickerNode'
import { getStickerDef } from '../stickers/catalog'
import { getCachedStrokeRender, buildStrokeOutlinePath, styleForTool } from '../ink/strokeRender'
import { createStrokeRecord, type StrokePoint } from '../ink/strokeCodec'
import { recognizeShape } from '../ink/shapeRecognize'
import { deleteAnnotation, getAnnMap, listAnnotations, nextAnnotationZ, upsertAnnotation } from './annDoc'
import { useAnnotationUi } from './annStore'
import { AnnotationToolbar } from './AnnotationToolbar'
import { anchorPoint, bestAnchorSides, buildArrowPath, dashArrayFor, type RectBox } from './geometry'
import {
  DEFAULT_ARROW_STYLE,
  resolveInkCss,
  type AnchorSide,
  type AnnotationAnchor,
  type AnnotationItem,
  type StrokeTool,
} from './schema'

export interface AnnotationBridge {
  startArrowFromSelection: () => void
  addStickyNote: (opts?: { text?: string; color?: string }) => void
  addLabel: (opts?: { text?: string; color?: string }) => void
  placeSticker: (sticker: { id: string; size?: number; color?: string; rotation?: number }) => void
  deleteById: (id: string) => void
  addInkOverlayStroke: (opts: {
    tool: StrokeTool
    color: string
    size: number
    points: StrokePoint[]
    snapShapes?: boolean
  }) => void
  eraseInkOverlayAt: (x: number, y: number) => void
}

let activeBridge: AnnotationBridge | null = null
export function getAnnotationBridge(): AnnotationBridge | null {
  return activeBridge
}

export interface AnnotationBoard {
  itemRects: ReadonlyMap<string, RectBox>
  /** The card that holds a block, for blocks whose card is not drawn right now. */
  cardOfBlock: (uid: string) => string | undefined
  viewCentre: () => { x: number; y: number }
  /** Toolbars live outside the zoomed board. */
  chrome: HTMLElement | null
}

/** Rect of an anchor: the block itself, or the card around it when the block is not on screen. */
function rectOf(
  anchor: AnnotationAnchor | undefined,
  blocks: ReadonlyMap<string, RectBox>,
  board: AnnotationBoard | undefined,
): RectBox | undefined {
  if (!anchor?.uid) return undefined
  if (anchor.kind === 'card') return board?.itemRects.get(anchor.uid)
  const block = blocks.get(anchor.uid)
  if (block || !board) return block
  const card = board.cardOfBlock(anchor.uid)
  return card ? board.itemRects.get(card) : undefined
}

function isAttached(anchor: AnnotationAnchor | undefined): boolean {
  return Boolean(anchor?.uid) && (anchor?.kind === 'block' || anchor?.kind === 'card')
}

interface AnnotationOverlayProps {
  doc: Y.Doc | null
  editor: Editor | null
  canEdit: boolean
  sheetRef: RefObject<HTMLDivElement | null>
  zoom?: number
  /** The overlay already sits inside a scaled container (Board), so it must not scale itself. */
  insideScaled?: boolean
  /** Board only: where cards are, how to find a block's card, and where new items go. */
  board?: AnnotationBoard
  penOverlayActive?: boolean
  penTool?: StrokeTool
  penColor?: string
  penSize?: number
  penSnapShapes?: boolean
  penEraserActive?: boolean
}

function findNearestBlockUid(container: HTMLElement, x: number, y: number, zoomScale: number): { uid: string; rect: RectBox } | null {
  const base = container.getBoundingClientRect()
  const candidates = container.querySelectorAll<HTMLElement>('[data-uid], [data-id], [uid]')
  let best: { uid: string; rect: RectBox; dist: number } | null = null
  candidates.forEach((el) => {
    const uid = el.getAttribute('data-uid') || el.getAttribute('data-id') || el.getAttribute('uid')
    if (!uid) return
    const r = el.getBoundingClientRect()
    const rx = (r.left - base.left) / zoomScale
    const ry = (r.top - base.top) / zoomScale
    const rw = r.width / zoomScale
    const rh = r.height / zoomScale
    const clampedX = Math.max(rx, Math.min(rx + rw, x))
    const clampedY = Math.max(ry, Math.min(ry + rh, y))
    const dist = Math.hypot(x - clampedX, y - clampedY)
    if (!best || dist < best.dist) {
      best = { uid, rect: { x: rx, y: ry, w: rw, h: rh }, dist }
    }
  })
  return best ? { uid: (best as { uid: string; rect: RectBox }).uid, rect: (best as { uid: string; rect: RectBox }).rect } : null
}

function getRelativeRect(el: HTMLElement, base: HTMLElement, zoomScale: number): RectBox {
  const er = el.getBoundingClientRect()
  const br = base.getBoundingClientRect()
  return {
    x: (er.left - br.left) / zoomScale,
    y: (er.top - br.top) / zoomScale,
    w: er.width / zoomScale,
    h: er.height / zoomScale,
  }
}

export function AnnotationOverlay({
  doc,
  editor,
  canEdit,
  sheetRef,
  zoom = 100,
  insideScaled = false,
  board,
  penOverlayActive = false,
  penTool = 'pen',
  penColor = 'palette',
  penSize = 3,
  penSnapShapes = true,
  penEraserActive = false,
}: AnnotationOverlayProps) {
  const { t } = useTranslation()
  const zoomScale = Math.max(0.1, zoom / 100)

  const tool = useAnnotationUi((s) => s.tool)
  const setTool = useAnnotationUi((s) => s.setTool)
  const hidden = useAnnotationUi((s) => s.hidden)
  const selectedId = useAnnotationUi((s) => s.selectedId)
  const setSelectedId = useAnnotationUi((s) => s.setSelectedId)
  const reattachId = useAnnotationUi((s) => s.reattachId)
  const setReattachId = useAnnotationUi((s) => s.setReattachId)
  const setItems = useAnnotationUi((s) => s.setItems)
  const setOrphanIds = useAnnotationUi((s) => s.setOrphanIds)
  const items = useAnnotationUi((s) => s.items)

  const [rectsTick, setRectsTick] = useState(0)
  const [pendingFrom, setPendingFrom] = useState<AnnotationAnchor | null>(null)
  const [draftPoints, setDraftPoints] = useState<StrokePoint[]>([])
  const draftRef = useRef<StrokePoint[]>([])
  const drawingPointerRef = useRef<number | null>(null)
  const dragNoteRef = useRef<{ id: string; startX: number; startY: number; origDx: number; origDy: number } | null>(null)

  const syncFromDoc = useCallback(() => {
    if (!doc) {
      setItems([])
      return
    }
    setItems(listAnnotations(doc))
  }, [doc, setItems])

  useEffect(() => {
    if (!doc) {
      setItems([])
      setOrphanIds([])
      return
    }
    syncFromDoc()
    const annMap = getAnnMap(doc)
    const onChange = () => syncFromDoc()
    annMap.observe(onChange)
    return () => annMap.unobserve(onChange)
  }, [doc, syncFromDoc, setItems, setOrphanIds])

  // Re-measure anchored block DOM rects on resize, scroll, or editor updates.
  useEffect(() => {
    const bump = () => setRectsTick((n) => n + 1)
    const sheet = sheetRef.current
    if (!sheet) return
    const ro = new ResizeObserver(bump)
    ro.observe(sheet)
    window.addEventListener('resize', bump)
    if (editor && !editor.isDestroyed) {
      editor.on('update', bump)
      editor.on('transaction', bump)
    }
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', bump)
      if (editor && !editor.isDestroyed) {
        editor.off('update', bump)
        editor.off('transaction', bump)
      }
    }
  }, [sheetRef, editor])

  const zoomRef = useRef(zoomScale)
  useEffect(() => {
    zoomRef.current = zoomScale
  }, [zoomScale])
  // On a board the measured positions do not depend on the zoom, so zooming needs no new measuring.
  const measureKey = insideScaled ? 1 : zoomScale
  const itemRects = board?.itemRects

  const [blockRects, setBlockRects] = useState<Map<string, RectBox>>(() => new Map())

  useEffect(() => {
    void rectsTick
    void measureKey
    void itemRects
    const sheet = sheetRef.current
    const map = new Map<string, RectBox>()
    const needed = new Set<string>()
    for (const it of items)
      for (const a of [it.from, it.to, it.anchor]) if (a?.uid && a.kind !== 'card') needed.add(a.uid)
    if (sheet && needed.size) {
      const nodes = sheet.querySelectorAll<HTMLElement>('[data-uid], [data-id], [uid]')
      nodes.forEach((el) => {
        const uid = el.getAttribute('data-uid') || el.getAttribute('data-id') || el.getAttribute('uid')
        if (uid && needed.has(uid) && !map.has(uid)) {
          map.set(uid, getRelativeRect(el, sheet, zoomRef.current))
        }
      })
    }
    setBlockRects(map)
  }, [sheetRef, rectsTick, measureKey, items, itemRects])

  // Track orphans (annotations whose anchored block UID no longer exists in DOM).
  useEffect(() => {
    if (!items.length) {
      setOrphanIds([])
      return
    }
    const missing: string[] = []
    for (const it of items) {
      if (it.type === 'arrow') {
        const fOk = !it.from?.uid || rectOf(it.from, blockRects, board)
        const tOk = !it.to?.uid || rectOf(it.to, blockRects, board)
        if (!fOk || !tOk) missing.push(it.id)
      } else if (isAttached(it.anchor) && !rectOf(it.anchor, blockRects, board)) {
        missing.push(it.id)
      }
    }
    setOrphanIds(missing)
  }, [items, blockRects, board, setOrphanIds])

  const updateItem = useCallback(
    (id: string, patch: Partial<AnnotationItem>) => {
      if (!doc || !canEdit) return
      const cur = items.find((i) => i.id === id)
      if (!cur) return
      upsertAnnotation(doc, { ...cur, ...patch })
    },
    [doc, canEdit, items],
  )

  const deleteById = useCallback(
    (id: string) => {
      if (!doc || !canEdit) return
      deleteAnnotation(doc, id)
      if (selectedId === id) setSelectedId(null)
    },
    [doc, canEdit, selectedId, setSelectedId],
  )

  const addFloatingItem = useCallback(
    (partial: Omit<AnnotationItem, 'id' | 'z' | 'createdAt' | 'updatedAt' | 'locked' | 'size' | 'rotation' | 'width'> & Partial<AnnotationItem>) => {
      if (!doc || !canEdit) return
      const sheet = sheetRef.current
      const centre = board?.viewCentre()
      const centerX = centre ? centre.x : sheet ? (sheet.clientWidth / zoomScale) * 0.55 : 220
      const centerY = centre ? centre.y : sheet ? Math.min(260, (sheet.clientHeight / zoomScale) * 0.35) : 140
      const nearest = sheet && !board ? findNearestBlockUid(sheet, centerX, centerY, zoomScale) : null
      const anchor: AnnotationAnchor = partial.anchor ?? (nearest
        ? { kind: 'block', uid: nearest.uid, side: 'auto', dx: centerX - nearest.rect.x, dy: centerY - nearest.rect.y }
        : { kind: 'point', side: 'auto', dx: 0, dy: 0, x: centerX, y: centerY })
      const now = Date.now()
      const item: AnnotationItem = {
        id: crypto.randomUUID(),
        z: nextAnnotationZ(items),
        locked: false,
        size: partial.size ?? 48,
        rotation: partial.rotation ?? 0,
        width: partial.width ?? 180,
        createdAt: now,
        updatedAt: now,
        ...partial,
        anchor,
      }
      upsertAnnotation(doc, item)
      setSelectedId(item.id)
    },
    [doc, canEdit, items, sheetRef, zoomScale, setSelectedId, board],
  )

  const addInkOverlayStroke = useCallback(
    (opts: { tool: StrokeTool; color: string; size: number; points: StrokePoint[]; snapShapes?: boolean }) => {
      if (!doc || !canEdit || opts.points.length < 2) return
      const sheet = sheetRef.current
      const maybeSnap = opts.snapShapes ? recognizeShape(opts.points) : null
      const finalPts = maybeSnap ? maybeSnap.points : opts.points
      const finalTool: StrokeTool = maybeSnap ? maybeSnap.kind : opts.tool
      const firstPt = finalPts[0]
      if (!firstPt) return
      const nearest = sheet ? findNearestBlockUid(sheet, firstPt.x, firstPt.y, zoomScale) : null
      const relPts = nearest
        ? finalPts.map((p) => ({ x: p.x - nearest.rect.x, y: p.y - nearest.rect.y, p: p.p }))
        : finalPts
      const stroke = createStrokeRecord({
        tool: finalTool,
        color: opts.color,
        size: opts.size,
        points: relPts,
      })
      const now = Date.now()
      const item: AnnotationItem = {
        id: stroke.id,
        type: 'ink',
        z: nextAnnotationZ(items),
        locked: false,
        color: opts.color,
        size: 44,
        rotation: 0,
        width: 180,
        anchor: nearest
          ? { kind: 'block', uid: nearest.uid, side: 'auto', dx: 0, dy: 0 }
          : { kind: 'point', side: 'auto', dx: 0, dy: 0, x: 0, y: 0 },
        stroke,
        createdAt: now,
        updatedAt: now,
      }
      upsertAnnotation(doc, item)
    },
    [doc, canEdit, items, sheetRef, zoomScale],
  )

  const eraseInkOverlayAt = useCallback(
    (x: number, y: number) => {
      if (!doc || !canEdit) return
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i]
        if (!it || it.type !== 'ink' || !it.stroke) continue
        const originRect = rectOf(it.anchor, blockRects, board)
        const ox = originRect ? originRect.x : (it.anchor?.x ?? 0)
        const oy = originRect ? originRect.y : (it.anchor?.y ?? 0)
        const rendered = getCachedStrokeRender(it.stroke)
        const hit = rendered.points.some((p) => Math.hypot(p.x + ox - x, p.y + oy - y) <= 14)
        if (hit) {
          deleteAnnotation(doc, it.id)
          break
        }
      }
    },
    [doc, canEdit, items, blockRects, board],
  )

  // Register bridge for SelectionToolbar, SlashMenu, StickerPicker, and PagesView.
  useEffect(() => {
    activeBridge = {
      startArrowFromSelection: () => {
        if (!editor || editor.isDestroyed || !sheetRef.current) return
        const { from } = editor.state.selection
        const domAt = editor.view.domAtPos(from)
        const el =
          (domAt.node instanceof HTMLElement ? domAt.node : domAt.node.parentElement)?.closest<HTMLElement>(
            '[data-uid], [data-id], [uid]',
          ) ?? null
        const uid = el?.getAttribute('data-uid') || el?.getAttribute('data-id') || el?.getAttribute('uid') || undefined
        if (uid) {
          setPendingFrom({ kind: 'block', uid, side: 'auto', dx: 0, dy: 0 })
          setTool('arrow')
        } else {
          setTool('arrow')
        }
      },
      addStickyNote: (opts) => {
        addFloatingItem({
          type: 'note',
          color: opts?.color ?? 'yellow',
          text: opts?.text ?? '',
          width: 190,
          height: 110,
        })
      },
      addLabel: (opts) => {
        addFloatingItem({
          type: 'label',
          color: opts?.color ?? 'palette',
          text: opts?.text ?? '',
          width: 120,
        })
      },
      placeSticker: (st) => {
        addFloatingItem({
          type: 'sticker',
          stickerId: st.id,
          color: st.color ?? 'palette',
          size: st.size ?? 52,
          rotation: st.rotation ?? 0,
        })
      },
      deleteById,
      addInkOverlayStroke,
      eraseInkOverlayAt,
    }
    return () => {
      activeBridge = null
    }
  }, [editor, sheetRef, addFloatingItem, deleteById, addInkOverlayStroke, eraseInkOverlayAt, setTool])

  // Handle clicking blocks when connecting an arrow or re-attaching an orphan.
  useEffect(() => {
    const sheet = sheetRef.current
    if (!sheet || !canEdit || (!reattachId && tool !== 'arrow')) return
    const onClick = (e: MouseEvent) => {
      const hit = e.target as HTMLElement | null
      const block = hit?.closest<HTMLElement>('[data-uid], [data-id], [uid]')
      const card = board ? hit?.closest<HTMLElement>('[data-board-item]') : null
      // On a board a click means the whole card; Alt picks the line inside it.
      const useCard = Boolean(card) && !(e.altKey && block)
      const uid = useCard
        ? card?.getAttribute('data-board-item')
        : block?.getAttribute('data-uid') || block?.getAttribute('data-id') || block?.getAttribute('uid')
      if (!uid) return
      const picked: AnnotationAnchor = { kind: useCard ? 'card' : 'block', uid, side: 'auto', dx: 0, dy: 0 }
      e.preventDefault()
      e.stopPropagation()

      if (reattachId && doc) {
        const item = items.find((i) => i.id === reattachId)
        if (item) {
          if (item.type === 'arrow') {
            upsertAnnotation(doc, { ...item, to: picked })
          } else {
            upsertAnnotation(doc, { ...item, anchor: { ...picked, dx: 24, dy: 12 } })
          }
        }
        setReattachId(null)
        return
      }

      if (tool === 'arrow') {
        if (!pendingFrom) {
          setPendingFrom(picked)
        } else if (pendingFrom.kind === picked.kind && pendingFrom.uid === uid) {
          return
        } else if (doc) {
          const now = Date.now()
          const id = crypto.randomUUID()
          upsertAnnotation(doc, {
            id,
            type: 'arrow',
            z: nextAnnotationZ(items),
            locked: false,
            color: 'palette',
            size: 44,
            rotation: 0,
            width: 180,
            from: pendingFrom,
            to: picked,
            style: DEFAULT_ARROW_STYLE,
            createdAt: now,
            updatedAt: now,
          })
          setPendingFrom(null)
          setTool('select')
          setSelectedId(id)
        }
      }
    }
    sheet.addEventListener('click', onClick, true)
    return () => sheet.removeEventListener('click', onClick, true)
  }, [sheetRef, canEdit, tool, reattachId, pendingFrom, doc, items, setTool, setReattachId, setSelectedId, board])

  const selectedItem = items.find((i) => i.id === selectedId) ?? null
  const isDrawingOverlay = canEdit && !board && (penOverlayActive || tool === 'pen')

  const getLocalPt = (e: React.PointerEvent<HTMLDivElement>): StrokePoint => {
    const base = sheetRef.current?.getBoundingClientRect()
    if (!base) return { x: 0, y: 0, p: 0.5 }
    return {
      x: (e.clientX - base.left) / zoomScale,
      y: (e.clientY - base.top) / zoomScale,
      p: e.pressure > 0 ? e.pressure : 0.5,
    }
  }

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingOverlay) return
    e.preventDefault()
    e.stopPropagation()
    const pt = getLocalPt(e)
    if (penEraserActive) {
      drawingPointerRef.current = e.pointerId
      eraseInkOverlayAt(pt.x, pt.y)
      return
    }
    drawingPointerRef.current = e.pointerId
    draftRef.current = [pt]
    setDraftPoints([pt])
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingOverlay || drawingPointerRef.current !== e.pointerId) return
    const pt = getLocalPt(e)
    if (penEraserActive) {
      eraseInkOverlayAt(pt.x, pt.y)
      return
    }
    draftRef.current.push(pt)
    setDraftPoints([...draftRef.current])
  }

  const handleOverlayPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawingPointerRef.current !== e.pointerId) return
    drawingPointerRef.current = null
    if (!penEraserActive && draftRef.current.length >= 2) {
      addInkOverlayStroke({
        tool: penTool,
        color: penColor,
        size: penSize,
        points: draftRef.current,
        snapShapes: penSnapShapes && !e.altKey,
      })
    }
    draftRef.current = []
    setDraftPoints([])
  }

  if (hidden && !isDrawingOverlay) return null

  const draftPath =
    draftPoints.length > 1 ? buildStrokeOutlinePath(draftPoints, penTool, penSize, false) : ''
  const draftStyle = styleForTool(penTool, penColor, penSize)
  const inChrome = (node: ReactNode) => (board?.chrome ? createPortal(node, board.chrome) : node)

  return (
    <div
      className={cn(
        'mynota-ann-layer pointer-events-none absolute inset-0 z-[var(--z-sticky,10)] overflow-visible',
        (tool === 'arrow' || reattachId) && 'mynota-ann-connecting',
      )}
      // Positions are stored for 100 %. On a sheet the text zooms by font size, so the layer scales
      // itself to stay on the text it is attached to.
      style={
        insideScaled || zoomScale === 1
          ? undefined
          : {
              left: 0,
              right: 'auto',
              bottom: 'auto',
              width: `${100 / zoomScale}%`,
              height: `${100 / zoomScale}%`,
              transform: `scale(${zoomScale})`,
              transformOrigin: '0 0',
            }
      }
      aria-label={t('pages.ann.layerLabel')}
    >
      {/* Inline hint banner when connecting an arrow or re-attaching an orphan */}
      {(tool === 'arrow' || reattachId) && canEdit && inChrome(
        <div className="mynota-print-hide pointer-events-auto sticky top-2 z-[var(--z-toolbar,30)] mx-auto mt-2 flex w-fit items-center gap-2 rounded-full border-2 border-line bg-surface-overlay px-3 py-1 text-xs font-bold text-ink neo-shadow">
          <span>
            {reattachId
              ? t('pages.ann.reattachHint')
              : pendingFrom
                ? t('pages.ann.pickTarget')
                : t('pages.ann.pickSource')}
            {board && ` ${t('pages.board.arrowHint')}`}
          </span>
          <button
            type="button"
            onClick={() => {
              setPendingFrom(null)
              setReattachId(null)
              setTool('select')
            }}
            className="cursor-pointer text-brand underline"
          >
            {t('common.cancel')}
          </button>
        </div>,
      )}

      {/* SVG Layer: connector arrows + anchored freehand ink overlay strokes */}
      <svg className="mynota-ann-svg pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        <defs>
          <marker id="ann-head-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
            <path d="M 1 1 L 9 5 L 1 9 Z" fill="currentColor" />
          </marker>
          <marker id="ann-head-open" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
            <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
          <marker id="ann-head-dot" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto">
            <circle cx="4" cy="4" r="3" fill="currentColor" />
          </marker>
          <marker id="ann-head-bar" markerWidth="6" markerHeight="10" refX="3" refY="5" orient="auto">
            <path d="M 3 1 V 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </marker>
        </defs>

        {items.map((it) => {
          if (it.type === 'arrow') {
            const fromRect = rectOf(it.from, blockRects, board)
            const toRect = rectOf(it.to, blockRects, board)
            if (!fromRect || !toRect) return null
            const sides = bestAnchorSides(fromRect, toRect)
            const fSide: AnchorSide = it.from?.side && it.from.side !== 'auto' ? it.from.side : sides.from
            const tSide: AnchorSide = it.to?.side && it.to.side !== 'auto' ? it.to.side : sides.to
            const p1 = anchorPoint(fromRect, fSide, it.from?.dx ?? 0, it.from?.dy ?? 0)
            const p2 = anchorPoint(toRect, tSide, it.to?.dx ?? 0, it.to?.dy ?? 0)
            const st = it.style ?? DEFAULT_ARROW_STYLE
            const { d, mid } = buildArrowPath(p1, p2, st.curve, fSide, tSide)
            const color = resolveInkCss(st.color)
            const isSel = selectedId === it.id
            return (
              <g
                key={it.id}
                style={{ color }}
                className="pointer-events-auto cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation()
                  setSelectedId(it.id)
                }}
              >
                <path d={d} fill="none" stroke="transparent" strokeWidth="14" />
                <path
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={isSel ? st.width + 1 : st.width}
                  strokeDasharray={dashArrayFor(st.dash)}
                  strokeLinecap="round"
                  markerStart={st.headStart !== 'none' ? `url(#ann-head-${st.headStart})` : undefined}
                  markerEnd={st.headEnd !== 'none' ? `url(#ann-head-${st.headEnd})` : undefined}
                />
                {it.label && (
                  <g transform={`translate(${mid.x}, ${mid.y})`}>
                    <rect
                      x={-Math.max(24, it.label.length * 4)}
                      y={-11}
                      width={Math.max(48, it.label.length * 8)}
                      height={22}
                      rx={11}
                      fill="var(--nb-paper, #fff)"
                      stroke={color}
                      strokeWidth={1.5}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="11"
                      fontWeight="700"
                      fill="var(--nb-ink, #121c1b)"
                    >
                      {it.label}
                    </text>
                  </g>
                )}
              </g>
            )
          }

          if (it.type === 'ink' && it.stroke) {
            const originRect = rectOf(it.anchor, blockRects, board)
            if (isAttached(it.anchor) && !originRect) return null
            const ox = originRect ? originRect.x : (it.anchor?.x ?? 0)
            const oy = originRect ? originRect.y : (it.anchor?.y ?? 0)
            const rendered = getCachedStrokeRender(it.stroke)
            if (!rendered.path) return null
            return (
              <g key={it.id} transform={`translate(${ox}, ${oy})`}>
                {rendered.style.mode === 'fill' ? (
                  <path
                    d={rendered.path}
                    fill={rendered.style.colorCss}
                    fillOpacity={rendered.style.opacity}
                  />
                ) : (
                  <path
                    d={rendered.path}
                    fill="none"
                    stroke={rendered.style.colorCss}
                    strokeWidth={rendered.style.strokeWidth}
                    strokeLinecap={rendered.style.strokeLinecap}
                    strokeLinejoin={rendered.style.strokeLinejoin}
                    strokeOpacity={rendered.style.opacity}
                    style={
                      rendered.style.mixBlendMode
                        ? { mixBlendMode: rendered.style.mixBlendMode }
                        : undefined
                    }
                  />
                )}
              </g>
            )
          }

          return null
        })}

        {/* Active in-progress pen overlay stroke */}
        {draftPath && (
          draftStyle.mode === 'fill' ? (
            <path d={draftPath} fill={draftStyle.colorCss} fillOpacity={draftStyle.opacity} />
          ) : (
            <path
              d={draftPath}
              fill="none"
              stroke={draftStyle.colorCss}
              strokeWidth={draftStyle.strokeWidth}
              strokeLinecap={draftStyle.strokeLinecap}
              strokeLinejoin={draftStyle.strokeLinejoin}
              strokeOpacity={draftStyle.opacity}
            />
          )
        )}
      </svg>

      {/* HTML Layer: floating sticky notes, labels & stickers */}
      <div className="mynota-ann-html pointer-events-none absolute inset-0 overflow-visible">
        {items.map((it) => {
          if (it.type === 'arrow' || it.type === 'ink') return null
          const originRect = rectOf(it.anchor, blockRects, board)
          if (isAttached(it.anchor) && !originRect) return null
          const left = originRect ? originRect.x + (it.anchor?.dx ?? 0) : (it.anchor?.x ?? 120)
          const top = originRect ? originRect.y + (it.anchor?.dy ?? 0) : (it.anchor?.y ?? 120)
          const isSel = selectedId === it.id

          const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
            if (!canEdit || it.locked) return
            if ((e.target as HTMLElement).tagName === 'TEXTAREA' || (e.target as HTMLElement).tagName === 'INPUT') {
              return
            }
            e.stopPropagation()
            setSelectedId(it.id)
            dragNoteRef.current = {
              id: it.id,
              startX: e.clientX,
              startY: e.clientY,
              origDx: isAttached(it.anchor) ? (it.anchor?.dx ?? 0) : (it.anchor?.x ?? 0),
              origDy: isAttached(it.anchor) ? (it.anchor?.dy ?? 0) : (it.anchor?.y ?? 0),
            }
            e.currentTarget.setPointerCapture(e.pointerId)
          }
          const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
            const d = dragNoteRef.current
            if (!d || d.id !== it.id) return
            const dx = d.origDx + (e.clientX - d.startX) / zoomScale
            const dy = d.origDy + (e.clientY - d.startY) / zoomScale
            if (it.anchor && isAttached(it.anchor)) {
              updateItem(it.id, { anchor: { ...it.anchor, dx, dy } })
            } else {
              updateItem(it.id, {
                anchor: { kind: 'point', side: 'auto', dx: 0, dy: 0, x: dx, y: dy },
              })
            }
          }
          const endDrag = () => {
            dragNoteRef.current = null
          }

          if (it.type === 'sticker' && it.stickerId) {
            return (
              <div
                key={it.id}
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                style={{
                  left,
                  top,
                  transform: `rotate(${it.rotation}deg)`,
                  color: resolveInkCss(it.color),
                }}
                className={cn(
                  'pointer-events-auto absolute select-none',
                  canEdit && !it.locked && 'cursor-grab active:cursor-grabbing',
                  isSel && 'rounded-md ring-2 ring-brand ring-offset-2',
                )}
              >
                <StickerSvg def={getStickerDef(it.stickerId)} sizeEm={it.size / 16} color={resolveInkCss(it.color)} />
              </div>
            )
          }

          if (it.type === 'label') {
            return (
              <div
                key={it.id}
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                style={{
                  left,
                  top,
                  borderColor: resolveInkCss(it.color),
                }}
                className={cn(
                  'pointer-events-auto absolute rounded-md border-2 bg-surface px-2 py-0.5 text-xs font-bold text-ink neo-shadow-sm',
                  canEdit && !it.locked && 'cursor-grab active:cursor-grabbing',
                  isSel && 'ring-2 ring-brand ring-offset-1',
                )}
              >
                {canEdit ? (
                  <input
                    type="text"
                    dir="auto"
                    value={it.text ?? ''}
                    placeholder={t('pages.ann.labelPlaceholder')}
                    onChange={(e) => updateItem(it.id, { text: e.target.value.slice(0, 120) })}
                    className="w-24 bg-transparent text-xs font-bold focus:outline-none"
                  />
                ) : (
                  <span dir="auto">{it.text}</span>
                )}
              </div>
            )
          }

          return (
            <div
              key={it.id}
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              style={{
                left,
                top,
                width: it.width,
                minHeight: it.height ?? 92,
                backgroundColor: `color-mix(in srgb, ${resolveInkCss(it.color)} 24%, var(--nb-paper, #fff9db))`,
                borderColor: resolveInkCss(it.color),
                transform: `rotate(${it.rotation || -1}deg)`,
              }}
              className={cn(
                'mynota-ann-note pointer-events-auto absolute rounded-md border-2 p-2.5 neo-shadow',
                canEdit && !it.locked && 'cursor-grab active:cursor-grabbing',
                isSel && 'ring-2 ring-brand ring-offset-2',
              )}
            >
              {canEdit ? (
                <textarea
                  dir="auto"
                  rows={3}
                  value={it.text ?? ''}
                  placeholder={t('pages.ann.notePlaceholder')}
                  onChange={(e) => updateItem(it.id, { text: e.target.value })}
                  className="w-full resize-none bg-transparent text-xs leading-relaxed text-ink focus:outline-none"
                />
              ) : (
                <p dir="auto" className="whitespace-pre-wrap text-xs leading-relaxed text-ink">
                  {it.text}
                </p>
              )}
            </div>
          )
        })}
      </div>

      {/* Pen overlay capture shield (only active when Pen overlay is toggled on) */}
      {isDrawingOverlay && (
        <div
          className={cn(
            'pointer-events-auto absolute inset-0 z-[var(--z-panel,20)]',
            penEraserActive ? 'cursor-cell' : 'cursor-crosshair',
          )}
          style={{ touchAction: 'none' }}
          onPointerDown={handleOverlayPointerDown}
          onPointerMove={handleOverlayPointerMove}
          onPointerUp={handleOverlayPointerUp}
          onPointerCancel={handleOverlayPointerUp}
        />
      )}

      {/* Selected item toolbar */}
      {canEdit && selectedItem && !isDrawingOverlay && inChrome(
        <div className="mynota-print-hide pointer-events-auto sticky bottom-3 z-[var(--z-popover,40)] mx-auto w-fit">
          <AnnotationToolbar
            item={selectedItem}
            onUpdate={(patch) => updateItem(selectedItem.id, patch)}
            onDelete={() => deleteById(selectedItem.id)}
            onDuplicate={() => {
              if (!doc) return
              const now = Date.now()
              upsertAnnotation(doc, {
                ...selectedItem,
                id: crypto.randomUUID(),
                z: nextAnnotationZ(items),
                anchor: selectedItem.anchor
                  ? { ...selectedItem.anchor, dx: selectedItem.anchor.dx + 18, dy: selectedItem.anchor.dy + 18 }
                  : undefined,
                createdAt: now,
                updatedAt: now,
              })
            }}
            onBringForward={() => updateItem(selectedItem.id, { z: nextAnnotationZ(items) })}
            onSendBack={() => updateItem(selectedItem.id, { z: Math.max(0, selectedItem.z - 1) })}
          />
        </div>,
      )}
    </div>
  )
}
