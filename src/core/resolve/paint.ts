import type { GameMap, GameState } from '../types'
import { provOf } from '../map'
import { areAllied } from '../alliance'

/** ПОФАРБУВАННЯ: провінції без ЦС, де стоїть один юніт, переходять до його держави */
export function paint(map: GameMap, state: GameState): GameState['owners'] {
  const owners = { ...state.owners }
  const at = new Map<string, string[]>()
  for (const u of state.units) at.set(provOf(u.at), [...(at.get(provOf(u.at)) ?? []), u.owner])
  for (const [id, who] of at) {
    const p = map.provinces[id]
    // Спільна провінція (кілька держав): не фарбується
    if (p && p.type !== 'water' && !p.supplyCenter && who.length === 1) {
      const owner = state.owners[p.id]
      // Земля союзника не захоплюється, доки союз чинний (рішення власника 2026-12-17)
      if (!owner || !areAllied(state, owner, who[0] as string)) owners[p.id] = who[0] as string
    }
  }
  return owners
}
