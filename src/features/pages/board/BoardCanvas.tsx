import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Editor } from '@tiptap/core'
import { useTranslation } from 'react-i18next'
import type * as Y from 'yjs'
import { toast } from '@/components/ui'
import { usePreferences } from '@/features/settings/preferencesStore'
import { personName } from '@/features/workspace/live/LivePresence'
import { imageFiles, pickImages } from '../media/imageUploads'
import { usePresence } from '@/features/workspace/live/presenceStore'
import { cn } from '@/lib/cn'
import { wheelZoomFactor } from '@/lib/wheelZoom'
import { nextAnnotationZ, upsertAnnotation } from '../annotations/annDoc'
import { AnnotationOverlay, type AnnotationBoard } from '../annotations/AnnotationOverlay'
import { useAnnotationUi } from '../annotations/annStore'
import type { StrokeRecord, StrokeTool } from '../annotations/schema'
import { DrawingToolbar, type CanvasTool } from '../ink/DrawingToolbar'
import { hitTestStrokes } from '../ink/hitTest'
import {
  appendSketchStroke,
  deleteSketchStrokes,
  getSketchStrokesArray,
  readSketchStrokes,
} from '../ink/inkDoc'
import { recognizeShape } from '../ink/shapeRecognize'
import { createStrokeRecord, strokeBounds, type StrokePoint } from '../ink/strokeCodec'
import { buildStrokeOutlinePath, getCachedStrokeRender, styleForTool } from '../ink/strokeRender'
import { StickerPicker } from '../stickers/StickerPicker'
import { inlineText } from '../snapshot'
import { duplicateBoardItems, removeBoardItems } from './boardActions'
import {
  PATTERN_MIN_ZOOM,
  alignItems,
  boundsOf,
  boxFromPoints,
  boxesIntersect,
  cullItems,
  distributeItems,
  fitView,
  freeSpot,
  panBy,
  readingOrder,
  screenToBoard,
  snapBox,
  visibleBox,
  zoomAt,
  type Box,
  type Point,
  type SnapGuide,
  type View,
} from './boardGeometry'
import { BoardItemView, StrokePaths } from './BoardItemView'
import {
  BOARD_MEASURE,
  drawnHeights,
  DEFAULT_CARD_WIDTH,
  MAIN_CARD_ID,
  MAX_BOARD_ITEMS,
  MIN_ITEM_SIZE,
  addBoardItem,
  boardLimit,
  cardJson,
  growsWithContent,
  hasText,
  nextZ,
  patchBoardItems,
  type BoardItem,
  type BoardItemPatch,
} from './boardModel'
import {
  boardHintSeen,
  markBoardHintSeen,
  readBoardView,
  readMinimap,
  writeBoardView,
  writeMinimap,
} from './boardPrefs'
import { BoardToolbar, SelectionBar, ZoomBar, type BoardTool } from './BoardToolbars'
import { BoardUndo } from './boardUndo'
import { useBoardFacts, useBoardItems } from './useBoardItems'

export interface BoardApi {
  /** The zoomed layer, for pictures of the board. */
  world: HTMLElement
  view: View
  size: { w: number; h: number }
  /** Everything on the board, strokes included. */
  content: Box
  /** Draws every card (no culling) until called with false. */
  renderAll: (on: boolean) => void
}

interface BoardCanvasProps {
  pageId: string
  doc: Y.Doc
  canEdit: boolean
  paper: string
  lineStep: number
  rtl: boolean
  editor: Editor | null
  /** A new board gets the first-time hint. */
  scrollUid?: string | null
  renderEditor: (item: BoardItem, onLimit: () => void, overlayHost: HTMLElement | null) => ReactNode
  renderImage: (item: BoardItem, ui: { selected: boolean; toolbarHost: HTMLElement | null }) => ReactNode
  mainFooter?: ReactNode
  /** Uploads a picture for a new item. Without it, pictures cannot be added here. */
  onAddImage?: (id: string, file: Blob) => void
  onEditingChange?: (id: string | null) => void
  apiRef?: React.RefObject<(() => BoardApi | null) | null>
}

type Drag =
  | { kind: 'pan'; at: Point }
  | { kind: 'marquee'; from: Point; add: Set<string> }
  | { kind: 'move'; ids: string[]; from: Point; box: Box; others: Box[]; started: boolean; tap?: string }
  | { kind: 'resize'; item: BoardItem; edge: 'e' | 'w' | 's' | 'se'; from: Point }
  | { kind: 'pen'; points: StrokePoint[] }
  | { kind: 'erase' }

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

function firstLine(doc: Y.Doc, id: string): string {
  for (const block of cardJson(doc, id).content ?? []) {
    const line = inlineText(block).replace(/\s+/g, ' ').trim()
    if (line) return line.slice(0, 80)
  }
  return ''
}

export function BoardCanvas({
  pageId,
  doc,
  canEdit,
  paper,
  lineStep,
  rtl,
  editor,
  scrollUid,
  renderEditor,
  renderImage,
  mainFooter,
  onAddImage,
  onEditingChange,
  apiRef,
}: BoardCanvasProps) {
  const { t } = useTranslation()
  const items = useBoardItems(doc)
  const { bytes, cardOfBlock } = useBoardFacts(doc, items)

  const viewportRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const [chrome, setChrome] = useState<HTMLDivElement | null>(null)
  const [overlayHost, setOverlayHost] = useState<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<View>({ x: 48, y: 48, k: 1 })
  const [placed, setPlaced] = useState(false)
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [tool, setToolState] = useState<Exclude<BoardTool, 'arrow'>>('select')
  const [space, setSpace] = useState(false)
  const [override, setOverride] = useState<ReadonlyMap<string, Partial<Box>>>(new Map())
  const [guides, setGuides] = useState<SnapGuide[]>([])
  const [marquee, setMarquee] = useState<Box | null>(null)
  const [draft, setDraft] = useState<StrokePoint[]>([])
  const [strokes, setStrokes] = useState<StrokeRecord[]>(() => readSketchStrokes(doc))
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(new Map())
  const [stickersOpen, setStickersOpen] = useState(false)
  const [minimap, setMinimap] = useState(readMinimap)
  const [hint, setHint] = useState(() => canEdit && !boardHintSeen())
  const [showAll, setShowAll] = useState(false)
  const [penTool, setPenTool] = useState<CanvasTool>('pen')
  const [penColor, setPenColor] = useState('palette')
  const [penSizeOwn, setPenSize] = useState<number | null>(null)
  const [snapOwn, setSnapOwn] = useState<boolean | null>(null)
  const prefPenSize = usePreferences((s) => s.defaultPenSize)
  const prefSnap = usePreferences((s) => s.snapShapes)
  const penSize = penSizeOwn ?? prefPenSize
  const snapShapes = snapOwn ?? prefSnap

  const annTool = useAnnotationUi((s) => s.tool)
  const setAnnTool = useAnnotationUi((s) => s.setTool)
  const selectAnn = useAnnotationUi((s) => s.setSelectedId)
  const connecting = annTool === 'arrow'

  const dragRef = useRef<Drag | null>(null)
  const touches = useRef(new Map<number, Point>())
  const pinch = useRef<{ dist: number; mid: Point; view: View } | null>(null)
  const caretAt = useRef<{ x: number; y: number } | null>(null)
  const undoRef = useRef<BoardUndo | null>(null)
  const viewRef = useRef(view)
  const itemsRef = useRef(items)
  const selectionRef = useRef(selection)
  const editingRef = useRef(editingId)
  useEffect(() => {
    viewRef.current = view
    itemsRef.current = items
    selectionRef.current = selection
    editingRef.current = editingId
  })

  useEffect(() => {
    onEditingChange?.(editingId)
  }, [editingId, onEditingChange])

  useEffect(() => {
    if (!canEdit) return
    const undo = new BoardUndo(doc)
    undoRef.current = undo
    return () => {
      undo.destroy()
      undoRef.current = null
    }
  }, [doc, canEdit])

  useEffect(() => {
    const arr = getSketchStrokesArray(doc)
    const read = () => setStrokes(readSketchStrokes(doc))
    read()
    arr.observe(read)
    return () => arr.unobserve(read)
  }, [doc])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ---- geometry of what is drawn right now -------------------------------------------------
  const placedItems = useMemo(
    () =>
      items.map((i) => {
        const grown = growsWithContent(i) ? heights.get(i.id) : undefined
        const over = override.get(i.id)
        return over || (grown !== undefined && grown !== i.h)
          ? { ...i, ...(grown !== undefined ? { h: grown } : {}), ...over }
          : i
      }),
    [items, heights, override],
  )
  const itemRects = useMemo(
    () => new Map(placedItems.map((i) => [i.id, { x: i.x, y: i.y, w: i.w, h: i.h }])),
    [placedItems],
  )
  const strokeBox = useMemo(
    () =>
      boundsOf(
        strokes.map((s) => {
          const b = strokeBounds(getCachedStrokeRender(s).points, s.size)
          return { x: b.minX, y: b.minY, w: b.width, h: b.height }
        }),
      ),
    [strokes],
  )
  const contentBox = useMemo(
    () => boundsOf([...placedItems, ...(strokeBox ? [strokeBox] : [])]) ?? { x: 0, y: 0, w: 794, h: 400 },
    [placedItems, strokeBox],
  )
  const contentRef = useRef(contentBox)
  useEffect(() => {
    contentRef.current = contentBox
  }, [contentBox])

  const order = useMemo(() => readingOrder(items, rtl).map((i) => i.id), [items, rtl])
  const { live, light } = useMemo(
    () =>
      showAll
        ? { live: new Set(items.map((i) => i.id)), light: new Set<string>() }
        : cullItems(placedItems, view, size.w || 1200, size.h || 800, {
            keep: new Set(editingId ? [editingId] : []),
          }),
    [placedItems, view, size, editingId, showAll, items],
  )

  // First look: where this person was, else the block from the link, else everything.
  if (!placed && size.w > 0) {
    setPlaced(true)
    const card = scrollUid ? cardOfBlock(scrollUid) : undefined
    const target = card ? itemRects.get(card) : undefined
    const main = itemRects.get(MAIN_CARD_ID)
    const only = items.length === 1 && !strokes.length && main
    setView(
      target
        ? fitView({ ...target, h: Math.min(target.h, size.h) }, size.w, size.h)
        : (readBoardView(pageId) ??
            (only
              ? { k: 1, x: Math.max(24, (size.w - main.w) / 2), y: 120 }
              : fitView(contentBox, size.w, size.h, 72))),
    )
  }

  useEffect(() => {
    if (!placed) return
    const timer = setTimeout(() => writeBoardView(pageId, view), 400)
    return () => clearTimeout(timer)
  }, [pageId, view, placed])

  useEffect(() => {
    if (!scrollUid || !placed) return
    const timer = setTimeout(() => {
      const el = worldRef.current?.querySelector<HTMLElement>(`[data-uid="${CSS.escape(scrollUid)}"]`)
      el?.classList.add('mynota-block-highlight')
      setTimeout(() => el?.classList.remove('mynota-block-highlight'), 1800)
    }, 300)
    return () => clearTimeout(timer)
  }, [scrollUid, placed])

  // ---- helpers ------------------------------------------------------------------------------
  const local = useCallback((e: { clientX: number; clientY: number }): Point => {
    const r = viewportRef.current?.getBoundingClientRect()
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }
  }, [])
  const toBoard = useCallback(
    (e: { clientX: number; clientY: number }) => screenToBoard(local(e), viewRef.current),
    [local],
  )
  const centre = useCallback((): Point => {
    const el = viewportRef.current
    return screenToBoard(
      { x: (el?.clientWidth ?? 0) / 2, y: (el?.clientHeight ?? 0) / 2 },
      viewRef.current,
    )
  }, [])
  const focusItem = useCallback((id: string) => {
    requestAnimationFrame(() =>
      worldRef.current
        ?.querySelector<HTMLElement>(`[data-board-item="${CSS.escape(id)}"]`)
        ?.focus({ preventScroll: true }),
    )
  }, [])
  const reveal = useCallback((id: string) => {
    const item = itemsRef.current.find((i) => i.id === id)
    const el = viewportRef.current
    if (!item || !el) return
    setView((v) => {
      const seen = visibleBox(v, el.clientWidth, el.clientHeight)
      if (boxesIntersect({ x: item.x, y: item.y, w: Math.min(item.w, 80), h: Math.min(item.h, 40) }, seen))
        return v
      return {
        ...v,
        x: el.clientWidth / 2 - (item.x + item.w / 2) * v.k,
        y: Math.max(72, el.clientHeight / 2 - (item.y + Math.min(item.h, seen.h) / 2) * v.k),
      }
    })
  }, [])

  const setTool = (next: BoardTool) => {
    if (next === 'arrow') {
      setToolState('select')
      setEditingId(null)
      setAnnTool('arrow')
      return
    }
    if (connecting) setAnnTool('select')
    if (next === 'pen') {
      setEditingId(null)
      setSelection(new Set())
    }
    setToolState(next)
  }

  // The annotations panel has its own pen button; on a board it means the board pen.
  if (annTool === 'pen') {
    setAnnTool('select')
    if (canEdit) setToolState('pen')
  }

  const closeHint = useCallback(() => {
    setHint(false)
    markBoardHintSeen()
  }, [])

  const isFull = useCallback((): boolean => {
    if (boardLimit(itemsRef.current.length, bytes) !== 'full') return false
    toast(t('pages.board.full'), 'danger')
    return true
  }, [bytes, t])

  const addItem = useCallback(
    (partial: Partial<BoardItem> & Pick<BoardItem, 'type'>, at?: Point, edit = false) => {
      if (!canEdit || isFull()) return null
      const w = partial.w ?? DEFAULT_CARD_WIDTH
      const h = partial.h ?? 72
      const c = at ?? centre()
      const spot = at
        ? { x: at.x, y: at.y }
        : freeSpot({ x: c.x - w / 2, y: c.y - h / 2, w, h }, itemsRef.current)
      const item: BoardItem = {
        id: crypto.randomUUID(),
        rot: 0,
        locked: false,
        z: nextZ(itemsRef.current),
        ...partial,
        w,
        h,
        x: Math.round(spot.x),
        y: Math.round(spot.y),
      }
      undoRef.current?.begin()
      const ok = addBoardItem(doc, item)
      undoRef.current?.watchCard(item.id)
      undoRef.current?.end()
      if (!ok) {
        toast(t('pages.board.full'), 'danger')
        return null
      }
      setSelection(new Set([item.id]))
      if (edit) {
        caretAt.current = null
        setEditingId(item.id)
      }
      closeHint()
      return item.id
    },
    [canEdit, isFull, centre, doc, t, closeHint],
  )
  const addText = useCallback((at?: Point) => addItem({ type: 'text' }, at, true), [addItem])
  const addNote = useCallback(
    (at?: Point) => addItem({ type: 'note', w: 220, h: 120, border: 'none' }, at, true),
    [addItem],
  )

  const addImages = useCallback(
    (files: readonly Blob[], at?: Point) => {
      files.forEach((file, i) => {
        const spot = at ? { x: at.x + i * 32, y: at.y + i * 32 } : undefined
        const id = addItem({ type: 'image', w: 360, h: 270, status: 'uploading' }, spot)
        if (id) onAddImage?.(id, file)
      })
    },
    [addItem, onAddImage],
  )

  const patchSelected = useCallback(
    (patch: BoardItemPatch, filter: (i: BoardItem) => boolean = () => true) => {
      const map = new Map<string, BoardItemPatch>()
      for (const i of itemsRef.current)
        if (selectionRef.current.has(i.id) && filter(i)) {
          const h = patch.fixedH ? { h: itemRects.get(i.id)?.h ?? i.h } : {}
          map.set(i.id, { ...patch, ...h })
        }
      patchBoardItems(doc, map)
    },
    [doc, itemRects],
  )
  const moveItems = useCallback(
    (at: ReadonlyMap<string, Point>) =>
      patchBoardItems(
        doc,
        new Map([...at].map(([id, p]) => [id, { x: Math.round(p.x), y: Math.round(p.y) }])),
      ),
    [doc],
  )
  const deleteSelected = useCallback(() => {
    const undo = undoRef.current
    undo?.begin()
    const n = removeBoardItems(
      doc,
      itemsRef.current.filter((i) => selectionRef.current.has(i.id) && !i.locked).map((i) => i.id),
    )
    undo?.end()
    if (!n) return
    setSelection(new Set())
    viewportRef.current?.focus({ preventScroll: true })
    toast(t('pages.board.deleted', { count: n }), 'info', {
      action: { label: t('pages.board.undo'), onClick: () => undoRef.current?.undo() },
    })
  }, [doc, t])
  const duplicateSelected = useCallback(() => {
    if (itemsRef.current.length + selectionRef.current.size > MAX_BOARD_ITEMS || isFull()) return
    undoRef.current?.begin()
    const made = duplicateBoardItems(doc, selectionRef.current, {
      watch: (id) => undoRef.current?.watchCard(id),
    })
    undoRef.current?.end()
    if (made.length) setSelection(new Set(made))
  }, [doc, isFull])

  const startEditing = useCallback(
    (id: string, at?: { x: number; y: number }) => {
      const item = itemsRef.current.find((i) => i.id === id)
      if (!canEdit || !item || item.locked || !hasText(item)) return
      caretAt.current = at ?? null
      setSelection(new Set([id]))
      setEditingId(id)
    },
    [canEdit],
  )
  const stopEditing = useCallback(() => {
    const id = editingRef.current
    if (!id) return
    setEditingId(null)
    focusItem(id)
  }, [focusItem])

  // Put the caret where the person clicked, once the editor of that card exists.
  useEffect(() => {
    if (!editingId || !editor || editor.isDestroyed) return
    const at = caretAt.current
    caretAt.current = null
    const frame = requestAnimationFrame(() => {
      if (editor.isDestroyed) return
      const pos = at ? editor.view.posAtCoords({ left: at.x, top: at.y })?.pos : undefined
      editor.commands.focus(pos ?? 'end', { scrollIntoView: false })
    })
    return () => cancelAnimationFrame(frame)
  }, [editingId, editor])

  // Heights are shared from the device that types, so other devices place arrows correctly.
  const onMeasure = useCallback((id: string, h: number) => {
    setHeights((prev) => {
      if (Math.abs((prev.get(id) ?? -1) - h) < 1) return prev
      return new Map(prev).set(id, h)
    })
  }, [])
  useEffect(() => {
    if (!canEdit || !editingId) return
    const h = heights.get(editingId)
    const stored = items.find((i) => i.id === editingId)?.h
    if (h === undefined || stored === undefined || Math.abs(h - stored) < 2) return
    const timer = setTimeout(
      () => patchBoardItems(doc, new Map([[editingId, { h: Math.round(h) }]]), BOARD_MEASURE),
      500,
    )
    return () => clearTimeout(timer)
  }, [heights, editingId, items, canEdit, doc])

  useEffect(() => {
    drawnHeights.set(doc, heights)
  }, [doc, heights])

  // ---- who is moving what -------------------------------------------------------------------
  const pageCursors = usePresence((s) => s.pageCursors)
  const people = usePresence((s) => s.people)
  const draggedBy = useMemo(() => {
    const out = new Map<string, string>()
    for (const c of Object.values(pageCursors))
      if (c.pageId === pageId && c.anchor.startsWith('drag_'))
        out.set(
          c.anchor.slice(5),
          t('pages.board.moving', {
            name: personName(people[c.userId]) || t('pages.board.someone'),
          }),
        )
    return out
  }, [pageCursors, people, pageId, t])
  const tellDrag = (id: string | null) => {
    const key = id ? `drag_${id}` : null
    usePresence.getState().link?.movePageCursor(pageId, key, key)
  }

  // ---- pointer ------------------------------------------------------------------------------
  const eraseAt = (p: Point) => {
    const hit = hitTestStrokes(readSketchStrokes(doc), p.x, p.y, { zoom: viewRef.current.k })
    if (hit.length) deleteSketchStrokes(doc, new Set(hit))
  }

  const finishStroke = (points: StrokePoint[], noSnap: boolean) => {
    if (points.length < 2) return
    const shape = snapShapes && !noSnap ? recognizeShape(points) : null
    const pts = shape ? shape.points : points
    const kind = (shape ? shape.kind : penTool) as StrokeTool
    const first = pts[0]
    if (!first) return
    // A stroke that starts on a card belongs to it and moves with it.
    const under = [...placedItems]
      .reverse()
      .find((i) => boxesIntersect(i, { x: first.x, y: first.y, w: 0.1, h: 0.1 }))
    const rel = under ? pts.map((p) => ({ ...p, x: p.x - under.x, y: p.y - under.y })) : pts
    const stroke = createStrokeRecord({ tool: kind, color: penColor, size: penSize, points: rel })
    if (!under) {
      appendSketchStroke(doc, stroke)
      return
    }
    const now = Date.now()
    upsertAnnotation(doc, {
      id: stroke.id,
      type: 'ink',
      z: nextAnnotationZ(useAnnotationUi.getState().items),
      locked: false,
      color: penColor,
      size: 44,
      rotation: 0,
      width: 180,
      anchor: { kind: 'card', uid: under.id, side: 'auto', dx: 0, dy: 0 },
      stroke,
      createdAt: now,
      updatedAt: now,
    })
  }

  /** Menus and dialogs are drawn elsewhere, but React still sends their events here. */
  const outside = (target: HTMLElement) =>
    !viewportRef.current?.contains(target) || Boolean(target.closest('[data-board-chrome]'))

  const startDrag = (e: React.PointerEvent, drag: Drag, capture = true) => {
    dragRef.current = drag
    if (capture) viewportRef.current?.setPointerCapture(e.pointerId)
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (outside(target)) return
    const at = local(e)
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, at)
      if (touches.current.size === 2) {
        const [a, b] = [...touches.current.values()]
        if (a && b) {
          cancelDrag()
          pinch.current = {
            dist: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)),
            mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
            view: viewRef.current,
          }
        }
        return
      }
    }
    if (e.button === 1 || (e.button === 0 && (space || tool === 'hand'))) {
      e.preventDefault()
      startDrag(e, { kind: 'pan', at })
      return
    }
    if (e.button !== 0) return
    const p = toBoard(e)
    if (canEdit && tool === 'pen') {
      e.preventDefault()
      if (penTool === 'hand') startDrag(e, { kind: 'pan', at })
      else if (penTool === 'eraser') {
        startDrag(e, { kind: 'erase' })
        eraseAt(p)
      } else {
        const first = { ...p, p: e.pressure > 0 ? e.pressure : 0.5 }
        startDrag(e, { kind: 'pen', points: [first] })
        setDraft([first])
      }
      return
    }
    if (connecting || target.closest('.mynota-ann-layer')) return
    const itemEl = target.closest<HTMLElement>('[data-board-item]')
    const id = itemEl?.dataset.boardItem
    const edge = target.closest<HTMLElement>('[data-edge]')?.dataset.edge as
      | 'e' | 'w' | 's' | 'se' | undefined
    if (edge) {
      const sel = placedItems.find((i) => selection.has(i.id))
      if (sel && canEdit) {
        e.preventDefault()
        undoRef.current?.begin()
        startDrag(e, { kind: 'resize', item: sel, edge, from: p })
      }
      return
    }
    const byHandle = Boolean(target.closest('[data-card-handle]'))
    if (id && id === editingId && !byHandle) return // the editor handles its own clicks
    if (id) {
      if (target.closest('button,a,input,textarea,select,summary,[role="button"]')) return
      if (editingId && !byHandle) setEditingId(null)
      selectAnn(null)
      const add = e.shiftKey
      const wasSelected = selection.has(id)
      let next = new Set(selection)
      if (add) {
        if (wasSelected) next.delete(id)
        else next.add(id)
      } else if (!wasSelected) next = new Set([id])
      setSelection(next)
      const moving = placedItems.filter((i) => next.has(i.id) && !i.locked)
      if (!canEdit || add || !moving.length || !moving.some((i) => i.id === id)) return
      startDrag(
        e,
        {
          kind: 'move',
          ids: moving.map((i) => i.id),
          from: p,
          box: boundsOf(moving) ?? { x: 0, y: 0, w: 0, h: 0 },
          others: placedItems.filter(
            (i) => !next.has(i.id) && boxesIntersect(i, visibleBox(viewRef.current, size.w, size.h)),
          ),
          started: false,
          ...(e.pointerType === 'touch' && wasSelected ? { tap: id } : {}),
        },
        false,
      )
      return
    }
    // Empty board
    if (editingId) setEditingId(null)
    selectAnn(null)
    if (e.pointerType === 'touch') startDrag(e, { kind: 'pan', at })
    else startDrag(e, { kind: 'marquee', from: p, add: e.shiftKey ? new Set(selection) : new Set() }, false)
    if (!e.shiftKey) setSelection(new Set())
  }

  const cancelDrag = () => {
    if (dragRef.current?.kind === 'move' || dragRef.current?.kind === 'resize') undoRef.current?.end()
    dragRef.current = null
    setOverride(new Map())
    setGuides([])
    setMarquee(null)
    setDraft([])
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const at = local(e)
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, at)
      const start = pinch.current
      const [a, b] = [...touches.current.values()]
      if (start && a && b) {
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        const k = start.view.k * (Math.hypot(a.x - b.x, a.y - b.y) / start.dist)
        setView(panBy(zoomAt(start.view, start.mid, k), mid.x - start.mid.x, mid.y - start.mid.y))
        return
      }
    }
    const drag = dragRef.current
    if (!drag) return
    const p = toBoard(e)
    const k = viewRef.current.k
    if (drag.kind === 'pan') {
      const dx = at.x - drag.at.x
      const dy = at.y - drag.at.y
      drag.at = at
      setView((v) => panBy(v, dx, dy))
    } else if (drag.kind === 'pen') {
      drag.points.push({ ...p, p: e.pressure > 0 ? e.pressure : 0.5 })
      setDraft([...drag.points])
    } else if (drag.kind === 'erase') eraseAt(p)
    else if (drag.kind === 'marquee') {
      const box = boxFromPoints(drag.from, p)
      if (!marquee && Math.max(box.w, box.h) * k < 4) return
      if (!marquee) viewportRef.current?.setPointerCapture(e.pointerId)
      setMarquee(box)
      setSelection(
        new Set([...drag.add, ...placedItems.filter((i) => boxesIntersect(i, box)).map((i) => i.id)]),
      )
    } else if (drag.kind === 'move') {
      let dx = p.x - drag.from.x
      let dy = p.y - drag.from.y
      if (!drag.started) {
        if (Math.hypot(dx, dy) * k < 4) return
        drag.started = true
        undoRef.current?.begin()
        viewportRef.current?.setPointerCapture(e.pointerId)
        tellDrag(drag.ids[0] ?? null)
      }
      let lines: SnapGuide[] = []
      if (!e.altKey) {
        const snap = snapBox({ ...drag.box, x: drag.box.x + dx, y: drag.box.y + dy }, drag.others, 6 / k)
        dx += snap.dx
        dy += snap.dy
        lines = snap.guides
      }
      setGuides(lines)
      const byId = new Map(items.map((i) => [i.id, i]))
      setOverride(
        new Map(
          drag.ids.flatMap((id) => {
            const i = byId.get(id)
            return i ? [[id, { x: i.x + dx, y: i.y + dy }] as const] : []
          }),
        ),
      )
    } else {
      const { item, edge, from } = drag
      const dx = p.x - from.x
      const dy = p.y - from.y
      const box: Partial<Box> = {}
      if (edge === 'w') {
        const w = Math.max(MIN_ITEM_SIZE, item.w - dx)
        box.w = w
        box.x = item.x + item.w - w
      } else if (edge !== 's') box.w = Math.max(MIN_ITEM_SIZE, item.w + dx)
      if (item.type === 'image') {
        // The height follows from the picture.
      } else if (!hasText(item)) {
        const ratio = item.h / item.w
        const free = edge === 'se' && e.shiftKey && item.type === 'drawing'
        box.h = free ? Math.max(MIN_ITEM_SIZE, item.h + dy) : Math.max(8, (box.w ?? item.w) * ratio)
      } else if (item.fixedH && (edge === 's' || edge === 'se'))
        box.h = Math.max(MIN_ITEM_SIZE, item.h + dy)
      setOverride(new Map([[item.id, box]]))
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    touches.current.delete(e.pointerId)
    if (touches.current.size < 2) pinch.current = null
    const drag = dragRef.current
    dragRef.current = null
    if (!drag) return
    if (drag.kind === 'pen') {
      finishStroke(drag.points, e.altKey)
      setDraft([])
    } else if (drag.kind === 'move') {
      if (drag.started) {
        patchBoardItems(
          doc,
          new Map(
            [...override].map(([id, b]) => [id, { x: Math.round(b.x ?? 0), y: Math.round(b.y ?? 0) }]),
          ),
        )
        undoRef.current?.end()
        tellDrag(null)
      } else if (drag.tap) startEditing(drag.tap, { x: e.clientX, y: e.clientY })
      else if (!e.shiftKey && selection.size > 1) {
        const id = (e.target as HTMLElement).closest<HTMLElement>('[data-board-item]')?.dataset.boardItem
        if (id) setSelection(new Set([id]))
      }
    } else if (drag.kind === 'resize') {
      const b = override.get(drag.item.id)
      if (b)
        patchBoardItems(
          doc,
          new Map([
            [
              drag.item.id,
              Object.fromEntries(Object.entries(b).map(([key, v]) => [key, Math.round(v)])),
            ],
          ]),
        )
      undoRef.current?.end()
    }
    setOverride(new Map())
    setGuides([])
    setMarquee(null)
  }

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (!canEdit || tool !== 'select' || connecting) return
    if (outside(target) || target.closest('.mynota-ann-layer,[data-edge]')) return
    const id = target.closest<HTMLElement>('[data-board-item]')?.dataset.boardItem
    if (id) {
      if (id !== editingId) startEditing(id, { x: e.clientX, y: e.clientY })
    } else addText(toBoard(e))
  }

  /** Drag from the toolbar onto the board. */
  const dragNew = (kind: 'text' | 'note', down: React.PointerEvent) => {
    const from = { x: down.clientX, y: down.clientY }
    const up = (e: PointerEvent) => {
      window.removeEventListener('pointerup', up)
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 24) return
      const over = document.elementFromPoint(e.clientX, e.clientY)
      if (!viewportRef.current?.contains(over) || over?.closest('[data-board-chrome]')) return
      if (kind === 'text') addText(toBoard(e))
      else addNote(toBoard(e))
    }
    window.addEventListener('pointerup', up)
  }

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('[data-board-chrome]')) return
      if (!e.ctrlKey && !e.metaKey) {
        // Long text in a fixed-height card scrolls first.
        const card = target.closest<HTMLElement>('[data-board-item]')
        if (card && card.scrollHeight > card.clientHeight + 1 && getComputedStyle(card).overflowY === 'auto') {
          const atEnd = e.deltaY > 0
            ? card.scrollTop + card.clientHeight >= card.scrollHeight - 1
            : card.scrollTop <= 0
          if (!atEnd) return
        }
      }
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 18 : 1
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect()
        const at = { x: e.clientX - r.left, y: e.clientY - r.top }
        const factor = wheelZoomFactor(e)
        setView((v) => zoomAt(v, at, v.k * factor))
      } else {
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
        setView((v) => panBy(v, -dx * unit, -dy * unit))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const zoomBy = (factor: number) =>
    setView((v) => zoomAt(v, { x: size.w / 2, y: size.h / 2 }, v.k * factor))
  const fitAll = () => setView(fitView(contentBox, size.w, size.h, 72))
  const fitSelection = () =>
    setView(fitView(boundsOf(placedItems.filter((i) => selection.has(i.id))), size.w, size.h, 72))

  // ---- keyboard -----------------------------------------------------------------------------
  useEffect(() => {
    const inBoard = (target: EventTarget | null) =>
      target === document.body ||
      (target instanceof Node && Boolean(viewportRef.current?.contains(target)))
    const onKey = (e: KeyboardEvent) => {
      if (!inBoard(e.target)) return
      // Labels, covers and crop of a picture have their own keys.
      if (e.target instanceof Element && e.target.closest('[data-picture-editing]')) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      const field =
        e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
      if (canEdit && mod && !e.altKey && !field && (key === 'z' || key === 'y')) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (key === 'y' || e.shiftKey) undoRef.current?.redo()
        else undoRef.current?.undo()
        return
      }
      if (canEdit && mod && e.altKey && key === 't') {
        e.preventDefault()
        e.stopImmediatePropagation()
        addText()
        return
      }
      if (mod && key === '0') {
        e.preventDefault()
        setView((v) => zoomAt(v, { x: size.w / 2, y: size.h / 2 }, 1))
        return
      }
      if (isTyping(e.target)) return
      const chosen = selectionRef.current
      if (key === ' ') {
        e.preventDefault()
        setSpace(true)
      } else if (key === 'tab') {
        if (!order.length || (e.target as HTMLElement).closest?.('[data-board-chrome]')) return
        const now = order.findIndex((id) => chosen.has(id))
        const next = order[now + (e.shiftKey ? -1 : 1)]
        if (!next) return // leaves the board at either end
        e.preventDefault()
        setSelection(new Set([next]))
        reveal(next)
        focusItem(next)
      } else if (key === 'enter') {
        const id = chosen.size === 1 ? [...chosen][0] : undefined
        if (id && !(e.target as HTMLElement).closest?.('button,a')) {
          e.preventDefault()
          startEditing(id)
        }
      } else if (key === 'escape') {
        setAnnTool('select')
        setToolState('select')
        setSelection(new Set())
      } else if (canEdit && chosen.size && (key === 'delete' || key === 'backspace')) {
        e.preventDefault()
        deleteSelected()
      } else if (canEdit && mod && key === 'd') {
        e.preventDefault()
        duplicateSelected()
      } else if (mod && key === 'a') {
        e.preventDefault()
        setSelection(new Set(itemsRef.current.map((i) => i.id)))
      } else if (canEdit && chosen.size && key.startsWith('arrow') && !mod) {
        e.preventDefault()
        const by = e.shiftKey ? 10 : 1
        const dx = key === 'arrowleft' ? -by : key === 'arrowright' ? by : 0
        const dy = key === 'arrowup' ? -by : key === 'arrowdown' ? by : 0
        moveItems(
          new Map(
            itemsRef.current
              .filter((i) => chosen.has(i.id) && !i.locked)
              .map((i) => [i.id, { x: i.x + dx, y: i.y + dy }]),
          ),
        )
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpace(false)
    }
    // Menus inside the editor close themselves with Escape first; only then does the card.
    // ProseMirror cancels every Escape, so look at whether it did something with it.
    let before: { menu: boolean; state: unknown } | null = null
    const beforeEscape = (e: KeyboardEvent) => {
      before =
        e.key === 'Escape'
          ? { menu: Boolean(overlayHost?.querySelector(':scope > :not(dialog:not([open]))')), state: editor?.state }
          : null
    }
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !editingRef.current || !before) return
      if (!(e.target instanceof HTMLElement) || !e.target.isContentEditable || !inBoard(e.target)) return
      if (!before.menu && before.state === editor?.state) stopEditing()
    }
    window.addEventListener('keydown', beforeEscape, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keydown', onEscape)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', beforeEscape, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keydown', onEscape)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [
    canEdit, editor, order, overlayHost, size, addText, deleteSelected, duplicateSelected, focusItem,
    moveItems, reveal, setAnnTool, startEditing, stopEditing,
  ])

  useEffect(() => {
    if (!canEdit || !onAddImage) return
    const onPaste = (e: ClipboardEvent) => {
      const inside = e.target === document.body || (e.target instanceof Node && viewportRef.current?.contains(e.target))
      if (!inside || isTyping(e.target)) return
      const files = imageFiles(e.clipboardData)
      if (!files.length) return
      e.preventDefault()
      addImages(files)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [canEdit, onAddImage, addImages])

  // ---- for pictures of the board ------------------------------------------------------------
  useEffect(() => {
    if (!apiRef) return
    apiRef.current = () => {
      const el = viewportRef.current
      return worldRef.current && el
        ? {
            world: worldRef.current,
            view: viewRef.current,
            size: { w: el.clientWidth, h: el.clientHeight },
            content: contentRef.current,
            renderAll: setShowAll,
          }
        : null
    }
    return () => {
      apiRef.current = null
    }
  }, [apiRef])

  const annBoard = useMemo<AnnotationBoard>(
    () => ({ itemRects, cardOfBlock, viewCentre: centre, chrome }),
    [itemRects, cardOfBlock, centre, chrome],
  )

  const onFocusItem = useCallback((id: string) => {
    if (!dragRef.current && !selectionRef.current.has(id)) setSelection(new Set([id]))
  }, [])
  const onLimit = useCallback(() => toast(t('pages.board.cardFull'), 'danger'), [t])
  const drawEditor = useCallback(
    (item: BoardItem) => renderEditor(item, onLimit, overlayHost),
    [renderEditor, onLimit, overlayHost],
  )
  const drawImage = useCallback(
    (item: BoardItem, isSelected: boolean) =>
      renderImage(item, { selected: isSelected && selection.size === 1, toolbarHost: chrome }),
    [renderImage, selection.size, chrome],
  )

  const selected = placedItems.filter((i) => selection.has(i.id))
  const one = selected.length === 1 ? selected[0] : undefined
  const limit = boardLimit(items.length, bytes)
  const seen = visibleBox(view, size.w, size.h)
  // The paper follows the view in whole pattern steps, so its lines never slide.
  const step = paper === 'grid' || paper === 'dot' ? 24 : lineStep
  const paperBox = {
    x: Math.floor(seen.x / step - 2) * step,
    y: Math.floor(seen.y / step - 2) * step,
    w: seen.w + step * 5,
    h: seen.h + step * 5,
  }
  const draftStyle = styleForTool(penTool as StrokeTool, penColor, penSize)
  const draftPath =
    draft.length > 1 ? buildStrokeOutlinePath(draft, penTool as StrokeTool, penSize, false) : ''
  const px = 1 / view.k

  return (
    <div
      ref={viewportRef}
      dir="ltr"
      tabIndex={-1}
      role="application"
      aria-label={t('pages.board.canvas')}
      data-board-viewport
      className={cn(
        'mynota-board-viewport relative min-h-0 flex-1 overflow-hidden outline-none select-none',
        (space || tool === 'hand') && 'cursor-grab active:cursor-grabbing',
        tool === 'pen' && 'cursor-crosshair',
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      onDragOver={(e) => {
        if (canEdit && onAddImage && !editingId) e.preventDefault()
      }}
      onDrop={(e) => {
        const files = imageFiles(e.dataTransfer)
        if (!files.length || !canEdit || !onAddImage) return
        // Into the text when a card is being edited, otherwise onto the board.
        if ((e.target as HTMLElement).isContentEditable) return
        e.preventDefault()
        addImages(files, toBoard(e))
      }}
      onScroll={(e) => {
        // The browser scrolls to keep the caret in sight; a board does that by moving the view.
        const el = e.currentTarget
        if (e.target !== el || (!el.scrollLeft && !el.scrollTop)) return
        const dx = el.scrollLeft
        const dy = el.scrollTop
        el.scrollLeft = 0
        el.scrollTop = 0
        setView((v) => panBy(v, -dx, -dy))
      }}
    >
      <div
        ref={worldRef}
        data-board-world
        className="absolute left-0 top-0 h-px w-px"
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
          transformOrigin: '0 0',
        }}
      >
        {view.k >= PATTERN_MIN_ZOOM && paper !== 'blank' && (
          <div
            aria-hidden
            data-board-paper
            className="mynota-sheet-paper mynota-board-paper"
            data-nb-paper={paper}
            style={{ left: paperBox.x, top: paperBox.y, width: paperBox.w, height: paperBox.h }}
          />
        )}

        {placedItems.map((item) => {
          const mode = item.id === editingId ? 'edit' : live.has(item.id) ? 'live' : light.has(item.id) ? 'light' : null
          if (!mode) return null
          return (
            <BoardItemView
              key={item.id}
              doc={doc}
              item={item}
              x={item.x}
              y={item.y}
              mode={mode}
              selected={selection.has(item.id)}
              canEdit={canEdit}
              rtl={rtl}
              label={
                hasText(item)
                  ? firstLine(doc, item.id) ||
                    t(item.id === MAIN_CARD_ID ? 'pages.board.mainCard' : 'pages.board.emptyCard')
                  : item.alt || t(item.type === 'sticker' ? 'pages.board.sticker' : 'pages.board.image')
              }
              index={order.indexOf(item.id) + 1}
              total={items.length}
              draggedBy={draggedBy.get(item.id)}
              renderEditor={drawEditor}
              renderImage={drawImage}
              footer={item.id === MAIN_CARD_ID && mode !== 'light' ? mainFooter : undefined}
              onMeasure={onMeasure}
              onFocus={onFocusItem}
            />
          )
        })}

        <svg
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 h-px w-px overflow-visible"
          style={{ zIndex: 'var(--z-sticky, 10)' }}
        >
          <StrokePaths strokes={strokes} />
          {draftPath &&
            (draftStyle.mode === 'fill' ? (
              <path d={draftPath} fill={draftStyle.colorCss} fillOpacity={draftStyle.opacity} />
            ) : (
              <path
                d={draftPath}
                fill="none"
                stroke={draftStyle.colorCss}
                strokeWidth={draftStyle.strokeWidth}
                strokeLinecap={draftStyle.strokeLinecap}
                strokeOpacity={draftStyle.opacity}
              />
            ))}
        </svg>

        <AnnotationOverlay
          doc={doc}
          editor={editor}
          canEdit={canEdit}
          sheetRef={worldRef}
          zoom={view.k * 100}
          insideScaled
          board={annBoard}
        />

        {/* Selection frame, resize handles, snap lines and marquee keep their size at any zoom. */}
        <div data-board-controls className="mynota-print-hide">
          {canEdit && one && !one.locked && !connecting && tool === 'select' && (
            <SelectionFrame item={one} px={px} label={t('pages.board.resize')} editing={editingId === one.id} />
          )}
          {guides.map((g, i) => (
            <div
              key={i}
              aria-hidden
              className="pointer-events-none absolute bg-danger"
              style={{
                zIndex: 60,
                ...(g.axis === 'x'
                  ? { left: g.at, top: g.from, width: px, height: g.to - g.from }
                  : { top: g.at, left: g.from, height: px, width: g.to - g.from }),
              }}
            />
          ))}
          {marquee && (
            <div
              aria-hidden
              className="pointer-events-none absolute border-brand bg-brand/10"
              style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h, borderWidth: px, zIndex: 60 }}
            />
          )}
        </div>
      </div>

      {/* Fixed controls */}
      <div
        data-board-chrome
        dir={rtl ? 'rtl' : 'ltr'}
        className="mynota-print-hide pointer-events-none absolute inset-0 z-[var(--z-toolbar,30)] flex flex-col p-2 sm:p-3"
      >
        <div className="flex flex-col items-center gap-2 *:pointer-events-auto">
          {canEdit && tool !== 'pen' && (
            <BoardToolbar
              tool={connecting ? 'arrow' : tool}
              onTool={setTool}
              onAddText={() => addText()}
              onAddNote={() => addNote()}
              onDragNew={dragNew}
              onAddSticker={() => setStickersOpen(true)}
              onAddImage={onAddImage ? () => pickImages((files) => addImages(files)) : undefined}
              onUndo={() => undoRef.current?.undo()}
              onRedo={() => undoRef.current?.redo()}
            />
          )}
          {canEdit && tool === 'pen' && (
            <DrawingToolbar
              tool={penTool}
              color={penColor}
              size={penSize}
              snapShapes={snapShapes}
              onToolChange={(next) => {
                if (next === 'lasso') setTool('select')
                else setPenTool(next)
              }}
              onColorChange={setPenColor}
              onSizeChange={setPenSize}
              onToggleSnap={() => setSnapOwn((s) => !(s ?? prefSnap))}
              canUndo
              canRedo
              onUndo={() => undoRef.current?.undo()}
              onRedo={() => undoRef.current?.redo()}
              onClose={() => setTool('select')}
            />
          )}
          {canEdit && selected.length > 0 && !editingId && tool === 'select' && !connecting && (
            <SelectionBar
              items={selected}
              canDelete={selected.some((i) => i.id !== MAIN_CARD_ID && !i.locked)}
              onPatch={patchSelected}
              onEdit={one && hasText(one) && !one.locked ? () => startEditing(one.id) : undefined}
              onDuplicate={duplicateSelected}
              onDelete={deleteSelected}
              onFront={() => {
                let z = nextZ(items)
                patchBoardItems(doc, new Map(selected.map((i) => [i.id, { z: z++ }])))
              }}
              onBack={() => {
                let z = Math.min(...items.map((i) => i.z)) - selected.length
                patchBoardItems(doc, new Map(selected.map((i) => [i.id, { z: z++ }])))
              }}
              onAlign={(mode) => moveItems(alignItems(selected, mode))}
              onDistribute={(axis) => moveItems(distributeItems(selected, axis))}
            />
          )}
          {canEdit && hint && (
            <div role="status" className="flex items-center gap-3 rounded-full border-2 border-line bg-surface-overlay px-4 py-1.5 text-sm font-bold text-ink neo-shadow">
              <span>{t('pages.board.hint')}</span>
              <button type="button" onClick={closeHint} className="cursor-pointer text-brand underline">
                {t('pages.board.gotIt')}
              </button>
            </div>
          )}
          {canEdit && limit !== 'ok' && (
            <div role="status" className="rounded-neo border-2 border-warning bg-warning-soft px-3 py-1 text-xs font-bold text-ink">
              {limit === 'full'
                ? t('pages.board.full')
                : t('pages.board.nearFull', { items: items.length, mb: (bytes / 1_048_576).toFixed(1) })}
            </div>
          )}
        </div>
        <div className="flex-1" />
        <div ref={setChrome} className="flex flex-col items-center gap-2 pb-2 *:pointer-events-auto" />
        <div className="flex items-end justify-end gap-2 *:pointer-events-auto">
          {minimap && (
            <Minimap items={placedItems} content={contentBox} seen={seen} onGo={(p) =>
              setView((v) => ({ ...v, x: size.w / 2 - p.x * v.k, y: size.h / 2 - p.y * v.k }))
            } label={t('pages.board.minimap')} />
          )}
          <ZoomBar
            scale={view.k}
            hasSelection={selected.length > 0}
            minimap={minimap}
            onZoom={zoomBy}
            onReset={() => setView((v) => zoomAt(v, { x: size.w / 2, y: size.h / 2 }, 1))}
            onFitAll={fitAll}
            onFitSelection={fitSelection}
            onMinimap={() => {
              writeMinimap(!minimap)
              setMinimap(!minimap)
            }}
          />
        </div>
      </div>

      <div ref={setOverlayHost} data-board-chrome />

      <StickerPicker
        open={stickersOpen}
        onClose={() => setStickersOpen(false)}
        onPick={(s) => {
          setStickersOpen(false)
          addItem({ type: 'sticker', stickerId: s.id, color: s.color, w: 72, h: 72 })
        }}
      />
    </div>
  )
}

function SelectionFrame({
  item,
  px,
  label,
  editing,
}: {
  item: BoardItem
  px: number
  label: string
  editing: boolean
}) {
  const edges = hasText(item) || item.type === 'image'
    ? item.fixedH
      ? (['w', 'e', 's', 'se'] as const)
      : (['w', 'e'] as const)
    : (['se'] as const)
  const at = { w: [0, 0.5], e: [1, 0.5], s: [0.5, 1], se: [1, 1] } as const
  const cursor = { w: 'ew-resize', e: 'ew-resize', s: 'ns-resize', se: 'nwse-resize' } as const
  const size = 12 * px
  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: item.x, top: item.y, width: item.w, height: item.h, zIndex: 50 }}
    >
      {editing && (
        <div
          data-board-item={item.id}
          data-card-handle
          aria-hidden
          className="pointer-events-auto absolute cursor-move rounded-full bg-brand"
          style={{ left: '50%', top: -16 * px, width: 64 * px, height: 8 * px, marginLeft: -32 * px }}
        />
      )}
      {edges.map((edge) => (
        <div
          key={edge}
          data-edge={edge}
          title={label}
          className="pointer-events-auto absolute rounded-sm border-brand bg-surface"
          style={{
            left: `${at[edge][0] * 100}%`,
            top: `${at[edge][1] * 100}%`,
            width: size,
            height: size,
            marginLeft: -size / 2,
            marginTop: -size / 2,
            borderWidth: 2 * px,
            cursor: cursor[edge],
            touchAction: 'none',
          }}
        />
      ))}
    </div>
  )
}

function Minimap({
  items,
  content,
  seen,
  label,
  onGo,
}: {
  items: readonly BoardItem[]
  content: Box
  seen: Box
  label: string
  onGo: (p: Point) => void
}) {
  const all = boundsOf([content, seen]) ?? content
  const W = 180
  const H = 120
  const k = Math.min(W / all.w, H / all.h)
  return (
    <svg
      role="img"
      aria-label={label}
      width={W}
      height={H}
      className="hidden cursor-pointer rounded-neo border-2 border-line bg-surface-overlay sm:block"
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        onGo({ x: all.x + (e.clientX - r.left) / k, y: all.y + (e.clientY - r.top) / k })
      }}
    >
      {items.map((i) => (
        <rect
          key={i.id}
          x={(i.x - all.x) * k}
          y={(i.y - all.y) * k}
          width={Math.max(2, i.w * k)}
          height={Math.max(2, i.h * k)}
          rx={1}
          className="fill-ink-faint opacity-50"
        />
      ))}
      <rect
        x={(seen.x - all.x) * k}
        y={(seen.y - all.y) * k}
        width={seen.w * k}
        height={seen.h * k}
        className="fill-none stroke-brand"
        strokeWidth={1.5}
      />
    </svg>
  )
}
