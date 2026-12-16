import type { GameMap, GameState, PowerId } from '../core'
import { fogged, visibleAlliances } from '../core'

/**
 * Стан так, як його бачить держава: без чужих таємних союзів і пропозицій.
 * З картою ще й затуманений (якщо в партії є туман війни): чужих юнітів поза зором нема.
 */
export function playerState(state: GameState, power: PowerId | null, map?: GameMap): GameState {
  const seen = map ? fogged(map, state, power) : state
  return {
    ...seen,
    alliances: visibleAlliances(state, power ?? 'nobody'),
    proposals: state.proposals.filter((pr) => pr.from === power || pr.to === power)
  }
}
