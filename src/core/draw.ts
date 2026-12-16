import type { GameMap, GameState, PowerId } from './types'

/** Держави, що ще в грі */
const alive = (map: GameMap, state: Pick<GameState, 'eliminated'>): PowerId[] => map.powers.filter((p) => !state.eliminated.includes(p))

/** Стан із цим списком голосів у порядку держав карти; порожній список прибирає поле */
export function withDrawVotes(map: GameMap, state: GameState, votes: Iterable<PowerId>): GameState {
  const set = new Set(votes)
  const list = map.powers.filter((p) => set.has(p))
  const next: GameState = { ...state }
  if (list.length) next.drawVotes = list
  else delete next.drawVotes
  return next
}

function assertVoting(state: GameState, power: PowerId): void {
  if (state.winners.length) throw new Error('Гру завершено')
  if (state.eliminated.includes(power)) throw new Error('Вибула держава не голосує')
}

/** Держава голосує за нічию (повторний голос нічого не міняє) */
export function voteDraw(map: GameMap, state: GameState, power: PowerId): GameState {
  assertVoting(state, power)
  if (!map.powers.includes(power)) throw new Error('Такої держави немає')
  return withDrawVotes(map, state, [...(state.drawVotes ?? []), power])
}

/** Держава відкликає свій голос */
export function withdrawDraw(map: GameMap, state: GameState, power: PowerId): GameState {
  if (state.winners.length) throw new Error('Гру завершено')
  return withDrawVotes(map, state, (state.drawVotes ?? []).filter((p) => p !== power))
}

/** Гру завершено нічиєю: `winners` це всі живі держави (рішення з плану 2026-12-16) */
export const endInDraw = (map: GameMap, state: GameState): GameState => ({ ...state, winners: alive(map, state), drawn: true })

/**
 * Нічия за згодою: голоси вибулих відкидаються, а коли проголосували всі живі держави з гравцем чи ботом (`holders`), гра завершується.
 * Нейтральні держави (без гравця й бота) не голосують і не заважають.
 */
export function checkDraw(map: GameMap, state: GameState, holders: readonly PowerId[]): GameState {
  if (state.winners.length) return state
  const live = new Set(alive(map, state))
  const voters = holders.filter((p) => live.has(p))
  const votes = (state.drawVotes ?? []).filter((p) => live.has(p))
  const pruned = withDrawVotes(map, state, votes)
  return voters.length > 0 && voters.every((p) => votes.includes(p)) ? endInDraw(map, pruned) : pruned
}

/** Скільки держав уже за нічию і скільки їх треба в сумі: для лічильника «2 з 5». Рахуються лише живі держави з гравцем чи ботом */
export function drawTally(map: GameMap, state: GameState, holders: readonly PowerId[]): { votes: PowerId[]; total: number } {
  const live = new Set(alive(map, state))
  const voters = new Set(holders.filter((p) => live.has(p)))
  return { votes: (state.drawVotes ?? []).filter((p) => voters.has(p)), total: voters.size }
}
