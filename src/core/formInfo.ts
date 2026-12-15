import type { GameMap, GameState, Node, PowerId, ProvinceId, UnitType } from './types'
import { homeScs, provOf } from './map'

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

/** Чи може юніт цього типу стояти у вузлі (правило будівництва, спільне для рушія й інтерфейсу) */
export const canStand = (map: GameMap, type: UnitType, at: Node): boolean => {
  const p = map.provinces[provOf(at)]
  if (!p || p.type === 'water') return false
  return type === 'army' ? at === p.id : p.type === 'coast' && at in map.fleetAdj
}

/** Що можна збудувати в провінції: армію й вузли для флоту (по одному на берег) */
export function buildChoices(map: GameMap, province: ProvinceId): { army: boolean; fleet: Node[] } {
  const fleet = Object.keys(map.fleetAdj).filter((n) => provOf(n) === province && canStand(map, 'fleet', n)).sort()
  return { army: canStand(map, 'army', province), fleet }
}
