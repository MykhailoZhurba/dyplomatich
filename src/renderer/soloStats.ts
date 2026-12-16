import type { BotLevel } from '../bot'
import type { GameMap, GameState, PowerId } from '../core'
import { MAX_SOLO_RECORDS, parseRecords, upsertRecord, type GameRecord, type Holder } from '../shared/stats'

const KEY = 'solo-stats'

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Записи одиночних партій з localStorage; зіпсоване чи чуже відкидається */
export function loadSoloStats(storage: Storage): GameRecord[] {
  try {
    return parseRecords(JSON.parse(storage.getItem(KEY) ?? 'null'), MAX_SOLO_RECORDS) ?? []
  } catch {
    return []
  }
}

/** Додає запис (не більше 200, та сама партія не дублюється). Переповнене сховище гру не ламає */
export function addSoloStats(storage: Storage, rec: GameRecord): void {
  try {
    storage.setItem(KEY, JSON.stringify(upsertRecord(loadSoloStats(storage), rec, MAX_SOLO_RECORDS)))
  } catch {
    // без статистики гра йде далі
  }
}

export const clearSoloStats = (storage: Storage): void => storage.removeItem(KEY)

/** Хто тримав державу в одиночній грі: людина за нікнеймом, інші боти, прибрані на старті ніхто */
export function soloHolders(map: GameMap, state: GameState, human: PowerId, name: string, level: BotLevel): Record<PowerId, Holder> {
  const removed = state.options?.removed ?? []
  return Object.fromEntries(
    map.powers.map((p): [PowerId, Holder] => [p, p === human ? { kind: 'human', name } : removed.includes(p) ? { kind: 'none' } : { kind: 'bot', level }])
  )
}
