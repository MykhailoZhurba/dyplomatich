import type { GameState, PowerId } from '../core'
import { visibleAlliances } from '../core'

/** Стан так, як його бачить держава: без чужих таємних союзів і пропозицій */
export function playerState(state: GameState, power: PowerId | null): GameState {
  return {
    ...state,
    alliances: visibleAlliances(state, power ?? 'nobody'),
    proposals: state.proposals.filter((pr) => pr.from === power || pr.to === power)
  }
}
