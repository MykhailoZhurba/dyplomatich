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
const rank = (f: { turn: number; phase: Phase }): number => f.turn * 10 + PHASE_ORDER[f.phase]

export const frameOf = (s: GameState): ReplayFrame => ({ turn: s.turn, phase: s.phase, owners: s.owners, units: s.units, winners: s.winners })

/**
 * Додає стан до запису. Кадр тієї самої фази замінюється (правка адміна, перейменування),
 * а відкат на ранішу фазу прибирає все, що було після неї.
 */
export function recordFrame(frames: readonly ReplayFrame[], s: GameState): ReplayFrame[] {
  const r = rank(s)
  return [...frames.filter((f) => rank(f) < r), frameOf(s)]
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
