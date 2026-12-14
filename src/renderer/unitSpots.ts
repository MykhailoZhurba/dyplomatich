import type { GameMap, GameState, Unit } from '../core'
import { provOf } from '../core'
import type { MapView } from './mapData'

type Pt = [number, number]
type Poly = Pt[]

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

/** Парно-непарне правило: точка в заливці шляху */
export function inside(polys: Poly[], [x, y]: Pt): boolean {
  let hit = false
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i] as Pt
      const [xj, yj] = poly[j] as Pt
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
    }
  }
  return hit
}

const STEP = 4
/** Скільки пікселів моря має бути навколо точки, щоб значок флоту не наліз на сушу */
const MARGIN = 14

/**
 * Куди малювати флот. У морі це звичайна точка провінції, а у прибережній провінції (порт)
 * найближча до порту точка у воді сусідніх морів: на воді біля берега, а не на суші.
 */
const spotCache = new WeakMap<MapView, Map<string, Pt | null>>()

/** Те саме, що `computeFleetSpot`, але з кешем: сітка по морях дорога, а місце порту не змінюється */
export function fleetSpot(map: GameMap, view: MapView, unit: Unit): Pt | null {
  const cache = spotCache.get(view) ?? new Map<string, Pt | null>()
  spotCache.set(view, cache)
  if (!cache.has(unit.at)) cache.set(unit.at, computeFleetSpot(map, view, unit))
  return cache.get(unit.at) ?? null
}

function computeFleetSpot(map: GameMap, view: MapView, unit: Unit): Pt | null {
  const home = view.geometry[provOf(unit.at)]
  if (!home) return null
  if (map.provinces[provOf(unit.at)]?.type === 'water') return home.unit
  const seas = [...new Set((map.fleetAdj[unit.at] ?? []).map(provOf))].filter((p) => map.provinces[p]?.type === 'water')
  let best: { p: Pt; d: number } | null = null
  let fallback: { p: Pt; d: number } | null = null
  for (const sea of seas) {
    const g = view.geometry[sea]
    if (!g) continue
    const polys = parsePolys(g.path)
    const pts = polys.flat()
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += STEP) {
      for (let y = Math.min(...ys); y <= Math.max(...ys); y += STEP) {
        if (!inside(polys, [x, y])) continue
        const d = Math.hypot(x - home.unit[0], y - home.unit[1])
        if (!fallback || d < fallback.d) fallback = { p: [x, y], d }
        if ((!best || d < best.d) && [[MARGIN, 0], [-MARGIN, 0], [0, MARGIN], [0, -MARGIN]].every(([dx, dy]) => inside(polys, [x + (dx as number), y + (dy as number)]))) best = { p: [x, y], d }
      }
    }
  }
  return (best ?? fallback)?.p ?? home.unit
}

/**
 * Кут (радіани, екранні координати), куди дивиться загін армії: на найближчу провінцію іншої держави,
 * а якщо чужих немає, то на найближчу нейтральну. Без таких провінцій дивиться вгору.
 */
export function facingOf(map: GameMap, view: MapView, state: GameState, unit: Unit): number {
  const from = view.geometry[provOf(unit.at)]?.unit
  if (!from) return -Math.PI / 2
  let foreign: { d: number; a: number } | null = null
  let neutral: { d: number; a: number } | null = null
  for (const p of Object.values(map.provinces)) {
    if (p.type === 'water' || p.id === provOf(unit.at)) continue
    const at = view.geometry[p.id]?.unit
    if (!at) continue
    const d = Math.hypot(at[0] - from[0], at[1] - from[1])
    const a = Math.atan2(at[1] - from[1], at[0] - from[0])
    const owner = state.owners[p.id]
    if (owner && owner !== unit.owner && (!foreign || d < foreign.d)) foreign = { d, a }
    if (!owner && (!neutral || d < neutral.d)) neutral = { d, a }
  }
  return (foreign ?? neutral)?.a ?? -Math.PI / 2
}

/** Шість місць загону трикутником (1-2-3), вістря вперед за кутом `angle`; відсортовані зверху вниз для малювання */
export function squadSlots(angle: number, gap = 11.9): Pt[] {
  const rows = [1, 2, 3]
  const slots: Pt[] = []
  rows.forEach((count, r) => {
    for (let i = 0; i < count; i++) {
      const fwd = (1 - r) * gap // вістря попереду
      const side = (i - (count - 1) / 2) * gap
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      slots.push([fwd * c - side * s, fwd * s + side * c])
    }
  })
  return slots.sort((a, b) => a[1] - b[1])
}
