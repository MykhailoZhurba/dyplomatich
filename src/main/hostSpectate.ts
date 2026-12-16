import { playerState } from '../bot'
import { createGame } from '../core'
import type { GameMap, GameState } from '../core'

/** Скільки глядачів може бути в одній грі (окремо від гравців) */
export const MAX_SPECTATORS = 16

/**
 * Стан для глядача: початок фази ХІД **попереднього** ходу (затримка в один хід; до другого ходу це початок першого).
 * Береться з контрольних точок хоста, без чужих таємних союзів і без голосів за нічию.
 * Якщо потрібної точки нема (стара збережена партія), береться найближча раніша, а за її відсутності початкова розстановка.
 */
export function spectatorState(map: GameMap, live: GameState, checkpoints: readonly GameState[]): GameState {
  const target = Math.max(1, live.turn - 1)
  const starts = checkpoints.filter((c) => c.phase === 'move' && c.turn <= target)
  const cp = starts.reduce<GameState | undefined>((best, c) => (!best || c.turn > best.turn ? c : best), undefined) ?? checkpoints[0] ?? createGame(map, live.victoryMode, live.options)
  const shown: GameState = playerState(cp, null)
  delete shown.drawVotes
  return shown
}
