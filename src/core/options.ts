import type { GameOptions, PowerId, VictoryMode } from './types'

/** Межі налаштувань партії (CLAUDE.md, 2.9) */
export const TURN_LIMIT_MIN = 4
export const TURN_LIMIT_MAX = 200
export const START_WEEK_MIN = 1
/** Десять років від початку війни */
export const START_WEEK_MAX = 520

export type OptionsResult = { ok: true; options: GameOptions | undefined } | { ok: false; error: string }

const isRec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** Лишає тільки значущі поля: порожні налаштування це «повна гра», тож об'єкта в стані не буде */
export function compactOptions(o: GameOptions): GameOptions | undefined {
  const out: GameOptions = {
    ...(o.fog ? { fog: true } : {}),
    ...(o.turnLimit !== undefined ? { turnLimit: o.turnLimit } : {}),
    ...(o.removed?.length ? { removed: [...o.removed] } : {}),
    ...(o.startWeek !== undefined && o.startWeek !== 1 ? { startWeek: o.startWeek } : {})
  }
  return Object.keys(out).length ? out : undefined
}

/**
 * Перевіряє налаштування від renderer чи з мережі: форма, межі, прибрані держави з карти й принаймні дві лишаються.
 * Непотрібні поля відкидаються, поверненні `options` вже стислі (`undefined` = типова гра).
 */
export function parseGameOptions(raw: unknown, powers: readonly PowerId[]): OptionsResult {
  if (raw === undefined || raw === null) return { ok: true, options: undefined }
  if (!isRec(raw)) return { ok: false, error: 'Некоректні налаштування партії' }
  const out: GameOptions = {}
  if (raw['fog'] !== undefined) {
    if (typeof raw['fog'] !== 'boolean') return { ok: false, error: 'Некоректні налаштування партії' }
    out.fog = raw['fog']
  }
  const limit = raw['turnLimit']
  if (limit !== undefined) {
    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < TURN_LIMIT_MIN || limit > TURN_LIMIT_MAX) return { ok: false, error: `Ліміт ходів: ціле число від ${TURN_LIMIT_MIN} до ${TURN_LIMIT_MAX}` }
    if (limit % 2 !== 0) return { ok: false, error: 'Ліміт ходів має бути парним, бо ФОРМ іде кожного другого ходу' }
    out.turnLimit = limit
  }
  const week = raw['startWeek']
  if (week !== undefined) {
    if (typeof week !== 'number' || !Number.isInteger(week) || week < START_WEEK_MIN || week > START_WEEK_MAX) return { ok: false, error: `Тиждень старту: ціле число від ${START_WEEK_MIN} до ${START_WEEK_MAX}` }
    out.startWeek = week
  }
  const removed = raw['removed']
  if (removed !== undefined) {
    if (!Array.isArray(removed) || removed.length > powers.length || !removed.every((p) => typeof p === 'string')) return { ok: false, error: 'Некоректні налаштування партії' }
    if (!removed.every((p) => powers.includes(p))) return { ok: false, error: 'Такої держави немає' }
    const unique = [...new Set(removed as string[])]
    if (powers.length - unique.length < 2) return { ok: false, error: 'На карті мають лишитися щонайменше дві держави' }
    out.removed = unique
  }
  return { ok: true, options: compactOptions(out) }
}

/** Тиждень старту партії (типово 1) */
export const startWeekOf = (s: { options?: GameOptions }): number => s.options?.startWeek ?? 1

/** Усе, що хост чи гравець вибирає перед стартом партії: режим перемоги й налаштування */
export interface GameSetup {
  victoryMode: VictoryMode
  options?: GameOptions
}

export type SetupResult = { ok: true; setup: GameSetup } | { ok: false; error: string }

/** Перевіряє налаштування старту від renderer. Без `victoryMode` режим «більше половини» */
export function parseGameSetup(raw: unknown, powers: readonly PowerId[]): SetupResult {
  if (!isRec(raw)) return { ok: false, error: 'Некоректні налаштування партії' }
  const mode = raw['victoryMode'] ?? 'majority'
  if (mode !== 'majority' && mode !== 'last') return { ok: false, error: 'Некоректний режим перемоги' }
  const parsed = parseGameOptions(raw['options'], powers)
  return parsed.ok ? { ok: true, setup: { victoryMode: mode, ...(parsed.options ? { options: parsed.options } : {}) } } : parsed
}
