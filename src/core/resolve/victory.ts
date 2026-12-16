import type { GameMap, GameState, PowerId } from '../types'

export function scCount(map: GameMap, owners: GameState['owners'], power: PowerId): number {
  return Object.values(map.provinces).filter((p) => p.supplyCenter && owners[p.id] === power).length
}

/** Чи кожна пара держав у наборі має прямий союз */
function allAllied(powers: PowerId[], alliances: GameState['alliances']): boolean {
  const has = (x: PowerId, y: PowerId) => alliances.some((a) => (a.a === x && a.b === y) || (a.a === y && a.b === x))
  return powers.every((x, i) => powers.slice(i + 1).every((y) => has(x, y)))
}

/** Усі набори живих держав, де кожна має прямий союз з кожною (самотня держава теж такий набір) */
function alliedSets(alive: PowerId[], alliances: GameState['alliances']): PowerId[][] {
  const sets: PowerId[][] = []
  for (let mask = 1; mask < 1 << alive.length; mask++) {
    const set = alive.filter((_, i) => mask & (1 << i))
    if (allAllied(set, alliances)) sets.push(set)
  }
  return sets
}

/**
 * Переможці. Перемагають разом лише **прямі** союзники: кожна держава набору має союз з кожною іншою
 * (союзник союзника без власного союзу не рахується; рішення власника 2026-12-15).
 * Режими: (а) набір тримає більше половини всіх ЦС; якщо таких наборів кілька з однаковою найбільшою сумою, переможця нема;
 * (б) «останній живий»: усі живі держави прямо союзні між собою (чи лишилась одна).
 */
export function findWinner(
  map: GameMap,
  state: Pick<GameState, 'owners' | 'eliminated' | 'victoryMode' | 'alliances'>
): PowerId[] {
  const alive = map.powers.filter((p) => !state.eliminated.includes(p))
  if (state.victoryMode === 'last') return alive.length > 0 && allAllied(alive, state.alliances) ? alive : []
  const total = Object.values(map.provinces).filter((p) => p.supplyCenter).length
  const sum = (g: PowerId[]) => g.reduce((n, p) => n + scCount(map, state.owners, p), 0)
  const winning = alliedSets(alive, state.alliances).filter((g) => sum(g) * 2 > total)
  if (!winning.length) return []
  const best = Math.max(...winning.map(sum))
  // Ширший набір з тією ж сумою включає держави без ЦС; вони теж союзники всіх, тож перемагають разом
  const top = winning.filter((g) => sum(g) === best)
  const widest = top.reduce((a, b) => (b.length > a.length ? b : a))
  return top.every((g) => g.every((p) => widest.includes(p))) ? widest : []
}

/**
 * Підсумок за лімітом ходів (`GameOptions.turnLimit`): викликається у ФОРМІ, коли `turn >= turnLimit`, а переможця за ЦС нема.
 * Перемагає держава чи набір прямих союзників (як у режимі «більше половини») з найбільшою сумою ЦС.
 * Однакова найбільша сума в різних наборів це нічия: `winners` усі, хто ділить перше місце.
 * `null`, якщо ліміту нема чи він ще не вичерпався.
 */
export function findLimitResult(
  map: GameMap,
  state: Pick<GameState, 'owners' | 'eliminated' | 'alliances' | 'turn' | 'options'>
): { winners: PowerId[]; drawn: boolean } | null {
  const limit = state.options?.turnLimit
  if (limit === undefined || state.turn < limit) return null
  const alive = map.powers.filter((p) => !state.eliminated.includes(p))
  if (!alive.length) return null
  const sum = (g: PowerId[]) => g.reduce((n, p) => n + scCount(map, state.owners, p), 0)
  const sets = alliedSets(alive, state.alliances)
  const best = Math.max(...sets.map(sum))
  const top = sets.filter((g) => sum(g) === best)
  const widest = top.reduce((a, b) => (b.length > a.length ? b : a))
  if (top.every((g) => g.every((p) => widest.includes(p)))) return { winners: widest, drawn: false }
  return { winners: alive.filter((p) => top.some((g) => g.includes(p))), drawn: true }
}
