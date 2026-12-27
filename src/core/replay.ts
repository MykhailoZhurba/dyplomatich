import type { GameState, Phase, PowerId, ProvinceId, Unit } from './types'

/** Кадр запису партії: як виглядала карта на початку фази */
export interface ReplayFrame {
  turn: number
  phase: Phase
  owners: Record<ProvinceId, PowerId | null>
  units: Unit[]
  winners: PowerId[]
}

/** Порядок фаз усередині ходу: ХІД, далі ВІДСТУП, далі ПОФАРБУВАННЯ чи ФОРМ */
const PHASE_ORDER: Record<Phase, number> = { move: 0, retreat: 1, paint: 2, form: 2 }
export const phaseRank = (f: { turn: number; phase: Phase }): number => f.turn * 10 + PHASE_ORDER[f.phase]

const frameOf = (s: GameState): ReplayFrame => ({ turn: s.turn, phase: s.phase, owners: s.owners, units: s.units, winners: s.winners })

/**
 * Додає стан до запису. Кадр тієї самої фази замінюється (правка адміна, перейменування),
 * а відкат на ранішу фазу прибирає все, що було після неї.
 */
export function recordFrame(frames: readonly ReplayFrame[], s: GameState): ReplayFrame[] {
  const r = phaseRank(s)
  return [...frames.filter((f) => phaseRank(f) < r), frameOf(s)]
}

/** Стан для показу кадру: решту полів беремо з будь-якого стану цієї партії */
export const stateAt = (base: GameState, f: ReplayFrame): GameState => ({
  ...base,
  turn: f.turn,
  phase: f.phase,
  owners: f.owners,
  units: f.units,
  winners: f.winners,
  retreats: []
})

/** Скільки контрольних точок відкату тримаємо */
const MAX_CHECKPOINTS = 40

/**
 * Контрольні точки відкату: ПЕРШИЙ стан кожної фази (до правок адміна). Повторна фаза не замінює точку.
 * Відкат на ранішу фазу прибирає все після неї. Тримаємо лише останні `cap`.
 */
export function recordCheckpoint(list: readonly GameState[], s: GameState, cap = MAX_CHECKPOINTS): GameState[] {
  const r = phaseRank(s)
  if (list.some((c) => phaseRank(c) === r)) return [...list]
  return [...list.filter((c) => phaseRank(c) < r), s].slice(-cap)
}

const isRec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isStr = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 128

export const isUnit = (u: unknown): u is Unit => isRec(u) && isStr(u['id']) && isStr(u['owner']) && (u['type'] === 'army' || u['type'] === 'fleet') && isStr(u['at'])

/** Перевіряє форму запису партії з мережі: масив кадрів, кожен із ходом, фазою, власниками, юнітами й переможцями. Недійсне дає null */
export function parseFrames(raw: unknown, maxFrames = 20_000): ReplayFrame[] | null {
  if (!Array.isArray(raw) || raw.length > maxFrames) return null
  for (const f of raw) {
    if (!isRec(f) || !Number.isInteger(f['turn']) || typeof f['phase'] !== 'string' || !Object.hasOwn(PHASE_ORDER, f['phase'])) return null
    if (!isRec(f['owners']) || !Object.values(f['owners']).every((o) => o === null || isStr(o))) return null
    if (!Array.isArray(f['units']) || !f['units'].every(isUnit)) return null
    if (!Array.isArray(f['winners']) || !f['winners'].every(isStr)) return null
  }
  return raw as ReplayFrame[]
}
