import type { MapDef, Node, Province, StartUnit } from '../../core'
import { MAP_LIMITS, type MapBundle } from '../mapCheck'
import type { MapView } from '../maps'
import { MIN_SEA_BORDER, coastsOf, straits, type Coast } from './coasts'
import { traceLoops, tracePaths, type Loop } from './contours'
import { geometryOf, innerPoint } from './labelSpot'
import { regionStats, type Stats } from './stats'
import type { Pt, Regions, TracePower, TracedProvince } from './types'

/** Найменші спільні межі (ребер пікселів) для ходу армії та флоту між морями */
const ARMY_BORDER = 4
const SEA_BORDER = 6
/** Допуск спрощення меж у пікселях; росте, доки шляхи не вкладуться в ліміт */
const EPS = 1.2
const EPS_TRIES = 12

function paths(r: Regions, loops: Loop[][]): string[] {
  let eps = EPS
  let out = tracePaths(r, loops, eps)
  for (let i = 0; i < EPS_TRIES && out.some((d) => d.length > MAP_LIMITS.pathLength); i++) out = tracePaths(r, loops, (eps *= 1.5))
  return out
}

function edges(r: Regions, s: Stats, provinces: TracedProvince[], coasts: Coast[][]): Pick<MapDef, 'armyEdges' | 'fleetEdges'> {
  const armyEdges: [string, string][] = []
  const fleetEdges: [Node, Node][] = []
  const id = (i: number): string => provinces[i]!.id
  /** Непрохідна земля сусідів не має, зокрема через протоку */
  const closed = (a: number, b: number): boolean => !!provinces[a]!.impassable || !!provinces[b]!.impassable
  for (let a = 0; a < r.count; a++) {
    for (let b = a + 1; b < r.count; b++) {
      if (closed(a, b)) continue
      const n = s.shared(a, b)
      const seaA = provinces[a]!.water
      const seaB = provinces[b]!.water
      if (seaA && seaB && n >= SEA_BORDER) fleetEdges.push([id(a), id(b)])
      if (seaA || seaB || n < ARMY_BORDER) continue
      armyEdges.push([id(a), id(b)])
      // між берегами флот ходить лише там, де в них спільне море
      for (const x of coasts[a]!) for (const y of coasts[b]!) if ([...x.seas].some((v) => y.seas.has(v))) fleetEdges.push([x.node, y.node])
    }
  }
  for (const list of coasts) for (const c of list) for (const sea of c.seas) fleetEdges.push([c.node, id(sea)])
  const isSea = (l: number): boolean => provinces[l]!.water
  for (const [a, b] of straits(r, isSea, (a, b) => closed(a, b) || s.shared(a, b) >= ARMY_BORDER)) armyEdges.push([id(a), id(b)])
  return { armyEdges, fleetEdges }
}

/** Центр ваги ділянки: відносно нього берег називається північним, південним тощо */
const centre = (s: Stats, i: number): Pt => [s.sx[i]! / s.area[i]!, s.sy[i]! / s.area[i]!]

function toProvince(p: TracedProvince, coastal: boolean): Province {
  return {
    id: p.id,
    name: p.name,
    ...(p.nameEn ? { nameEn: p.nameEn } : {}),
    type: p.water ? 'water' : coastal ? 'coast' : 'land',
    ...(p.impassable ? { impassable: true } : {}),
    supplyCenter: !p.water && p.supplyCenter,
    ...(!p.water && p.owner ? { initialOwner: p.owner } : {})
  }
}

/** Стартовий юніт: лише у власника; флот на найдовшому березі, без моря флоту немає */
function startUnit(p: TracedProvince, coasts: Coast[]): StartUnit[] {
  if (p.water || !p.owner || !p.unit) return []
  if (p.unit === 'army') return [{ owner: p.owner, type: 'army', at: p.id }]
  if (!coasts.length) return []
  const at = coasts.reduce((a, b) => (b.length > a.length ? b : a)).node
  return [{ owner: p.owner, type: 'fleet', at }]
}

const powerLooks = (powers: TracePower[]): MapView['powers'] =>
  Object.fromEntries(powers.map((p) => [p.id, { name: p.name, ...(p.nameEn ? { nameEn: p.nameEn } : {}), color: p.color.toLowerCase() }]))

/** Готова карта з поділу картинки на ділянки: provinces[i] описує ділянку з номером i */
export function buildTracedMap(regions: Regions, provinces: TracedProvince[], powers: TracePower[], mapId: string): MapBundle {
  const stats = regionStats(regions)
  const loops = traceLoops(regions)
  const spots = provinces.map((_, i) => innerPoint(regions, stats, i))
  const isSea = (l: number): boolean => provinces[l]!.water
  const seas = provinces.flatMap((p, i) => (p.water ? [i] : []))
  const coasts = provinces.map((p, i) =>
    p.water || p.impassable ? [] : coastsOf(p.id, loops[i]!, seas.filter((o) => stats.shared(i, o) >= MIN_SEA_BORDER), isSea, centre(stats, i), regions.width + 1)
  )
  const map: MapDef = {
    id: mapId,
    powers: powers.map((p) => p.id),
    provinces: provinces.map((p, i) => toProvince(p, coasts[i]!.length > 0)),
    ...edges(regions, stats, provinces, coasts),
    startUnits: provinces.flatMap((p, i) => startUnit(p, coasts[i]!))
  }
  const d = paths(regions, loops)
  const geometry = Object.fromEntries(provinces.map((p, i) => [p.id, geometryOf(regions, stats, i, p.name, spots[i]!, d[i]!)]))
  return { map, view: { width: regions.width, height: regions.height, powers: powerLooks(powers), geometry } }
}
