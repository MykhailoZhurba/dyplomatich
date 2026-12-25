/** Геометрія «вписати значок у провінцію»: растр провінції та пошук місця, де силует лежить у ній цілком */

export type Pt = [number, number]
export type Poly = Pt[]

/** Контури з шляху SVG (абсолютні команди M, L, H, V, Z, як у файлах карт) */
export function parsePolys(path: string): Poly[] {
  const polys: Poly[] = []
  let cur: Poly = []
  const flush = () => {
    if (cur.length > 2) polys.push(cur)
    cur = []
  }
  let x = 0
  let y = 0
  for (const [, cmd, args] of path.matchAll(/([MLHVZ])([^MLHVZ]*)/g)) {
    const n = (args ?? '').match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? []
    if (cmd === 'Z') flush()
    else if (cmd === 'H') x = n[0] ?? x
    else if (cmd === 'V') y = n[0] ?? y
    else {
      if (cmd === 'M') flush()
      for (let i = 0; i + 1 < n.length; i += 2) {
        x = n[i] as number
        y = n[i + 1] as number
        if (i + 2 < n.length) cur.push([x, y])
      }
      if (n.length >= 2) cur.push([x, y])
      continue
    }
    cur.push([x, y])
  }
  flush()
  return polys
}

/** Де горизонталь `y` перетинає контури, за зростанням: між парними перетинами лежить заливка (парно-непарне правило) */
function crossings(polys: readonly Poly[], y: number): number[] {
  const xs: number[] = []
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i] as Pt
      const [xj, yj] = poly[j] as Pt
      if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi)
    }
  }
  return xs.sort((a, b) => a - b)
}

/** Точка в заливці шляху */
export const inside = (polys: readonly Poly[], [x, y]: Pt): boolean => crossings(polys, y).filter((c) => c > x).length % 2 === 1

/** Клітинка растра, в одиницях карти */
const CELL = 2

/** Растр фігури: у рядку `prefix` лежить, скільки зафарбованих клітинок лівіше, тож відрізок перевіряється за один крок */
export interface Mask { x: number; y: number; w: number; h: number; prefix: Uint32Array }

/** Те саме, що `crossings`, одразу для всіх рядків растра: кожне ребро торкається лише своїх рядків, тож великі моря рахуються швидко */
function rowCrossings(polys: readonly Poly[], y0: number, h: number): number[][] {
  const rows: number[][] = Array.from({ length: h }, () => [])
  const rowFrom = (y: number): number => Math.max(0, Math.ceil((y - y0) / CELL - 0.5))
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i] as Pt
      const [xj, yj] = poly[j] as Pt
      const end = Math.min(h, rowFrom(Math.max(yi, yj)))
      for (let r = rowFrom(Math.min(yi, yj)); r < end; r++) rows[r]!.push(((xj - xi) * (y0 + (r + 0.5) * CELL - yi)) / (yj - yi) + xi)
    }
  }
  for (const xs of rows) xs.sort((a, b) => a - b)
  return rows
}

/** Растр об'єднання кількох фігур (наприклад, усіх морів біля порту) */
export function maskOf(shapes: readonly Poly[][]): Mask {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const polys of shapes) for (const poly of polys) for (const [x, y] of poly) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
  }
  if (x0 > x1) return { x: 0, y: 0, w: 0, h: 0, prefix: new Uint32Array(1) }
  const w = Math.ceil((x1 - x0) / CELL)
  const h = Math.ceil((y1 - y0) / CELL)
  const prefix = new Uint32Array((w + 1) * h)
  const row = new Uint8Array(w)
  const cuts = shapes.map((polys) => rowCrossings(polys, y0, h))
  for (let r = 0; r < h; r++) {
    row.fill(0)
    for (const cut of cuts) {
      const xs = cut[r] as number[]
      for (let i = 0; i + 1 < xs.length; i += 2) {
        row.fill(1, Math.max(0, Math.ceil(((xs[i] as number) - x0) / CELL - 0.5)), Math.max(0, Math.ceil(((xs[i + 1] as number) - x0) / CELL - 0.5)))
      }
    }
    let sum = 0
    for (let c = 0; c < w; c++) prefix[r * (w + 1) + c + 1] = sum += row[c] as number
  }
  return { x: x0, y: y0, w, h, prefix }
}

/** Опуклий силует значка відносно його опорної точки за масштабу 1 */
export type Outline = readonly Pt[]
export interface Box { l: number; r: number; t: number; b: number }

const unitBoxes = new WeakMap<Outline, Box>()
export function boxOf(o: Outline, k = 1): Box {
  let b = unitBoxes.get(o)
  if (!b) {
    const xs = o.map((p) => p[0])
    const ys = o.map((p) => p[1])
    b = { l: -Math.min(...xs), r: Math.max(...xs), t: -Math.min(...ys), b: Math.max(...ys) }
    unitBoxes.set(o, b)
  }
  return { l: b.l * k, r: b.r * k, t: b.t * k, b: b.b * k }
}

/** Чи накладаються два значки з опорними точками a і b */
export const boxesOverlap = (a: Pt, ab: Box, b: Pt, bb: Box): boolean =>
  a[0] - ab.l < b[0] + bb.r && a[0] + ab.r > b[0] - bb.l && a[1] - ab.t < b[1] + bb.b && a[1] + ab.b > b[1] - bb.t

/** Рядки силуету: [y, ліва межа, права межа] */
type Rows = [number, number, number][]
function rowsOf(outline: Outline, k: number): Rows {
  const poly = [outline.map(([x, y]): Pt => [x * k, y * k])]
  const { t, b } = boxOf(outline, k)
  const rows: Rows = []
  for (let y = -t + 0.01; y < b; y += CELL) {
    const xs = crossings(poly, y)
    if (xs.length > 1) rows.push([y, xs[0] as number, xs[xs.length - 1] as number])
  }
  return rows
}

function rowsFit(m: Mask, rows: Rows, [px, py]: Pt): boolean {
  return rows.every(([y, l, r]) => {
    const row = Math.floor((py + y - m.y) / CELL)
    const from = Math.floor((px + l - m.x) / CELL)
    const to = Math.ceil((px + r - m.x) / CELL)
    if (row < 0 || row >= m.h || from < 0 || to > m.w) return false
    const at = row * (m.w + 1)
    return (m.prefix[at + to] as number) - (m.prefix[at + from] as number) === to - from
  })
}

/** Чи лежить силует масштабу `k` з опорною точкою `p` у фігурі цілком */
export const fits = (m: Mask, outline: Outline, p: Pt, k: number): boolean => rowsFit(m, rowsOf(outline, k), p)

/** Усі точки сітки, де силует лежить у фігурі цілком, від найближчої до бажаної точки; `reach` обмежує, як далеко від неї шукати */
export function places(m: Mask, outline: Outline, k: number, want: Pt, step = 4, reach = Infinity): Pt[] {
  const rows = rowsOf(outline, k)
  const { l, r, t, b } = boxOf(outline, k)
  const out: Pt[] = []
  if (rowsFit(m, rows, want)) out.push(want)
  const y1 = Math.min(m.y + m.h * CELL - b, want[1] + reach)
  const x1 = Math.min(m.x + m.w * CELL - r, want[0] + reach)
  for (let y = Math.max(m.y + t, want[1] - reach); y <= y1; y += step) {
    for (let x = Math.max(m.x + l, want[0] - reach); x <= x1; x += step) if (rowsFit(m, rows, [x, y])) out.push([x, y])
  }
  const d = (p: Pt) => Math.hypot(p[0] - want[0], p[1] - want[1])
  return out.sort((p, q) => d(p) - d(q))
}
