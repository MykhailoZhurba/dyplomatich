import type { GameMap, Node, PowerId, Province, ProvinceId, StartUnit, Unit } from './types'

export const provOf = (n: Node): ProvinceId => n.split('/')[0] as string

export interface MapDef {
  id: string
  powers: PowerId[]
  provinces: Province[]
  armyEdges: [ProvinceId, ProvinceId][]
  fleetEdges: [Node, Node][]
  startUnits: StartUnit[]
}

function link(adj: Record<string, string[]>, a: string, b: string): void {
  ;(adj[a] ??= []).push(b)
  ;(adj[b] ??= []).push(a)
}

/** Будує карту із симетричним сусідством із переліку ребер */
export function buildMap(def: MapDef): GameMap {
  const armyAdj: Record<string, string[]> = {}
  const fleetAdj: Record<string, string[]> = {}
  for (const [a, b] of def.armyEdges) link(armyAdj, a, b)
  for (const [a, b] of def.fleetEdges) link(fleetAdj, a, b)
  return {
    id: def.id,
    powers: def.powers,
    provinces: Object.fromEntries(def.provinces.map((p) => [p.id, p])),
    armyAdj,
    fleetAdj,
    startUnits: def.startUnits
  }
}

/** Повертає список помилок карти (порожній, якщо все гаразд) */
export function validateMap(map: GameMap): string[] {
  const errors: string[] = []
  const has = (id: string) => id in map.provinces
  for (const [a, list] of Object.entries(map.armyAdj)) {
    if (!has(a) || map.provinces[a]?.type === 'water') errors.push(`Армійське ребро з неправильною провінцією ${a}`)
    for (const b of list) {
      if (!has(b) || map.provinces[b]?.type === 'water') errors.push(`Армійське ребро ${a}-${b} веде у воду або в нікуди`)
      if (!map.armyAdj[b]?.includes(a)) errors.push(`Сусідство ${a}-${b} несиметричне`)
    }
  }
  for (const [a, list] of Object.entries(map.fleetAdj)) {
    if (map.provinces[provOf(a)]?.type === 'land') errors.push(`Флот не може стояти в ${a}`)
    for (const b of list) {
      if (map.provinces[provOf(b)]?.type === 'land') errors.push(`Флотське ребро ${a}-${b} веде на суходіл`)
      if (!map.fleetAdj[b]?.includes(a)) errors.push(`Флотське сусідство ${a}-${b} несиметричне`)
    }
  }
  for (const s of map.startUnits) {
    if (!map.powers.includes(s.owner)) errors.push(`Стартовий юніт невідомої держави ${s.owner}`)
    if (!has(provOf(s.at))) errors.push(`Стартовий юніт у неіснуючій провінції ${s.at}`)
  }
  for (const p of Object.values(map.provinces)) {
    if (p.impassable && (map.armyAdj[p.id]?.length || Object.keys(map.fleetAdj).some((n) => provOf(n) === p.id || map.fleetAdj[n]?.some((m) => provOf(m) === p.id)))) errors.push(`Непрохідна провінція ${p.id} має сусідів`)
    if (p.impassable && (p.supplyCenter || p.initialOwner)) errors.push(`Непрохідна провінція ${p.id} не може мати ТЦК чи власника`)
    if (p.initialOwner && !map.powers.includes(p.initialOwner)) errors.push(`Провінція ${p.id} має невідомого власника`)
    if (p.type === 'water' && (p.supplyCenter || p.initialOwner)) errors.push(`Море ${p.id} не може мати ТЦК чи власника`)
  }
  return errors
}

/** Рідні ЦС держави */
export function homeScs(map: GameMap, power: PowerId): Province[] {
  return Object.values(map.provinces).filter((p) => p.supplyCenter && p.initialOwner === power)
}

/** Вузли, куди може піти юніт зі свого вузла (без урахування зайнятості) */
export function neighborNodes(map: GameMap, unit: Unit): Node[] {
  return (unit.type === 'army' ? map.armyAdj[unit.at] : map.fleetAdj[unit.at]) ?? []
}

/** Сусідні провінції юніта (для підтримки й відступу) */
export function neighborProvinces(map: GameMap, unit: Unit): ProvinceId[] {
  return [...new Set(neighborNodes(map, unit).map(provOf))]
}
