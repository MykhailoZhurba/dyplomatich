/** «Розумний олівець»: лінія між двома кліками сама лягає на межу картинки */
import { brightness, colorGradient, smoothChannels } from './imageOps'
import type { Pixels, Pt } from './types'

/** На такій відстані від пікселя шукаємо тло по обидва боки лінії */
const LINE_REACH = 5
/** Світлі лінії шукаємо лише на переважно темній картинці: на світлій ними здаються проміжки між темними лініями */
const DARK_LUM = 110
const DARK_SHARE = 0.5
/** Перепад кольору слабший за темну лінію тієї ж сили, тому лінія виграє, коли є обоє */
const GRADIENT_WEIGHT = 0.2
/** Контраст, за якого піксель коштує половину; куб відділяє межу від зерна різкіше */
const HALF_CONTRAST = 8
/** Запас навколо двох точок: далі межа між сусідніми кліками не відходить */
const BOX_MARGIN = 40
/** Плата за сам крок, щоб на рівному місці шлях був коротким */
const STEP_PRICE = 0.04
const SCALE = 100
/** Кільце кошиків, більше за найдорожчий крок ((1 + STEP_PRICE) * SCALE * 1.41) */
const BUCKETS = 256

/** Наскільки піксель схожий на середину темної (sign 1) чи світлої (sign -1) лінії */
function lineStrength(lum: Float32Array, w: number, h: number, sign: 1 | -1): Float32Array {
  const out = new Float32Array(lum.length)
  for (let y = 0, i = 0; y < h; y++) {
    const up = Math.min(y, LINE_REACH) * w
    const down = Math.min(h - 1 - y, LINE_REACH) * w
    for (let x = 0; x < w; x++, i++) {
      const left = Math.min(x, LINE_REACH)
      const right = Math.min(w - 1 - x, LINE_REACH)
      const v = sign * lum[i]!
      // чотири напрямки: упоперек, уздовж і обидві діагоналі
      out[i] = Math.max(
        0,
        Math.min(sign * lum[i - left]!, sign * lum[i + right]!) - v,
        Math.min(sign * lum[i - up]!, sign * lum[i + down]!) - v,
        Math.min(sign * lum[i - up - left]!, sign * lum[i + down + right]!) - v,
        Math.min(sign * lum[i - up + right]!, sign * lum[i + down - left]!) - v
      )
    }
  }
  return out
}

export function edgeCost(px: Pixels): Float32Array {
  const { width: w, height: h } = px
  const channels = smoothChannels(px)
  const lum = brightness(channels)
  const grad = colorGradient(channels, w, h)
  let dim = 0
  for (const v of lum) if (v < DARK_LUM) dim++
  const dark = lineStrength(lum, w, h, 1)
  const light = dim > lum.length * DARK_SHARE ? lineStrength(lum, w, h, -1) : null
  const cost = new Float32Array(w * h)
  for (let i = 0; i < cost.length; i++) {
    const v = Math.max(dark[i]!, light?.[i] ?? 0, grad[i]! * GRADIENT_WEIGHT) / HALF_CONTRAST
    cost[i] = 1 / (1 + v * v * v)
  }
  return cost
}

interface Box {
  x0: number
  y0: number
  w: number
  h: number
}

/** Дейкстра з кільцем кошиків (алгоритм Дайла): крок мишки не чекає на купу чи Map */
function cheapest(cost: Float32Array, width: number, box: Box, start: number, goal: number): Int32Array {
  const n = box.w * box.h
  const dist = new Int32Array(n).fill(0x7fffffff)
  const parent = new Int32Array(n).fill(-1)
  const next = new Int32Array(n)
  const prev = new Int32Array(n)
  const head = new Int32Array(BUCKETS).fill(-1)
  const queued = new Uint8Array(n)
  let size = 0
  const unlink = (i: number): void => {
    if (prev[i]! >= 0) next[prev[i]!] = next[i]!
    else head[dist[i]! % BUCKETS] = next[i]!
    if (next[i]! >= 0) prev[next[i]!] = prev[i]!
    queued[i] = 0
    size--
  }
  const push = (i: number, d: number): void => {
    if (queued[i]) unlink(i)
    const b = d % BUCKETS
    dist[i] = d
    prev[i] = -1
    next[i] = head[b]!
    if (head[b]! >= 0) prev[head[b]!] = i
    head[b] = i
    queued[i] = 1
    size++
  }
  push(start, 0)
  for (let level = 0; size > 0; level++) {
    for (let i = head[level % BUCKETS]!; i >= 0; i = head[level % BUCKETS]!) {
      unlink(i)
      if (i === goal) return parent
      const x = i % box.w
      const y = (i / box.w) | 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx
          const Y = y + dy
          if ((!dx && !dy) || X < 0 || Y < 0 || X >= box.w || Y >= box.h) continue
          const j = Y * box.w + X
          const price = (cost[(box.y0 + Y) * width + box.x0 + X]! + STEP_PRICE) * SCALE * (dx && dy ? Math.SQRT2 : 1)
          const d = level + Math.round(price)
          if (d >= dist[j]!) continue
          parent[j] = i
          push(j, d)
        }
      }
    }
  }
  return parent
}

function offSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

/** Дуглас-Пейкер без рекурсії: довгий шлях не переповнить стек */
function simplify(pts: Pt[], tolerance: number): Pt[] {
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const todo: [number, number][] = [[0, pts.length - 1]]
  for (let span = todo.pop(); span; span = todo.pop()) {
    const [a, b] = span
    let far = 0
    let worst = tolerance
    for (let i = a + 1; i < b; i++) {
      const d = offSegment(pts[i]!, pts[a]!, pts[b]!)
      if (d > worst) {
        worst = d
        far = i
      }
    }
    if (!far) continue
    keep[far] = 1
    todo.push([a, far], [far, b])
  }
  return pts.filter((_, i) => keep[i])
}

const clamp = (v: number, max: number): number => Math.max(0, Math.min(max, v))

/** Обидві точки на одному краї полотна: край і так межа, шукати нічого */
const alongEdge = (a: Pt, b: Pt, width: number, height: number): boolean =>
  (a[0] === b[0] && (a[0] === 0 || a[0] === width - 1)) || (a[1] === b[1] && (a[1] === 0 || a[1] === height - 1))

export function snapPath(cost: Float32Array, width: number, height: number, from: Pt, to: Pt): Pt[] {
  const a: Pt = [clamp(from[0], width - 1), clamp(from[1], height - 1)]
  const b: Pt = [clamp(to[0], width - 1), clamp(to[1], height - 1)]
  const [ax, ay, bx, by] = [...a, ...b].map(Math.round) as [number, number, number, number]
  if ((ax === bx && ay === by) || alongEdge(a, b, width, height)) return [a, b]
  const x0 = Math.max(0, Math.min(ax, bx) - BOX_MARGIN)
  const y0 = Math.max(0, Math.min(ay, by) - BOX_MARGIN)
  const box: Box = {
    x0,
    y0,
    w: Math.min(width - 1, Math.max(ax, bx) + BOX_MARGIN) - x0 + 1,
    h: Math.min(height - 1, Math.max(ay, by) + BOX_MARGIN) - y0 + 1
  }
  const start = (ay - y0) * box.w + ax - x0
  const goal = (by - y0) * box.w + bx - x0
  const parent = cheapest(cost, width, box, start, goal)
  const path: Pt[] = []
  for (let i = goal; i >= 0; i = parent[i]!) path.push([x0 + (i % box.w), y0 + ((i / box.w) | 0)])
  path.reverse()
  path[0] = a
  path[path.length - 1] = b
  return simplify(path, 1)
}
