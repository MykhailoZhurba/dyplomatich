import type { GameMap, GameState, PowerId, ProvinceId } from './types'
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
