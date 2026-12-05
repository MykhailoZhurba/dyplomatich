import type { GameMap, GameState, PowerId, ProvinceId } from '../core'

/** ЦС, яких держава ще не тримає: куди бот прагне дійти */
export const targetScs = (map: GameMap, state: GameState, power: PowerId): Set<ProvinceId> =>
  new Set(Object.values(map.provinces).filter((p) => p.supplyCenter && state.owners[p.id] !== power).map((p) => p.id))

/** Вузол для флоту в провінції: сама провінція або перший її берег */
export const fleetNode = (map: GameMap, id: ProvinceId): string | undefined =>
  id in map.fleetAdj ? id : Object.keys(map.fleetAdj).find((n) => n.startsWith(`${id}/`))
