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

/**
 * Відступ. Якщо вибору немає, він неправильний або двоє йдуть в одну провінцію, юніти знищуються.
 */
export function resolveRetreats(map: GameMap, units: Unit[], retreats: PendingRetreat[], choices: RetreatChoice[]): Unit[] {
  const picked = new Map<string, Node>()
  for (const r of retreats) {
    const c = choices.find((x) => x.unit === r.unit.id)
    if (c && retreatOptions(map, units, r).includes(c.to)) picked.set(r.unit.id, c.to)
  }
  const count = new Map<string, number>()
  for (const to of picked.values()) count.set(provOf(to), (count.get(provOf(to)) ?? 0) + 1)
  const placed: Unit[] = []
  for (const r of retreats) {
    const to = picked.get(r.unit.id)
    if (to && count.get(provOf(to)) === 1) placed.push({ ...r.unit, at: to })
  }
  return [...units, ...placed]
}
