import type { GameMap, Node, ProvinceId, Unit } from '../core'
import { neighborNodes, neighborProvinces, provOf } from '../core'

/** Куди може піти юніт: сусідні вузли, а для прибережної армії ще й будь-яка інша прибережна провінція (через конвой) */
export function moveOptions(map: GameMap, unit: Unit): Node[] {
  const options = new Set(neighborNodes(map, unit))
  if (unit.type === 'army' && map.provinces[provOf(unit.at)]?.type === 'coast') {
    for (const p of Object.values(map.provinces)) if (p.type === 'coast' && p.id !== provOf(unit.at)) options.add(p.id)
  }
  return [...options]
}

/** Куди можна спрямувати підтримку: провінції, з якими межує підтримуючий юніт */
export const supportTargets = (map: GameMap, unit: Unit): ProvinceId[] => neighborProvinces(map, unit)

/** Куди можна висадити армію конвоєм */
export const convoyDestinations = (map: GameMap): ProvinceId[] =>
  Object.values(map.provinces).filter((p) => p.type === 'coast').map((p) => p.id)

export const fleetNodes = (map: GameMap, province: ProvinceId): Node[] =>
  Object.keys(map.fleetAdj).filter((n) => provOf(n) === province)
