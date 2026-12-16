import type { GameMap, GameOptions } from './types'
import { compactOptions } from './options'

/** Сценарій це готовий набір налаштувань партії, а не окрема карта (CLAUDE.md, 2.9) */
export interface Scenario {
  id: ScenarioId
  options: GameOptions
  /** Лише для цієї вбудованої карти; без поля сценарій підходить будь-якій */
  mapId?: string
}

export type ScenarioId = 'full' | 'quick' | 'noBritain'

/** Номер ходу, на якому закінчується «швидка гра» */
export const QUICK_TURN_LIMIT = 10

export const SCENARIOS: readonly Scenario[] = [
  { id: 'full', options: {} },
  { id: 'quick', options: { turnLimit: QUICK_TURN_LIMIT } },
  { id: 'noBritain', options: { removed: ['GBR'] }, mapId: 'europe' }
]

/** Сценарії, доступні для карти: власні карти мають лише загальні */
export function scenariosFor(map: GameMap): Scenario[] {
  return SCENARIOS.filter((s) => (s.mapId === undefined || s.mapId === map.id) && (s.options.removed ?? []).every((p) => map.powers.includes(p)))
}

const sameOptions = (a: GameOptions | undefined, b: GameOptions | undefined): boolean => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {})

/** Який сценарій відповідає цим налаштуванням (без урахування `fog`). `undefined`, якщо це власний набір */
export function scenarioOf(map: GameMap, options: GameOptions | undefined): Scenario | undefined {
  const o = options ?? {}
  const norm = compactOptions({ ...(o.turnLimit !== undefined ? { turnLimit: o.turnLimit } : {}), ...(o.removed ? { removed: [...o.removed].sort() } : {}), ...(o.startWeek !== undefined ? { startWeek: o.startWeek } : {}) })
  return scenariosFor(map).find((s) => sameOptions(compactOptions(s.options), norm))
}
