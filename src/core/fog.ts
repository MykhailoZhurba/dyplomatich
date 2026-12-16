import { neighborProvinces, provOf } from './map'
import type { GameMap, GameState, PowerId, ProvinceId } from './types'

/** Туман війни увімкнено й гру ще не завершено (після кінця гри карта відкрита всім) */
export const fogActive = (state: Pick<GameState, 'options' | 'winners'>): boolean => !!state.options?.fog && state.winners.length === 0

/** Союзники держави з її власного погляду: будь-який союз, таємний чи оголошений */
const friendsOf = (state: GameState, power: PowerId): PowerId[] => state.alliances.flatMap((a) => (a.a === power ? [a.b] : a.b === power ? [a.a] : []))

/**
 * Провінції, які бачить держава (CLAUDE.md, 2.9): свої, ті, де стоять її юніти, і всі сусідні з ними
 * (армійські й флотські ребра). Союзники ділять бачення: об'єднання їхніх множин.
 * Зрадник, чий союз розірвано, більше нічого не ділить. Вибула держава й `null` (спостерігач) бачать усе.
 * Власників провінцій і ТЦК видно всім незалежно від цього (публічна карта), тому множину лише для юнітів.
 */
export function visibleProvinces(map: GameMap, state: GameState, power: PowerId | null): Set<ProvinceId> {
  if (power === null || state.eliminated.includes(power)) return new Set(Object.keys(map.provinces))
  const sharing = new Set<PowerId>([power, ...friendsOf(state, power)])
  const seen = new Set<ProvinceId>()
  for (const [id, owner] of Object.entries(state.owners)) if (owner && sharing.has(owner)) seen.add(id)
  const stands = [...state.units, ...state.retreats.map((r) => r.unit)].filter((u) => sharing.has(u.owner))
  for (const u of stands) {
    seen.add(provOf(u.at))
    for (const n of neighborProvinces(map, u)) seen.add(n)
  }
  return seen
}

/**
 * Стан так, як його бачить держава: чужі юніти (й чужі вибиті юніти) поза зоною бачення зникають.
 * Власників провінцій, ТЦК, союзи й решту не чіпає. `null` повертає стан без змін.
 */
export function fogState(map: GameMap, state: GameState, power: PowerId | null): GameState {
  if (power === null) return state
  const seen = visibleProvinces(map, state, power)
  const shown = (u: { at: string; owner: PowerId }) => u.owner === power || seen.has(provOf(u.at))
  return {
    ...state,
    units: state.units.filter(shown),
    retreats: state.retreats.filter((r) => shown(r.unit))
  }
}

/** `fogState`, але лише коли туман увімкнено в налаштуваннях партії й гру не завершено */
export const fogged = (map: GameMap, state: GameState, power: PowerId | null): GameState => (fogActive(state) ? fogState(map, state, power) : state)

/**
 * Фільтр підсумку ходу в тумані: подію видно, якщо її провінцію держава бачила до розрахунку чи бачить після.
 * Без туману (чи для глядача без держави) повертає undefined: видно все.
 */
export function summaryVisibility(map: GameMap, before: GameState, after: GameState, power: PowerId | null): ((province: ProvinceId) => boolean) | undefined {
  if (power === null || !fogActive(after)) return undefined
  const was = visibleProvinces(map, before, power)
  const is = visibleProvinces(map, after, power)
  return (p) => was.has(p) || is.has(p)
}
