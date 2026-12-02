import type { GameMap, GameState, PowerId } from '../types'

export function scCount(map: GameMap, owners: GameState['owners'], power: PowerId): number {
  return Object.values(map.provinces).filter((p) => p.supplyCenter && owners[p.id] === power).length
}

/** Групи живих держав, пов'язаних союзами (союзник союзника теж у групі) */
export function allianceGroups(map: GameMap, state: Pick<GameState, 'eliminated' | 'alliances'>): PowerId[][] {
  const alive = map.powers.filter((p) => !state.eliminated.includes(p))
  const seen = new Set<PowerId>()
  const groups: PowerId[][] = []
  for (const start of alive) {
    if (seen.has(start)) continue
    const group: PowerId[] = []
    const stack = [start]
    while (stack.length) {
      const p = stack.pop() as PowerId
      if (seen.has(p)) continue
      seen.add(p)
      group.push(p)
      for (const a of state.alliances) {
        const other = a.a === p ? a.b : a.b === p ? a.a : null
        if (other && alive.includes(other)) stack.push(other)
      }
    }
    groups.push(group)
  }
  return groups
}

/**
 * Переможці. Режими: група союзників тримає більше половини всіх ЦС, або лишилась одна група (чи одна держава).
 * Самотня держава це група з одного.
 */
export function findWinner(
  map: GameMap,
  state: Pick<GameState, 'owners' | 'eliminated' | 'victoryMode' | 'alliances'>
): PowerId[] {
  const groups = allianceGroups(map, state)
  if (state.victoryMode === 'last') return groups.length === 1 ? (groups[0] as PowerId[]) : []
  const total = Object.values(map.provinces).filter((p) => p.supplyCenter).length
  const sum = (g: PowerId[]) => g.reduce((n, p) => n + scCount(map, state.owners, p), 0)
  return groups.find((g) => sum(g) * 2 > total) ?? []
}
