import type { GameMap, GameState, PowerId } from '../types'

export function scCount(map: GameMap, owners: GameState['owners'], power: PowerId): number {
  return Object.values(map.provinces).filter((p) => p.supplyCenter && owners[p.id] === power).length
}

/** Переможець або null. Режими: більше половини всіх ЦС, або останній живий */
export function findWinner(map: GameMap, state: Pick<GameState, 'owners' | 'eliminated' | 'victoryMode'>): PowerId | null {
  const alive = map.powers.filter((p) => !state.eliminated.includes(p))
  if (state.victoryMode === 'last') return alive.length === 1 ? (alive[0] as string) : null
  const total = Object.values(map.provinces).filter((p) => p.supplyCenter).length
  return alive.find((p) => scCount(map, state.owners, p) * 2 > total) ?? null
}
