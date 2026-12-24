import type { Box, Segment, SourceFigure } from './types'

/**
 * Finds the pictures of a page and the words printed on them, on the device and without AI: what
 * is drawn on the page and is not text belongs to a picture. It works on a coarse grid, so a
 * page takes a few milliseconds.
 */

export interface InkGrid {
  cols: number
  rows: number
  /** 1 where something is drawn. */
  ink: Uint8Array
}

/** Long side of the small copy that is looked at, and the pixels of it that make one cell. */
const SMALL_SIDE = 640
const CELL = 4
/** How far a pixel has to be from the paper to count as drawn. */
const CONTRAST = 38

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b

/** Where the page is not paper. Shaded photos are judged against the brightness around the spot. */
export function inkGrid(data: { width: number; height: number; data: ArrayLike<number> }): InkGrid {
  const { width, height } = data
  const px = data.data
  const lum = new Uint8Array(width * height)
  const chroma = new Uint8Array(width * height)
  const histogram = new Uint32Array(256)
  for (let i = 0; i < lum.length; i += 1) {
    const [r = 0, g = 0, b = 0] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]
    lum[i] = luma(r, g, b)
    chroma[i] = Math.max(r, g, b) - Math.min(r, g, b)
    histogram[lum[i] ?? 0] = (histogram[lum[i] ?? 0] ?? 0) + 1
  }
  // The paper is the most common brightness; neighbours count too, for scans with noise.
  let paper = 255
  let most = -1
  for (let v = 0; v < 256; v += 1) {
    let n = 0
    for (let d = -6; d <= 6; d += 1) n += histogram[v + d] ?? 0
    if (n > most) [most, paper] = [n, v]
  }
  const bright = paper > 150
  const tile = Math.max(24, Math.round(Math.max(width, height) / 12))
  const tileCols = Math.ceil(width / tile)
  const local = new Float32Array(tileCols * Math.ceil(height / tile)).fill(paper)
  if (bright)
    for (let t = 0; t < local.length; t += 1) {
      const x0 = (t % tileCols) * tile
      const y0 = Math.floor(t / tileCols) * tile
      const values: number[] = []
      for (let y = y0; y < Math.min(height, y0 + tile); y += 3)
        for (let x = x0; x < Math.min(width, x0 + tile); x += 3) values.push(lum[y * width + x] ?? 0)
      values.sort((a, b) => a - b)
      // A dark picture that fills the tile must not pass as dark paper.
      local[t] = Math.max(paper - 55, Math.min(paper, values[Math.floor(values.length * 0.85)] ?? paper))
    }
  const cols = Math.ceil(width / CELL)
  const rows = Math.ceil(height / CELL)
  const count = new Uint8Array(cols * rows)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      const base = local[Math.floor(y / tile) * tileCols + Math.floor(x / tile)] ?? paper
      const far = bright ? base - (lum[i] ?? 0) : Math.abs((lum[i] ?? 0) - paper)
      if (far > CONTRAST || (bright && (chroma[i] ?? 0) > 60)) {
        const c = Math.floor(y / CELL) * cols + Math.floor(x / CELL)
        count[c] = (count[c] ?? 0) + 1
      }
    }
  return { cols, rows, ink: count.map((n) => (n >= 2 ? 1 : 0)) }
}

const area = (b: Box) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0)
const overlap = (a: Box, b: Box): Box => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) })
const around = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) })
const grow = (b: Box, by: number): Box => ({ x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by })
const centreIn = (b: Box, box: Box) => {
  const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]
  return x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1
}

export interface TextBox {
  box: Box
  words: number
  caption?: boolean
}

/** The pictures of one page. `texts` is where its lines of text stand. */
export function findPictures(grid: InkGrid, texts: readonly TextBox[]): Box[] {
  const { cols, rows, ink } = grid
  const free = Uint8Array.from(ink)
  const isText = new Uint8Array(ink.length)
  for (const { box } of texts) {
    const x1 = Math.min(cols - 1, Math.ceil(box.x1 * cols))
    const y1 = Math.min(rows - 1, Math.ceil(box.y1 * rows))
    for (let y = Math.max(0, Math.floor(box.y0 * rows) - 1); y <= y1; y += 1)
      for (let x = Math.max(0, Math.floor(box.x0 * cols) - 1); x <= x1; x += 1) {
        free[y * cols + x] = 0
        isText[y * cols + x] = 1
      }
  }
  // Parts up to two cells apart are one drawing.
  const seen = new Uint8Array(free.length)
  const found: Box[] = []
  for (let start = 0; start < free.length; start += 1) {
    if (!free[start] || seen[start]) continue
    const stack = [start]
    seen[start] = 1
    let [x0, y0, x1, y1, cells] = [cols, rows, 0, 0, 0]
    while (stack.length) {
      const at = stack.pop() ?? 0
      const x = at % cols
      const y = Math.floor(at / cols)
      cells += 1
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
      for (let dy = -2; dy <= 2; dy += 1)
        for (let dx = -2; dx <= 2; dx += 1) {
          const [nx, ny] = [x + dx, y + dy]
          const n = ny * cols + nx
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || !free[n] || seen[n]) continue
          seen[n] = 1
          stack.push(n)
        }
    }
    const [w, h] = [x1 - x0 + 1, y1 - y0 + 1]
    // Rules, underlines, bullet signs and specks.
    if (Math.min(w, h) < 4 || cells < 14) continue
    let words = 0
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) words += isText[y * cols + x] ?? 0
    const box = { x0: x0 / cols, y0: y0 / rows, x1: (x1 + 1) / cols, y1: (y1 + 1) / rows }
    const drawn = cells / (w * h)
    // A frame around text, a table's lines or the border of the page.
    if (words / (w * h) > 0.3 && drawn < 0.3) continue
    if (area(box) > 0.8 && drawn < 0.2) continue
    found.push(box)
  }

  // Parts of one drawing that lie in or right beside each other.
  const merged: Box[] = []
  const join = (list: Box[]): Box[] => {
    const out: Box[] = []
    for (const b of list) {
      const i = out.findIndex((o) => area(overlap(grow(o, 0.012), b)) > 0)
      const other = out[i]
      if (other) out[i] = around(other, b)
      else out.push(b)
    }
    return out.length < list.length ? join(out) : out
  }
  for (const raw of join(found)) {
    let box = raw
    if (box.x1 - box.x0 < 0.07 || box.y1 - box.y0 < 0.04 || area(box) < 0.007) continue
    // Short words at its edge are its labels; a sentence or a caption is not.
    for (const t of texts) {
      if (t.caption || t.words > 5 || area(overlap(grow(raw, 0.02), t.box)) <= 0) continue
      const next = around(box, t.box)
      if (area(next) < area(raw) * 1.9) box = next
    }
    merged.push({ x0: Math.max(0, box.x0), y0: Math.max(0, box.y0), x1: Math.min(1, box.x1), y1: Math.min(1, box.y1) })
  }
  return join(merged).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
}

const CAPTION = /^\s*(?:fig(?:ure|\.)?|abb(?:ildung|\.)?|diagram|chart|table|tabelle|شكل|الشكل|صورة|رسم|جدول)\s*[\d٠-٩(:.]/iu
export const isCaption = (text: string) => CAPTION.test(text)
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length

/** The pictures with their labels. Label lines are marked, so that they leave the running text. */
export function figuresOfPage(page: number, grid: InkGrid, segments: readonly Segment[]): { figures: SourceFigure[]; segments: Segment[] } {
  const texts = segments.flatMap((s) => (s.box ? [{ box: s.box, words: wordCount(s.text), caption: isCaption(s.text) }] : []))
  const boxes = findPictures(grid, texts)
  const figures: SourceFigure[] = boxes.map((box, i) => ({ id: `d${page}.${i + 1}`, page, kind: 'figure', box, labels: [] }))
  const out = segments.map((s) => {
    if (!s.box || isCaption(s.text) || wordCount(s.text) > 8) return s
    const figure = figures.find((f) => centreIn(s.box as Box, f.box))
    if (!figure) return s
    figure.labels.push({ s: s.n, box: s.box })
    return { ...s, figure: figure.id, kind: 'figure_label' as const }
  })
  return { figures, segments: out }
}

/** Adds labels that only the second look at a picture found. What is known already stays as it is. */
export function addMissedLabels(figure: SourceFigure, segments: readonly Segment[], seen: readonly Segment[]): Segment[] {
  const out = [...segments]
  let next = Math.max(0, ...segments.map((s) => s.n))
  for (const s of seen) {
    const box = s.box
    if (!box || !centreIn(box, figure.box) || wordCount(s.text) > 8) continue
    if (segments.some((k) => k.box && area(overlap(k.box, box)) > Math.min(area(k.box), area(box)) * 0.2)) continue
    next += 1
    out.push({ ...s, n: next, page: figure.page, figure: figure.id, kind: 'figure_label' })
    figure.labels.push({ s: next, box })
  }
  return out
}

/** The small copy of a page picture that the grid is made from. */
export function gridOfCanvas(page: HTMLCanvasElement): InkGrid | null {
  const scale = Math.min(1, SMALL_SIDE / Math.max(page.width, page.height))
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(page.width * scale))
  small.height = Math.max(1, Math.round(page.height * scale))
  const ctx = small.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(page, 0, 0, small.width, small.height)
  return inkGrid(ctx.getImageData(0, 0, small.width, small.height))
}
