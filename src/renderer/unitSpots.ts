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
const SQUAD_SCALES = [1, 0.8, 0.62, 0.5, 0.4]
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

/** Вага накладання на місто відносно накладання на інший флот: на тісних берегах (Ла-Манш, Адріатика) містом доводиться жертвувати, інакше флоти лягають один на одного */
const CITY_WEIGHT = 1

const fleetCache = new WeakMap<MapView, Map<string, Pt>>()

/** Місце флоту (див. `computeFleetSpots`): усі вузли карти рахуються разом один раз на карту, бо місця різних портів не мають накладатися */
export function fleetSpot(map: GameMap, view: MapView, unit: Unit): Pt | null {
  let all = fleetCache.get(view)
  if (!all) {
    all = computeFleetSpots(map, view)
    fleetCache.set(view, all)
  }
  return all.get(unit.at) ?? view.geometry[provOf(unit.at)]?.unit ?? null
}

type Seg = [number, number, number, number]
interface Outline { segs: Seg[]; minX: number; maxX: number; minY: number; maxY: number }

const outlineOf = (path: string): Outline => {
  const segs: Seg[] = []
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const poly of parsePolys(path)) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [x1, y1] = poly[j] as Pt
      const [x2, y2] = poly[i] as Pt
      segs.push([x1, y1, x2, y2])
      minX = Math.min(minX, x1); maxX = Math.max(maxX, x1)
      minY = Math.min(minY, y1); maxY = Math.max(maxY, y1)
    }
  }
  return { segs, minX, maxX, minY, maxY }
}

/** Відстань від точки до контуру, не більша за `cap` (далі повертає cap): великі контури відсіюємо за описаним прямокутником */
function distToOutline(o: Outline, x: number, y: number, cap: number): number {
  const bx = Math.max(o.minX - x, 0, x - o.maxX)
  const by = Math.max(o.minY - y, 0, y - o.maxY)
  if (Math.hypot(bx, by) >= cap) return cap
  let best = cap * cap
  for (const [x1, y1, x2, y2] of o.segs) {
    const dx = x2 - x1
    const dy = y2 - y1
    const len2 = dx * dx + dy * dy
    const t = len2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2)) : 0
    const d2 = (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2
    if (d2 < best) best = d2
  }
  return Math.sqrt(best)
}

/** Крок сітки пошуку місця флоту */
const GRID = 8

/** Точки сітки всередині моря (опис контурів кешуємо на час обчислення) */
function seaGrid(polys: Poly[]): Pt[] {
  const pts = polys.flat()
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const out: Pt[] = []
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += GRID) {
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += GRID) if (inside(polys, [x, y])) out.push([x, y])
  }
  return out
}

/**
 * Місця флотів для всіх вузлів `map.fleetAdj`. Флот у морі стоїть у звичайній точці моря (якщо вона не накриває місто). Флот у порту
 * стоїть на воді сусідніх морів, але лише там, де цей порт ближчий за будь-яку іншу прибережну провінцію, тож сусідні порти
 * (Лондон і Голландія) не ділять одну точку. Порти йдуть у порядку id, кожен жадібно обирає найближчу до свого міста точку без накладання
 * на міста й уже вибрані місця; якщо такої нема, точку з найменшою кількістю накладань.
 */
function computeFleetSpots(map: GameMap, view: MapView): Map<string, Pt> {
  const cities = cityPoints(map, view)
  const nodes = Object.keys(map.fleetAdj).sort()
  const isSea = (n: string) => map.provinces[provOf(n)]?.type === 'water'
  const spots = new Map<string, Pt>()
  const chosen: Pt[] = []
  const take = (n: string, p: Pt) => { spots.set(n, p); chosen.push(p) }
  const polysOf = new Map<string, Poly[]>()
  const polysFor = (id: string): Poly[] => {
    if (!polysOf.has(id)) polysOf.set(id, parsePolys(view.geometry[id]?.path ?? ''))
    return polysOf.get(id) as Poly[]
  }
  const grids = new Map<string, Pt[]>()
  const gridFor = (id: string): Pt[] => {
    if (!grids.has(id)) grids.set(id, seaGrid(polysFor(id)))
    return grids.get(id) as Pt[]
  }
  const seasOf = (n: string): string[] => [...new Set((map.fleetAdj[n] ?? []).map(provOf))].filter((p) => map.provinces[p]?.type === 'water' && view.geometry[p])
  // Спершу порти (вони прив'язані до берега), потім моря: море зсувається від своєї точки, лише якщо вона накриває порт чи місто
  const ports = [...nodes.filter((n) => !isSea(n) && view.geometry[provOf(n)]), ...nodes.filter((n) => isSea(n) && view.geometry[provOf(n)])]
  const outlines = new Map<string, Outline>()
  const outlineFor = (id: string): Outline => {
    if (!outlines.has(id)) outlines.set(id, outlineOf(view.geometry[id]?.path ?? ''))
    return outlines.get(id) as Outline
  }
  const coastal = [...new Set(nodes.filter((n) => !isSea(n)).map(provOf))].filter((id) => view.geometry[id])
  for (const n of ports) {
    const home = view.geometry[provOf(n)]!
    const sea = isSea(n)
    const seas = sea ? [provOf(n)] : seasOf(n)
    const rivals = sea ? [] : coastal.filter((id) => id !== provOf(n) && seasOf(id).some((s) => seas.includes(s)))
    const mine = sea ? null : outlineFor(provOf(n))
    type Cand = { p: Pt; d: number }
    let cands: Cand[] = []
    const near: Cand[] = []
    for (const sId of seas) {
      for (const p of gridFor(sId)) {
        const c = { p, d: Math.hypot(p[0] - home.unit[0], p[1] - home.unit[1]) }
        near.push(c)
        if (!mine) { cands.push(c); continue }
        const dm = distToOutline(mine, p[0], p[1], Infinity)
        if (rivals.every((r) => distToOutline(outlineFor(r), p[0], p[1], dm) >= dm)) cands.push(c)
      }
    }
    if (!cands.length) cands = near
    // Накладання на міста важливіші за накладання на вже вибрані флоти; якщо в зоні порту нема чистого місця, шукаємо в усіх сусідніх морях
    const overOf = (p: Pt): number => cities.filter((o) => boxesOverlap(p, FLEET_BOX, o, CITY_BOX)).length * CITY_WEIGHT + chosen.filter((o) => boxesOverlap(p, FLEET_BOX, o, FLEET_BOX)).length
    const pick = (list: Cand[]): { p: Pt; over: number } | null => {
      const scored = list.map((c) => ({ c, over: overOf(c.p) }))
      const min = Math.min(...scored.map((x) => x.over))
      const top = scored.filter((x) => x.over === min).sort((x, y) => x.c.d - y.c.d)
      // Найближча з рівних за накладанням точка, довкола якої є вода; якщо такої нема, найближча взагалі
      const wet = (p: Pt) => [[FLEET_HALF, 0], [-FLEET_HALF, 0], [0, MARGIN], [0, -MARGIN]].every(([dx, dy]) => seas.some((sId) => inside(polysFor(sId), [p[0] + (dx as number), p[1] + (dy as number)])))
      const chosenOne = top.find((x) => wet(x.c.p)) ?? top[0]
      return chosenOne ? { p: chosenOne.c.p, over: min } : null
    }
    let best = pick(cands)
    if (best && best.over > 0 && cands !== near) {
      const wide = pick(near)
      if (wide && wide.over < best.over) best = wide
    }
    take(n, best?.p ?? home.unit)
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
