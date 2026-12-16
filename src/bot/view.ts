import type { GameMap, GameState, PowerId } from '../core'
import { fogged, visibleAlliances, visibleTreaties } from '../core'

/**
 * Стан так, як його бачить держава: без чужих таємних союзів, договорів і пропозицій.
 * З картою ще й затуманений (якщо в партії є туман війни): чужих юнітів поза зором нема.
 */
export function playerState(state: GameState, power: PowerId | null, map?: GameMap): GameState {
  const base = map ? fogged(map, state, power) : state
  const seen: GameState = {
    ...base,
    alliances: visibleAlliances(state, power ?? 'nobody'),
    proposals: state.proposals.filter((pr) => pr.from === power || pr.to === power),
    ...(state.treaties ? { treaties: visibleTreaties(state, power ?? 'nobody') } : {})
  }
  // Лічильник id показав би, скільки договорів існує, зокрема таємних
  delete seen.nextTreatyId
  return seen
}
