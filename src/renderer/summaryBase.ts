import type { GameState, Order, Phase } from '../core'
import { continuesSummary } from '../core'
import type { PlayerView } from '../shared/protocol'

/**
 * Дошка до розрахунку, з якої гравець розглядає події підсумку. Хост її не надсилає (протокол лишається малим):
 * клієнт сам запам'ятовує попередній `view.state` і власні здані накази, коли приходить новий підсумок.
 * Підсумок кількох фаз одного ходу (ХІД, потім ВІДСТУП тощо) тримає дошку першої з них.
 */
export interface SummaryBase {
  /** `lastSummary.id`, до якого належить дошка */
  id: number
  turn: number
  phase: Phase
  state: GameState
  /** Власні накази гравця у фазі ХІД, якщо підсумок із неї починається */
  orders: Order[]
}

/** Оновлює дошку, коли приходить новий `view` (`prev` це попередній `view`, якщо він був) */
export function nextSummaryBase(base: SummaryBase | null, prev: PlayerView | null, next: PlayerView | null): SummaryBase | null {
  const s = next?.lastSummary
  if (!s) return null
  if (base?.id === s.id) return base
  const id = s.id
  if (base && continuesSummary(base, s.turn, s.phase)) return { ...base, id, turn: s.turn, phase: s.phase }
  if (prev) return { id, turn: s.turn, phase: s.phase, state: prev.state, orders: prev.myOrders }
  return null
}
