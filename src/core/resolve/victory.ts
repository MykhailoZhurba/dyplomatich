import type { GameMap, GameState, PowerId } from '../types'

export function scCount(map: GameMap, owners: GameState['owners'], power: PowerId): number {
  return Object.values(map.provinces).filter((p) => p.supplyCenter && owners[p.id] === power).length
}

/**
 * Найширші набори живих держав, де кожна має прямий союз з кожною (самотня держава теж набір). Алгоритм Брона—Кербоша:
 * вкладені набори не перебираємо, бо 16 союзних держав дали б їх 65 тисяч і гра завмерла б.
 */
function alliedSets(alive: PowerId[], alliances: GameState['alliances']): PowerId[][] {
  const friends = new Map(alive.map((p) => [p, new Set(alliances.flatMap(({ a, b }) => (a === p ? [b] : b === p ? [a] : [])))]))
  const near = (list: PowerId[], p: PowerId): PowerId[] => list.filter((x) => friends.get(p)!.has(x))
  const sets: PowerId[][] = []
  /** `open` ще можна додати до набору, `done` теж союзні всім у ньому, але набори з ними вже знайдено */
  const grow = (set: PowerId[], open: PowerId[], done: PowerId[]): void => {
    const pivot = open[0] ?? done[0]
    if (pivot === undefined) return void sets.push(alive.filter((p) => set.includes(p)))
    // Союзників опорної держави окремо не пробуємо: вони ввійдуть у набори разом із нею
    for (const p of open.filter((x) => !friends.get(pivot)!.has(x))) {
      grow([...set, p], near(open, p), near(done, p))
      open = open.filter((x) => x !== p)
      done = [...done, p]
    }
  }
  grow([], alive, [])
  return sets
}

/** Набори прямих союзників з найбільшою сумою ЦС і ця сума */
function leaders(map: GameMap, { owners, alliances }: Pick<GameState, 'owners' | 'alliances'>, alive: PowerId[]): { best: number; top: PowerId[][] } {
  const own = new Map(alive.map((p) => [p, scCount(map, owners, p)]))
  const sum = (g: PowerId[]) => g.reduce((n, p) => n + own.get(p)!, 0)
  const sets = alliedSets(alive, alliances)
  const best = Math.max(...sets.map(sum))
  return { best, top: sets.filter((g) => sum(g) === best) }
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
  if (state.victoryMode === 'last') return alliedSets(alive, state.alliances)[0]!.length === alive.length ? alive : []
  const total = Object.values(map.provinces).filter((p) => p.supplyCenter).length
  const { best, top } = leaders(map, state, alive)
  return best * 2 > total && top.length === 1 ? top[0]! : []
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
  const { top } = leaders(map, state, alive)
  return top.length === 1 ? { winners: top[0]!, drawn: false } : { winners: alive.filter((p) => top.some((g) => g.includes(p))), drawn: true }
}
