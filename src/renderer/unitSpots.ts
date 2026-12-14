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

/** Прямокутники значків відносно опорної точки: скільки пікселів вліво, вправо, вгору й вниз (див. MapView) */
interface Box { l: number; r: number; t: number; b: number }
export const CITY_BOX: Box = { l: 38, r: 38, t: 47, b: 29 }
export const SQUAD_BOX: Box = { l: 30, r: 30, t: 35, b: 27 }
export const FLEET_BOX: Box = { l: 40, r: 40, t: 53, b: 20 }

/** Чи накладаються два значки з опорними точками a і b */
export function boxesOverlap(a: Pt, ab: Box, b: Pt, bb: Box): boolean {
  return a[0] - ab.l < b[0] + bb.r && a[0] + ab.r > b[0] - bb.l && a[1] - ab.t < b[1] + bb.b && a[1] + ab.b > b[1] - bb.t
}

/** Опорні точки значків усіх міст ТЦК на карті */
const cityPoints = (map: GameMap, view: MapView): Pt[] =>
  Object.values(map.provinces).flatMap((p) => (p.supplyCenter && view.geometry[p.id] ? [view.geometry[p.id]!.sc] : []))

const hitsCity = (cities: Pt[], p: Pt, box: Box): boolean => cities.some((c) => boxesOverlap(p, box, c, CITY_BOX))

/** Контрольні точки загону відносно його опорної точки (за масштабу 1): підставка, боки й верх групи солдатиків */
const SQUAD_FOOT: Pt[] = [[0, 0], [0, 26], [-29, 12], [29, 12], [-16, -26], [16, -26], [0, -34], [-20, -10], [20, -10]]
/** Масштаби загону: у вузьку провінцію він вміщується зменшеним */
export const SQUAD_SCALES = [1, 0.8, 0.62, 0.5, 0.4]
/** Менше за це загін не зменшуємо заради обходу міста: дрібні солдатики нечитабельні */
const MIN_FREE_SCALE = 0.8

export interface Spot {
  p: Pt
  scale: number
}

const squadCache = new WeakMap<MapView, Map<string, Spot>>()

const scaledBox = (box: Box, k: number): Box => ({ l: box.l * k, r: box.r * k, t: box.t * k, b: box.b * k })

/** Чи лежить весь загін (масштабу k) із опорною точкою p у провінції */
export const squadFits = (polys: Poly[], p: Pt, k: number): boolean => SQUAD_FOOT.every(([dx, dy]) => inside(polys, [p[0] + (dx as number) * k, p[1] + (dy as number) * k]))

/**
 * Куди й у якому масштабі малювати загін армії. Головне, щоб він лежав у своїй провінції цілком (інакше його не відрізнити
 * від сусідньої): для кожного масштабу від більшого до меншого шукаємо найближче до звичної точки місце всередині провінції
 * без накладання на значки міст, потім хоч із накладанням. Якщо загін не влазить навіть зменшений, лишається звична точка.
 */
export function armySpot(map: GameMap, view: MapView, unit: Unit): Spot | null {
  const id = provOf(unit.at)
  const g = view.geometry[id]
  if (!g) return null
  const cache = squadCache.get(view) ?? new Map<string, Spot>()
  squadCache.set(view, cache)
  const hit = cache.get(id)
  if (hit) return hit
  const cities = cityPoints(map, view)
  const polys = parsePolys(g.path)
  const cands: Pt[] = []
  for (let dx = -150; dx <= 150; dx += STEP) for (let dy = -110; dy <= 110; dy += STEP) cands.push([g.unit[0] + dx, g.unit[1] + dy])
  cands.sort((a, b) => Math.hypot(a[0] - g.unit[0], a[1] - g.unit[1]) - Math.hypot(b[0] - g.unit[0], b[1] - g.unit[1]))
  // Спершу місце без накладання на міста за не надто дрібного масштабу, інакше найбільший масштаб, який уміщується в провінції
  let spot: Spot | null = null
  for (const scale of SQUAD_SCALES.filter((k) => k >= MIN_FREE_SCALE)) {
    const free = cands.find((c) => squadFits(polys, c, scale) && !hitsCity(cities, c, scaledBox(SQUAD_BOX, scale)))
    if (free) { spot = { p: free, scale }; break }
  }
  for (const scale of SQUAD_SCALES) {
    if (spot) break
    const any = cands.find((c) => squadFits(polys, c, scale))
    if (any) spot = { p: any, scale }
  }
  const out = spot ?? { p: g.unit, scale: SQUAD_SCALES[SQUAD_SCALES.length - 1] as number }
  cache.set(id, out)
  return out
}
/** Скільки пікселів моря має бути навколо точки, щоб значок флоту не наліз на сушу */
const MARGIN = 14
/** Півширина значка флоту: перевіряємо, що по боках теж вода */
const FLEET_HALF = 26

/**
 * Куди малювати флот. У морі це звичайна точка провінції, а у прибережній провінції (порт)
 * найближча до порту точка у воді сусідніх морів: на воді біля берега, а не на суші.
 */
const spotCache = new WeakMap<MapView, Map<string, Pt | null>>()

/** Місце флоту (див. `computeFleetSpot`) із кешем: сітка по морях дорога, а місце порту не змінюється */
export function fleetSpot(map: GameMap, view: MapView, unit: Unit): Pt | null {
  const cache = spotCache.get(view) ?? new Map<string, Pt | null>()
  spotCache.set(view, cache)
  if (!cache.has(unit.at)) cache.set(unit.at, computeFleetSpot(map, view, unit))
  return cache.get(unit.at) ?? null
}

function computeFleetSpot(map: GameMap, view: MapView, unit: Unit): Pt | null {
  const home = view.geometry[provOf(unit.at)]
  if (!home) return null
  const cities = cityPoints(map, view)
  const inSea = map.provinces[provOf(unit.at)]?.type === 'water'
  if (inSea && !hitsCity(cities, home.unit, FLEET_BOX)) return home.unit
  // У морі шукаємо вільне місце в тому ж морі, у порту в сусідніх морях
  const seas = inSea ? [provOf(unit.at)] : [...new Set((map.fleetAdj[unit.at] ?? []).map(provOf))].filter((p) => map.provinces[p]?.type === 'water')
  let best: { p: Pt; d: number } | null = null
  let clear: { p: Pt; d: number } | null = null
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
        const free = !hitsCity(cities, [x, y], FLEET_BOX)
        if (free && (!clear || d < clear.d)) clear = { p: [x, y], d }
        if ((!best || d < best.d) && free && [[FLEET_HALF, 0], [-FLEET_HALF, 0], [0, MARGIN], [0, -MARGIN]].every(([dx, dy]) => inside(polys, [x + (dx as number), y + (dy as number)]))) best = { p: [x, y], d }
      }
    }
  }
  return (best ?? clear ?? fallback)?.p ?? home.unit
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
