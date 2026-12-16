import type { GameMap, GameState, PowerId } from '../core'
import { checkDraw, scCount, withDrawVotes } from '../core'

/**
 * Які з ботів за нічию (рішення 2026-12-16). Бот ніколи не пропонує: він приєднується, лише коли проголосувала людина
 * (`humanVoted`). І лише якщо він не одноосібний лідер за ЦС (за рівності на чолі згоден). Рішення бере щоразу заново.
 */
export function botDrawVotes(map: GameMap, state: GameState, bots: readonly PowerId[], humanVoted: boolean): PowerId[] {
  if (!humanVoted) return []
  const live = map.powers.filter((p) => !state.eliminated.includes(p))
  const counts = new Map(live.map((p) => [p, scCount(map, state.owners, p)]))
  const best = Math.max(0, ...counts.values())
  const leaders = live.filter((p) => counts.get(p) === best)
  return bots.filter((b) => live.includes(b) && !(leaders.length === 1 && leaders[0] === b))
}

/**
 * Узгоджує голоси після будь-якої зміни: лишає голоси людей-власників держав, голоси ботів перераховує за правилом
 * `botDrawVotes`, потім перевіряє, чи всі проголосували. `holders` це держави з гравцем чи ботом, `bots` це підмножина ботів.
 */
export function syncDraw(map: GameMap, state: GameState, holders: readonly PowerId[], bots: readonly PowerId[]): GameState {
  if (state.winners.length) return state
  const live = (p: PowerId) => !state.eliminated.includes(p)
  const human = (state.drawVotes ?? []).filter((p) => live(p) && holders.includes(p) && !bots.includes(p))
  const botVotes = botDrawVotes(map, state, bots.filter((b) => holders.includes(b)), human.length > 0)
  return checkDraw(map, withDrawVotes(map, state, [...human, ...botVotes]), holders)
}
