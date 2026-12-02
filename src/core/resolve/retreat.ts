import type { GameMap, Node, PendingRetreat, Unit } from '../types'
import { neighborNodes, provOf } from '../map'

export interface RetreatChoice {
  unit: string
  to: Node
}

/** Куди може відступити юніт: сусідній вільний вузол, не провінція, звідки прийшла атака */
export function retreatOptions(map: GameMap, units: Unit[], r: PendingRetreat): Node[] {
  const busy = new Set(units.map((u) => provOf(u.at)))
  return neighborNodes(map, r.unit).filter((n) => provOf(n) !== r.attackFrom && !busy.has(provOf(n)))
}

export type Rng = () => number

/**
 * Відступ. Немає вибору чи він неправильний: юніт знищується.
 * Двоє в одній провінції: якщо обидва однієї держави, знищується один (випадковий), якщо різних, то обидва.
 */
export function resolveRetreats(
  map: GameMap,
  units: Unit[],
  retreats: PendingRetreat[],
  choices: RetreatChoice[],
  rng: Rng = Math.random
): Unit[] {
  const groups = new Map<string, Unit[]>()
  for (const r of retreats) {
    const c = choices.find((x) => x.unit === r.unit.id)
    if (!c || !retreatOptions(map, units, r).includes(c.to)) continue
    const list = groups.get(provOf(c.to)) ?? []
    list.push({ ...r.unit, at: c.to })
    groups.set(provOf(c.to), list)
  }
  const placed: Unit[] = []
  for (const list of groups.values()) {
    const sameOwner = list.every((u) => u.owner === list[0]?.owner)
    if (list.length === 1) placed.push(list[0] as Unit)
    else if (sameOwner) placed.push(list[Math.floor(rng() * list.length)] as Unit)
  }
  return [...units, ...placed]
}
