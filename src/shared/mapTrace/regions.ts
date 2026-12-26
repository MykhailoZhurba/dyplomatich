/** Поділ полотна межами на ділянки */
import { MIN_REGION_AREA, type Pt, type Regions } from './types'

/** Заливка по 4 сусідах; дрібні клаптики лишаються без номера (0), щоб їх забрав ріст сусідів */
function flood(wall: Uint8Array, width: number, minArea: number): Int32Array {
  const n = wall.length
  const labels = new Int32Array(n)
  const queue = new Int32Array(n)
  let next = 0
  for (let s = 0; s < n; s++) {
    if (wall[s] || labels[s]) continue
    const id = ++next
    let size = 1
    queue[0] = s
    labels[s] = id
    const visit = (j: number): void => {
      if (wall[j] || labels[j]) return
      labels[j] = id
      queue[size++] = j
    }
    for (let at = 0; at < size; at++) {
      const i = queue[at]!
      const x = i % width
      if (x > 0) visit(i - 1)
      if (x < width - 1) visit(i + 1)
      if (i >= width) visit(i - width)
      if (i + width < n) visit(i + width)
    }
    // -1: переглянутий дрібний клаптик, щоб не заливати його вдруге
    if (size < minArea) for (let at = 0; at < size; at++) labels[queue[at]!] = -1
  }
  for (let i = 0; i < n; i++) if (labels[i]! < 0) labels[i] = 0
  return labels
}

/** Одночасний ріст (BFS) від усіх ділянок: вони сходяться посередині межі. Змінює labels */
function grow(labels: Int32Array, width: number): void {
  const n = labels.length
  const queue = new Int32Array(n)
  let tail = 0
  for (let i = 0; i < n; i++) {
    if (!labels[i]) continue
    const x = i % width
    const open =
      (x > 0 && !labels[i - 1]) || (x < width - 1 && !labels[i + 1]) ||
      (i >= width && !labels[i - width]) || (i + width < n && !labels[i + width])
    if (open) queue[tail++] = i
  }
  const take = (j: number, id: number): void => {
    if (labels[j]) return
    labels[j] = id
    queue[tail++] = j
  }
  for (let at = 0; at < tail; at++) {
    const i = queue[at]!
    const x = i % width
    const id = labels[i]!
    if (x > 0) take(i - 1, id)
    if (x < width - 1) take(i + 1, id)
    if (i >= width) take(i - width, id)
    if (i + width < n) take(i + width, id)
  }
}

/** Нові номери 0..count-1 у порядку першого пікселя; group каже, які старі номери злиті */
function renumber(labels: Int32Array, group: (id: number) => number): { labels: Int32Array; count: number } {
  const out = new Int32Array(labels.length)
  const ids = new Map<number, number>()
  let last = -1
  let mapped = 0
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] !== last) {
      last = labels[i]!
      const key = group(last)
      if (!ids.has(key)) ids.set(key, ids.size)
      mapped = ids.get(key)!
    }
    out[i] = mapped
  }
  return { labels: out, count: ids.size }
}

export function regionsOf(wall: Uint8Array, width: number, height: number, opts: { minArea?: number } = {}): Regions {
  const raw = flood(wall, width, opts.minArea ?? MIN_REGION_AREA)
  grow(raw, width)
  // якщо самі межі, усе лишилось з номером 0 і стає однією ділянкою
  return { width, height, ...renumber(raw, (id) => id) }
}

export function regionAt({ labels, width, height }: Regions, at: Pt): number {
  const x = Math.max(0, Math.min(width - 1, Math.round(at[0])))
  const y = Math.max(0, Math.min(height - 1, Math.round(at[1])))
  return labels[y * width + x]!
}

export function joinRegions(regions: Regions, joins: [Pt, Pt][]): Regions {
  const parent = Int32Array.from({ length: regions.count }, (_, i) => i)
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!
    return i
  }
  for (const [a, b] of joins) parent[root(regionAt(regions, a))] = root(regionAt(regions, b))
  return { width: regions.width, height: regions.height, ...renumber(regions.labels, root) }
}
