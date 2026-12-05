import type { GameMap, Node, ProvinceId, UnitType } from '../core'
import { provOf } from '../core'

/**
 * Відстань (у кроках) від кожного вузла до найближчої з провінцій-цілей для юніта цього типу.
 * Вузла немає в результаті, якщо цілі недосяжні (напр. армія на острові).
 */
export function distanceToProvinces(map: GameMap, type: UnitType, targets: ReadonlySet<ProvinceId>): Map<Node, number> {
  const adj = type === 'army' ? map.armyAdj : map.fleetAdj
  const dist = new Map<Node, number>()
  const queue: Node[] = []
  for (const n of Object.keys(adj)) {
    if (targets.has(provOf(n))) {
      dist.set(n, 0)
      queue.push(n)
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i] as Node
    const d = dist.get(n) as number
    for (const m of adj[n] ?? []) {
      if (dist.has(m)) continue
      dist.set(m, d + 1)
      queue.push(m)
    }
  }
  return dist
}
