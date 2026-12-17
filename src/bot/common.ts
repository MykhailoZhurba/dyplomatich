import type { GameMap, GameState, PowerId, ProvinceId } from '../core'
import { areAllied, hasNonAggression, provOf } from '../core'

/** ЦС, яких держава ще не тримає: куди бот прагне дійти */
export const targetScs = (map: GameMap, state: GameState, power: PowerId, betraying: readonly PowerId[] = []): Set<ProvinceId> =>
  new Set(
    Object.values(map.provinces)
      .filter((p) => {
        const owner = state.owners[p.id]
        // ЦС союзника рушій не віддає, тож ціль лише ті, кого бот цього ходу зраджує
        return p.supplyCenter && owner !== power && !(owner && areAllied(state, power, owner) && !betraying.includes(owner))
      })
      .map((p) => p.id)
  )

/** Вузол для флоту в провінції: сама провінція або перший її берег */
export const fleetNode = (map: GameMap, id: ProvinceId): string | undefined =>
  id in map.fleetAdj ? id : Object.keys(map.fleetAdj).find((n) => n.startsWith(`${id}/`))

/**
 * Чи заборонений боту вхід у вузол через договір про ненапад: юніт чи земля партнера, поки договір діє.
 * Колишнім союзникам, яких бот цього ходу зраджує (`betraying`), це не заважає.
 */
export function treatyBlock(state: GameState, power: PowerId, betraying: readonly PowerId[] = []): (to: string) => boolean {
  const partners = (state.treaties ?? []).filter((t) => t.status === 'active' && (t.a === power || t.b === power)).map((t) => (t.a === power ? t.b : t.a))
  const guarded = new Set(partners.filter((p) => !betraying.includes(p) && hasNonAggression(state, power, p)))
  if (!guarded.size) return () => false
  return (to) => {
    const p = provOf(to)
    const owner = state.owners[p]
    return (!!owner && guarded.has(owner)) || state.units.some((u) => provOf(u.at) === p && guarded.has(u.owner))
  }
}
