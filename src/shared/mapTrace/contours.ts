import { ringArea, serializePath, type Pt, type Ring } from '../svgPath'
import type { Regions } from './types'

/** Замкнений обхід краю ділянки по кутах пікселів; nbs[i] це мітка за ребром corners[i] → наступний кут (-1: край полотна) */
export interface Loop {
  corners: number[]
  nbs: number[]
}

/** Мітка пікселя, поза полотном -1 */
function at(r: Regions, x: number, y: number): number {
  return x < 0 || y < 0 || x >= r.width || y >= r.height ? -1 : r.labels[y * r.width + x]!
}

// Напрямки 0..3: схід, південь, захід, північ. Ділянка завжди праворуч.
const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const
/** Піксель ділянки праворуч від ребра з кута (зсув) і піксель по той бік */
const INSIDE = [[0, 0], [-1, 0], [-1, -1], [0, -1]] as const
const OUTSIDE = [[0, -1], [0, 0], [-1, 0], [-1, -1]] as const
/** Кут початку ребра відносно його пікселя */
const START = [[0, 0], [1, 0], [1, 1], [0, 1]] as const

function hasEdge(r: Regions, l: number, x: number, y: number, d: number): boolean {
  return at(r, x + INSIDE[d]![0], y + INSIDE[d]![1]) === l && at(r, x + OUTSIDE[d]![0], y + OUTSIDE[d]![1]) !== l
}

function walk(r: Regions, l: number, x0: number, y0: number, d0: number, seen: Uint8Array): Loop {
  const corners: number[] = []
  const nbs: number[] = []
  let x = x0
  let y = y0
  let d = d0
  do {
    seen[(y + INSIDE[d]![1]) * r.width + x + INSIDE[d]![0]]! |= 1 << d
    corners.push(y * (r.width + 1) + x)
    nbs.push(at(r, x + OUTSIDE[d]![0], y + OUTSIDE[d]![1]))
    x += STEP[d]![0]
    y += STEP[d]![1]
    // спершу праворуч: шматки, що торкаються лише кутом, обходяться окремо
    d = [(d + 1) % 4, d, (d + 3) % 4].find((n) => hasEdge(r, l, x, y, n))!
  } while (x !== x0 || y !== y0 || d !== d0)
  return { corners, nbs }
}

/** Усі обходи всіх ділянок: і зовнішні контури, і дірки */
export function traceLoops(r: Regions): Loop[][] {
  const loops: Loop[][] = Array.from({ length: r.count }, () => [])
  const seen = new Uint8Array(r.width * r.height)
  for (let y = 0; y < r.height; y++) {
    for (let x = 0; x < r.width; x++) {
      const l = r.labels[y * r.width + x]!
      for (let d = 0; d < 4; d++) {
        if (seen[y * r.width + x]! & (1 << d) || at(r, x + STEP[(d + 3) % 4]![0], y + STEP[(d + 3) % 4]![1]) === l) continue
        loops[l]!.push(walk(r, l, x + START[d]![0], y + START[d]![1], d, seen))
      }
    }
  }
  return loops
}

/** Кут, який не можна зсувати: стик трьох міток, шаховий кут або кут полотна */
function isJunction(r: Regions, corner: number): boolean {
  const x = corner % (r.width + 1)
  const y = (corner - x) / (r.width + 1)
  if ((x === 0 || x === r.width) && (y === 0 || y === r.height)) return true
  const a = at(r, x - 1, y - 1)
  const b = at(r, x, y - 1)
  const c = at(r, x - 1, y)
  const d = at(r, x, y)
  if (a === d && b === c && a !== b) return true
  return new Set([a, b, c, d]).size >= 3
}

/** Ріже обхід на дуги між стиками (кінці входять у дугу). Обхід без стиків це одна замкнена дуга з найменшого кута. */
function cutArcs(r: Regions, corners: number[]): number[][] {
  const cuts = corners.flatMap((c, i) => (isJunction(r, c) ? [i] : []))
  if (!cuts.length) cuts.push(corners.reduce((best, c, i) => (c < corners[best]! ? i : best), 0))
  const n = corners.length
  return cuts.map((from, k) => {
    const to = cuts[(k + 1) % cuts.length]!
    const len = (to - from + n) % n || n
    return Array.from({ length: len + 1 }, (_, i) => corners[(from + i) % n]!)
  })
}

/** Квадрат відстані від точки до відрізка (кінці можуть збігатися) */
function dist2(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0
  return (p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dy) ** 2
}

/** Дуглас-Пекер без рекурсії: дуги бувають на тисячі точок */
function simplify(pts: Pt[], eps: number): Pt[] {
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack: [number, number][] = [[0, pts.length - 1]]
  while (stack.length) {
    const [i, j] = stack.pop()!
    let far = -1
    let max = eps * eps
    for (let k = i + 1; k < j; k++) {
      const d = dist2(pts[k]!, pts[i]!, pts[j]!)
      if (d > max) {
        max = d
        far = k
      }
    }
    if (far < 0) continue
    keep[far] = 1
    stack.push([i, far], [far, j])
  }
  return pts.filter((_, i) => keep[i])
}

/** Дуга в одному з напрямків, однаковому для обох сусідів: тоді й спрощення вийде однаковим */
function canonical(arc: number[]): { arc: number[]; reversed: boolean } {
  const n = arc.length
  let i = 0
  while (i < n - 1 && arc[i] === arc[n - 1 - i]) i++
  const reversed = arc[n - 1 - i]! < arc[i]!
  return { arc: reversed ? [...arc].reverse() : arc, reversed }
}

interface Arc {
  key: string
  corners: number[]
  reversed: boolean
}

const toArc = (raw: number[]): Arc => {
  const c = canonical(raw)
  return { key: `${c.arc[0]},${c.arc[1]}`, corners: c.arc, reversed: c.reversed }
}

/**
 * SVG-шляхи всіх ділянок. Спрощуються дуги, а не контури, тому спільна межа має однакові вершини з обох боків.
 * Кільце, що при спрощенні виродилося, бере свої дуги точніше (і сусід разом з ним).
 */
export function tracePaths(r: Regions, loops: Loop[][], eps: number): string[] {
  const shapes = loops.map((list) => list.map((l) => cutArcs(r, l.corners).map(toArc)))
  const point = (c: number): Pt => [c % (r.width + 1), Math.floor(c / (r.width + 1))]
  const level = new Map<string, number>()
  const cache = new Map<string, Pt[]>()
  const epsAt = [eps, Math.min(eps, 0.8), 0]
  const arcPoints = (a: Arc): Pt[] => {
    const key = `${a.key}:${level.get(a.key) ?? 0}`
    let pts = cache.get(key)
    if (!pts) cache.set(key, (pts = simplify(a.corners.map(point), epsAt[level.get(a.key) ?? 0]!)))
    return a.reversed ? [...pts].reverse() : pts
  }
  const ringOf = (arcs: Arc[]): Ring => arcs.flatMap((a) => arcPoints(a).slice(0, -1))
  for (let round = 1; round < epsAt.length; round++) {
    const bad = shapes.flat().filter((arcs) => {
      const ring = ringOf(arcs)
      return ring.length < 3 || ringArea(ring) === 0
    })
    for (const a of bad.flat()) level.set(a.key, round)
  }
  return shapes.map((list) => serializePath(list.map(ringOf)))
}
