import type { GameMap, GameState, Unit } from '../core'
import { provOf } from '../core'
import { boxesOverlap, boxOf, maskOf, parsePolys, places, type Box, type Mask, type Outline, type Poly, type Pt } from './fitShape'
import type { MapView } from './mapData'

/**
 * Силуети значків за масштабу 1 відносно опорної точки, із запасом 1–2 одиниці: місто із зіркою власника, загін із підставкою,
 * корабель із підставкою. Обводять усі моделі всіх держав, тож після зміни спрайтів чи розмірів у MapView їх треба звірити.
 */
export const CITY_OUTLINE: Outline = [[-38, 5], [-38, 1], [-29, -20], [-18, -37], [-6, -47], [10, -43], [29, -39], [36, -30], [38, -3], [38, 1], [17, 18], [10, 23], [7, 23]]
export const SQUAD_OUTLINE: Outline = [[-29, 12], [-27, -17], [-21, -26], [-10, -33], [10, -33], [21, -26], [27, -17], [29, 12], [25, 21], [14, 27], [-14, 27], [-25, 21]]
export const FLEET_OUTLINE: Outline = [[-39, -13], [-39, -20], [-19, -32], [-11, -36], [11, -36], [19, -32], [39, -20], [39, -13], [36, 12], [24, 19], [10, 21], [-10, 21], [-24, 19], [-36, 12]]

/** Місце значка: опорна точка й масштаб */
export interface Spot { p: Pt; scale: number }

/** Від найбільшого: значок зменшується, доки не вміститься у провінції цілком */
const SCALES = [1, 0.9, 0.8, 0.7, 0.6, 0.52, 0.45, 0.38, 0.32, 0.26, 0.2, 0.16, 0.12]
const SMALLEST = SCALES[SCALES.length - 1]!
/** Дрібному значку потрібна густіша сітка, інакше вузьке місце можна проґавити */
const stepFor = (scale: number, base: number): number => (scale < 0.6 ? base / 2 : base)
const LAND_STEP = 4
/** Як далеко від бажаної точки шукаємо місце */
const REACH = 200
/** Скільки місць міста й загону перебираємо парами */
const PAIR_LIMIT = 160
/** Лише провінція (з берегом) визначає місце, решта полів юніта не важлива */
type Placed = Pick<Unit, 'at'>

const thin = (list: Pt[]): Pt[] => {
  const every = Math.ceil(list.length / PAIR_LIMIT)
  return list.filter((_, i) => i % every === 0)
}
const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1])

interface Layout { mask: Mask; city: Spot | null; armies: Map<number, Spot[]> }
const layouts = new WeakMap<MapView, Map<string, Layout>>()

/** Найбільший масштаб, за якого значок лежить у провінції й не накриває `avoid`; null, якщо такого нема */
function clearSpot(mask: Mask, outline: Outline, want: Pt, avoid: { p: Pt; outline: Outline; scale: number } | null, from = 0, core = 1): Spot | null {
  for (const scale of SCALES.filter((k) => k >= from)) {
    const free = places(mask, outline, scale, want, stepFor(scale, LAND_STEP)).find((p) => !avoid || !boxesOverlap(p, boxOf(outline, scale * core), avoid.p, boxOf(avoid.outline, avoid.scale * core)))
    if (free) return { p: free, scale }
  }
  return null
}

interface Pair { city: Spot; army: Spot }

/** Масштаб, від якого значки читаються добре. У тісніших провінціях загону дозволено стати на край міста, аби обидва були більші */
const READABLE = 0.6
/** Яку частку розмірів значків беремо, перевіряючи накладання, коли загін стоїть на краю міста */
const CROWDED = 0.5

function pairSpots(mask: Mask, cityWant: Pt, armyWant: Pt): Pair | null {
  const apart = findPair(mask, cityWant, armyWant, 1)
  return apart && apart.city.scale >= READABLE && apart.army.scale >= READABLE ? apart : (findPair(mask, cityWant, armyWant, CROWDED) ?? apart)
}

/** Місто й загін поруч: спільний масштаб якнайбільший, потім кожного окремо збільшуємо, скільки дозволяє сусід */
function findPair(mask: Mask, cityWant: Pt, armyWant: Pt, core: number): Pair | null {
  for (const scale of SCALES) {
    const cities = thin(places(mask, CITY_OUTLINE, scale, cityWant, stepFor(scale, LAND_STEP)))
    const armies = thin(places(mask, SQUAD_OUTLINE, scale, armyWant, stepFor(scale, LAND_STEP)))
    const cb = boxOf(CITY_OUTLINE, scale * core)
    const ab = boxOf(SQUAD_OUTLINE, scale * core)
    let best: { c: Pt; a: Pt; d: number } | null = null
    for (const c of cities) {
      const dc = dist(c, cityWant)
      if (best && dc >= best.d) break
      const a = armies.find((q) => !boxesOverlap(c, cb, q, ab))
      const d = a ? dc + dist(a, armyWant) : Infinity
      if (a && (!best || d < best.d)) best = { c, a, d }
    }
    if (!best) continue
    const army = clearSpot(mask, SQUAD_OUTLINE, best.a, { p: best.c, outline: CITY_OUTLINE, scale }, scale, core) ?? { p: best.a, scale }
    const city = clearSpot(mask, CITY_OUTLINE, best.c, { p: army.p, outline: SQUAD_OUTLINE, scale: army.scale }, scale, core) ?? { p: best.c, scale }
    return { city, army }
  }
  return null
}

function layoutOf(map: GameMap, view: MapView, id: string): Layout | null {
  const g = view.geometry[id]
  if (!g) return null
  const cache = layouts.get(view) ?? new Map<string, Layout>()
  layouts.set(view, cache)
  const hit = cache.get(id)
  if (hit) return hit
  const mask = maskOf([parsePolys(g.path)])
  const pair = map.provinces[id]?.supplyCenter ? pairSpots(mask, g.sc, g.unit) : null
  const layout: Layout = { mask, city: pair?.city ?? null, armies: new Map(pair ? [[1, [pair.army]]] : []) }
  cache.set(id, layout)
  return layout
}

/** Де й у якому масштабі малювати місто ТЦК: цілком у своїй провінції. У надто малій (власна карта) лишається точка з файлу карти */
export function citySpot(map: GameMap, view: MapView, id: string): Spot | null {
  const g = view.geometry[id]
  return g ? (layoutOf(map, view, id)?.city ?? { p: g.sc, scale: SMALLEST }) : null
}

/**
 * Місця для `n` однакових значків в одній провінції (юніти союзників): найбільший масштаб, за якого вміщаються всі.
 * Дрібнішим за READABLE дозволено трохи заходити один на одного.
 */
function groupSpots(mask: Mask, outline: Outline, want: Pt, n: number): Spot[] | null {
  for (const scale of SCALES) {
    const box = boxOf(outline, scale >= READABLE ? scale : scale * CROWDED)
    const taken: Pt[] = []
    for (const p of places(mask, outline, scale, want, stepFor(scale, LAND_STEP), REACH)) {
      if (taken.every((q) => !boxesOverlap(p, box, q, box))) taken.push(p)
      if (taken.length === n) return taken.map((q) => ({ p: q, scale }))
    }
  }
  return null
}

/** Де й у якому масштабі малювати загін: цілком у своїй провінції й поруч із містом. Юніт `index` із `count` армій (союзників) у провінції */
export function armySpot(map: GameMap, view: MapView, unit: Placed, index = 0, count = 1): Spot | null {
  const id = provOf(unit.at)
  const g = view.geometry[id]
  const layout = layoutOf(map, view, id)
  if (!g || !layout) return null
  let spots = layout.armies.get(count)
  if (!spots) {
    const one = count === 1 ? clearSpot(layout.mask, SQUAD_OUTLINE, g.unit, null) : null
    spots = (one ? [one] : groupSpots(layout.mask, SQUAD_OUTLINE, g.unit, count)) ?? []
    layout.armies.set(count, spots)
  }
  return spots[index] ?? { p: g.unit, scale: SMALLEST }
}

const fleetCache = new WeakMap<MapView, Map<string, Spot & { mask: Mask }>>()

/** Місце флоту (див. `computeFleetSpots`): усі вузли карти рахуються разом один раз на карту, бо місця різних портів не мають накладатися */
export function fleetSpot(map: GameMap, view: MapView, unit: Placed, index = 0, count = 1): Spot | null {
  let all = fleetCache.get(view)
  if (!all) {
    all = computeFleetSpots(map, view)
    fleetCache.set(view, all)
  }
  const spot = all.get(unit.at)
  if (!spot) {
    const g = view.geometry[provOf(unit.at)]
    return g ? { p: g.unit, scale: SMALLEST } : null
  }
  return count < 2 ? spot : (groupSpots(spot.mask, FLEET_OUTLINE, spot.p, count)?.[index] ?? spot)
}

/** Відстань від точки до контурів, не більша за `cap` */
function distTo(polys: readonly Poly[], [x, y]: Pt, cap: number): number {
  let best = cap * cap
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [x1, y1] = poly[j] as Pt
      const [x2, y2] = poly[i] as Pt
      const dx = x2 - x1
      const dy = y2 - y1
      const len2 = dx * dx + dy * dy
      const t = len2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2)) : 0
      best = Math.min(best, (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2)
    }
  }
  return Math.sqrt(best)
}

/** Крок сітки пошуку місця флоту */
const FLEET_STEP = 8
/** Менше за це флот не зменшуємо заради обходу іншого флоту: краще невелике накладання */
const MIN_FREE_FLEET = 0.52

/**
 * Місця флотів для всіх вузлів `map.fleetAdj`. Корабель лежить у воді цілком: у морі у своїй зоні, у порту в сусідніх морях і лише там,
 * де цей порт ближчий за інші, тож сусідні порти (Лондон і Голландія) не ділять одну точку. Порти йдуть у порядку id, потім моря; кожен
 * бере найбільший масштаб із місцем без накладання на вже вибрані флоти, а якщо такого нема, місце з найменшою кількістю накладань.
 */
function computeFleetSpots(map: GameMap, view: MapView): Map<string, Spot & { mask: Mask }> {
  const polys = new Map(Object.entries(view.geometry).map(([id, g]) => [id, parsePolys(g.path)]))
  const isSea = (id: string) => map.provinces[id]?.type === 'water'
  const nodes = Object.keys(map.fleetAdj).filter((n) => view.geometry[provOf(n)]).sort()
  const seasOf = (n: string): string[] => isSea(provOf(n)) ? [provOf(n)] : [...new Set((map.fleetAdj[n] ?? []).map(provOf))].filter((id) => isSea(id) && polys.has(id))
  const ports = nodes.filter((n) => !isSea(provOf(n)))
  const masks = new Map<string, Mask>()
  const maskFor = (seas: string[]): Mask => {
    const key = [...seas].sort().join()
    const m = masks.get(key) ?? maskOf(seas.map((id) => polys.get(id)!))
    masks.set(key, m)
    return m
  }
  const spots = new Map<string, Spot & { mask: Mask }>()
  const taken: { p: Pt; box: Box }[] = []
  const overlaps = (p: Pt, scale: number): number => {
    const box = boxOf(FLEET_OUTLINE, scale)
    return taken.filter((o) => boxesOverlap(p, box, o.p, o.box)).length
  }
  for (const n of [...ports, ...nodes.filter((x) => isSea(provOf(x)))]) {
    const id = provOf(n)
    const want = view.geometry[id]!.unit
    const seas = seasOf(n)
    const mask = maskFor(seas)
    const rivals = isSea(id) ? [] : [...new Set(ports.filter((x) => provOf(x) !== id && seasOf(x).some((s) => seas.includes(s))).map(provOf))]
    const mine = (p: Pt): boolean => {
      if (!rivals.length) return true
      const d = distTo(polys.get(id)!, p, Infinity)
      return rivals.every((r) => distTo(polys.get(r)!, p, d) >= d)
    }
    const search = (mask: Mask, reach: number): Spot | null => {
      let crowded: Spot | null = null
      let least = Infinity
      for (const scale of SCALES) {
        if (crowded && scale < MIN_FREE_FLEET) break
        const all = places(mask, FLEET_OUTLINE, scale, want, stepFor(scale, FLEET_STEP), reach).map((p) => ({ p, over: overlaps(p, scale) }))
        const free = all.filter((x) => x.over === 0)
        const best = free.find((x) => mine(x.p)) ?? free[0]
        if (best) return { p: best.p, scale }
        for (const x of all) if (x.over < least) { least = x.over; crowded = { p: x.p, scale } }
      }
      return crowded
    }
    let water = mask
    let spot = search(mask, REACH) ?? search(mask, Infinity)
    if (!spot) {
      // Морська зона на карті менша за найдрібніший корабель: стає у сусідніх морях, але не на суші
      water = maskFor([...new Set([...seas, ...(map.fleetAdj[n] ?? []).map(provOf).filter((x) => isSea(x) && polys.has(x))])])
      spot = search(water, REACH)
    }
    const place = spot ?? { p: want, scale: SMALLEST }
    spots.set(n, { ...place, mask: water })
    taken.push({ p: place.p, box: boxOf(FLEET_OUTLINE, place.scale) })
  }
  return spots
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
