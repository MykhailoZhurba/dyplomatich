import type { GameMap, Node, PendingRetreat, Unit } from '../types'
import { neighborNodes, provOf } from '../map'

export interface RetreatChoice {
  unit: string
  to: Node
}

type Friends = (a: string, b: string) => boolean

/** Куди може відступити юніт: сусідній вузол без власного чи ворожого юніта (союзник не заважає), не провінція, звідки прийшла атака */
export function retreatOptions(map: GameMap, units: Unit[], r: PendingRetreat, friends: Friends = () => false): Node[] {
  const busy = new Set(units.filter((u) => u.owner === r.unit.owner || !friends(r.unit.owner, u.owner)).map((u) => provOf(u.at)))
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
  rng: Rng = Math.random,
  friends: Friends = () => false
): Unit[] {
  const groups = new Map<string, Unit[]>()
  for (const r of retreats) {
    const c = choices.find((x) => x.unit === r.unit.id)
    if (!c || !retreatOptions(map, units, r, friends).includes(c.to)) continue
    const list = groups.get(provOf(c.to)) ?? []
    list.push({ ...r.unit, at: c.to })
    groups.set(provOf(c.to), list)
  }
  const placed: Unit[] = []
  for (const list of groups.values()) {
    const owners = [...new Set(list.map((u) => u.owner))]
    const allFriends = owners.every((a) => owners.every((b) => a === b || friends(a, b)))
    if (!allFriends) continue // різні ворожі держави: знищуються всі
    // по одному юніту від кожної держави; зайві однієї держави: лишається випадковий
    for (const o of owners) {
      const own = list.filter((u) => u.owner === o)
      placed.push(own[Math.floor(rng() * own.length)] as Unit)
    }
  }
  return [...units, ...placed]
}
