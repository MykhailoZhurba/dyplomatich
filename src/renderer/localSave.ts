import type { BotLevel, BotMemory } from '../bot'
import type { GameState, PowerId, ReplayFrame } from '../core'
import type { ChatMessage } from '../shared/protocol'
import { isCustomMapId } from '../shared/customMap'
import { checkPlayable, parseMapBundle } from '../shared/mapCheck'
import type { MapDef } from '../core'
import type { MapView } from '../shared/maps'
import { cleanNotes, type Note } from './notes'

const KEY = 'local-save'

/** Автозбереження локальної чи одиночної партії в localStorage */
export interface LocalSave {
  v: 1
  mode: 'local' | 'solo'
  mapId: string
  /** Стабільний id партії: до нього прив'язані незздані чернетки наказів (`draftStore.ts`) */
  gameId?: string
  /** Власна карта (`mapId` починається з `c-`) лежить у збереженні, тож партію можна продовжити без бібліотеки */
  customMap?: { title: string; map: MapDef; view: MapView }
  /** Одиночна гра: за кого грає людина і рівень ботів */
  human?: PowerId
  botLevel?: BotLevel
  /** Образи ботів «Ветеран» (одиночна гра) */
  botMemory?: BotMemory
  game: GameState
  log: string[]
  chat: ChatMessage[]
  frames: ReplayFrame[]
  /** Зради за партію (для статистики); у старих збереженнях немає */
  betrayals?: Record<PowerId, number>
  /** Приватні мітки гравця на карті; у старих збереженнях немає */
  notes?: Note[]
  savedAt: number
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

/** Вбудована в збереження карта придатна: id власної карти, форма, ліміти й правила гри */
function embeddedMapOk(s: LocalSave): boolean {
  const c = s.customMap
  if (!c || !isCustomMapId(s.mapId) || typeof c.title !== 'string') return false
  const parsed = parseMapBundle({ map: c.map, view: c.view })
  return parsed.ok && checkPlayable(parsed.bundle.map, parsed.bundle.view).length === 0
}

/** Партія, яку можна продовжити: є, читається, ще не завершена, а карта відома або лежить у самому збереженні */
export function loadLocalSave(storage: Storage, mapExists: (id: string) => boolean): LocalSave | null {
  try {
    const s = JSON.parse(storage.getItem(KEY) ?? 'null') as LocalSave | null
    if (!s || s.v !== 1 || !s.game || s.game.winners.length) return null
    if (!mapExists(s.mapId) && !embeddedMapOk(s)) return null
    return s.notes ? { ...s, notes: cleanNotes(s.notes) } : s
  } catch {
    return null
  }
}

/** Початок партії не зберігаємо: випадковий вхід у гру не затирає попередню */
export const worthSaving = (game: GameState): boolean => game.turn > 1 || game.phase !== 'move'

export function writeLocalSave(storage: Storage, save: LocalSave): void {
  try {
    storage.setItem(KEY, JSON.stringify(save))
  } catch {
    // Сховище переповнене: запис партії найбільший, тож пробуємо без нього
    try {
      storage.setItem(KEY, JSON.stringify({ ...save, frames: [] }))
    } catch {
      // без збереження гра йде далі
    }
  }
}
