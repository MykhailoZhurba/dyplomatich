import type { GameMap, GameState, Node, PowerId, ProvinceId, Unit } from '../core'
import { homeScs, neighborNodes, neighborProvinces, provOf } from '../core'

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

/** Вільні рідні ЦС держави, які вона ще тримає: куди можна будувати */
export function buildSlots(map: GameMap, state: GameState, power: PowerId): ProvinceId[] {
  return homeScs(map, power)
    .filter((p) => state.owners[p.id] === power && !state.units.some((u) => provOf(u.at) === p.id))
    .map((p) => p.id)
}

/** Скільки юнітів можна збудувати (room) або треба прибрати (excess) */
export function formStatus(state: GameState, power: PowerId): { limit: number; units: number; room: number; excess: number } {
  const limit = state.scSnapshot[power] ?? 0
  const units = state.units.filter((u) => u.owner === power).length
  return { limit, units, room: Math.max(0, limit - units), excess: Math.max(0, units - limit) }
}
