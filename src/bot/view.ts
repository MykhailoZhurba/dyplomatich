import type { GameState, PowerId } from '../core'
import { visibleAlliances, visibleTreaties } from '../core'

/** Стан так, як його бачить держава: без чужих таємних союзів, договорів і пропозицій */
export function playerState(state: GameState, power: PowerId | null): GameState {
  const seen: GameState = {
    ...state,
    alliances: visibleAlliances(state, power ?? 'nobody'),
    proposals: state.proposals.filter((pr) => pr.from === power || pr.to === power),
    ...(state.treaties ? { treaties: visibleTreaties(state, power ?? 'nobody') } : {})
  }
  // Лічильник id показав би, скільки договорів існує, зокрема таємних
  delete seen.nextTreatyId
  return seen
}
