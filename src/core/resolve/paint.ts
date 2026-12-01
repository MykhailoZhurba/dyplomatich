import type { GameMap, GameState } from '../types'
import { provOf } from '../map'

/** ПОФАРБУВАННЯ: провінції без ЦС, де стоїть юніт, переходять до його держави */
export function paint(map: GameMap, state: GameState): GameState['owners'] {
  const owners = { ...state.owners }
  for (const u of state.units) {
    const p = map.provinces[provOf(u.at)]
    if (p && p.type !== 'water' && !p.supplyCenter) owners[p.id] = u.owner
  }
  return owners
}
