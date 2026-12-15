import { provOf, type GameMap, type GameState, type Node, type Order, type Unit, type UnitType } from '../../core'
import { resolveMoves } from '../../core/resolve/move'
import { resolveRetreats } from '../../core/resolve/retreat'
import type { MapView } from '../../shared/maps'

/**
 * Приклади ходів для інструкції. Кожен приклад це справжня ситуація на карті «Європа»:
 * юніти, накази і (за потреби) вибір відступу. Результат рахує сам рушій, тож картинка
 * в інструкції завжди збігається з тим, як гра порахує хід. Тест перевіряє `expect`.
 */
export interface MoveExample {
  id: string
  /** [id, держава, тип, провінція] */
  units: [string, string, UnitType, Node][]
  orders: Order[]
  /** Куди відступає вибитий юніт */
  retreats?: { unit: string; to: Node }[]
  /** Де має стояти кожен юніт після ходу (null: знищений) */
  expect: Record<string, Node | null>
}

const mv = (unit: string, to: Node): Order => ({ type: 'move', unit, to })
const rl = (unit: string, to: Node): Order => ({ type: 'relocate', unit, to })
const sm = (unit: string, target: string): Order => ({ type: 'supportMove', unit, target })
const sh = (unit: string, target: string): Order => ({ type: 'supportHold', unit, target })

/** Типова оборона Бургундії від Баварії з підтримкою з Рейнланду */
const BATTLE: MoveExample['units'] = [
  ['f1', 'FRA', 'army', 'burgundy'],
  ['g1', 'GER', 'army', 'munich'],
  ['g2', 'GER', 'army', 'rhineland']
]

export const EXAMPLES: MoveExample[] = [
  {
    id: 'move',
    units: [['f1', 'FRA', 'army', 'paris']],
    orders: [mv('f1', 'burgundy')],
    expect: { f1: 'burgundy' }
  },
  {
    id: 'bounce',
    units: [['f1', 'FRA', 'army', 'paris'], ['g1', 'GER', 'army', 'munich']],
    orders: [mv('f1', 'burgundy'), mv('g1', 'burgundy')],
    expect: { f1: 'paris', g1: 'munich' }
  },
  {
    id: 'support',
    units: BATTLE,
    orders: [mv('g1', 'burgundy'), sm('g2', 'g1')],
    retreats: [{ unit: 'f1', to: 'picardy' }],
    expect: { f1: 'picardy', g1: 'burgundy', g2: 'rhineland' }
  },
  {
    id: 'hold',
    units: [...BATTLE, ['f2', 'FRA', 'army', 'paris']],
    orders: [mv('g1', 'burgundy'), sm('g2', 'g1'), sh('f2', 'f1')],
    expect: { f1: 'burgundy', f2: 'paris', g1: 'munich', g2: 'rhineland' }
  },
  {
    id: 'cut',
    units: [...BATTLE, ['f2', 'FRA', 'army', 'brussels']],
    orders: [mv('g1', 'burgundy'), sm('g2', 'g1'), mv('f2', 'rhineland')],
    expect: { f1: 'burgundy', f2: 'brussels', g1: 'munich', g2: 'rhineland' }
  },
  {
    id: 'headOn',
    units: BATTLE,
    orders: [mv('g1', 'burgundy'), sm('g2', 'g1'), mv('f1', 'munich')],
    retreats: [{ unit: 'f1', to: 'paris' }],
    expect: { f1: 'paris', g1: 'burgundy', g2: 'rhineland' }
  },
  {
    id: 'chain',
    units: [['f1', 'FRA', 'army', 'paris'], ['f2', 'FRA', 'army', 'bretagne']],
    orders: [rl('f1', 'burgundy'), rl('f2', 'paris')],
    expect: { f1: 'burgundy', f2: 'paris' }
  },
  {
    id: 'ownAttack',
    units: [['f1', 'FRA', 'army', 'paris'], ['f2', 'FRA', 'army', 'bretagne']],
    orders: [rl('f1', 'burgundy'), mv('f2', 'paris')],
    expect: { f1: 'paris', f2: 'bretagne' }
  },
  {
    id: 'chainStop',
    units: [['f1', 'FRA', 'army', 'paris'], ['f2', 'FRA', 'army', 'bretagne'], ['g1', 'GER', 'army', 'munich']],
    orders: [rl('f1', 'burgundy'), rl('f2', 'paris'), mv('g1', 'burgundy')],
    expect: { f1: 'paris', f2: 'bretagne', g1: 'burgundy' }
  },
  {
    id: 'convoy',
    units: [['b1', 'GBR', 'army', 'london'], ['b2', 'GBR', 'fleet', 'channel']],
    orders: [mv('b1', 'bretagne'), { type: 'convoy', unit: 'b2', army: 'b1', to: 'bretagne' }],
    expect: { b1: 'bretagne', b2: 'channel' }
  },
  {
    id: 'convoyCut',
    units: [['b1', 'GBR', 'army', 'london'], ['b2', 'GBR', 'fleet', 'channel'], ['f1', 'FRA', 'fleet', 'picardy']],
    orders: [mv('b1', 'bretagne'), { type: 'convoy', unit: 'b2', army: 'b1', to: 'bretagne' }, mv('f1', 'channel')],
    expect: { b1: 'london', b2: 'channel', f1: 'picardy' }
  }
]

export const exampleUnits = (ex: MoveExample): Unit[] =>
  ex.units.map(([id, owner, type, at]) => ({ id, owner, type, at, name: '' }))

/** Розрахунок прикладу рушієм: юніти після ХОДУ і відступу */
export function resolveExample(map: GameMap, ex: MoveExample) {
  const result = resolveMoves(map, exampleUnits(ex), ex.orders)
  const pending = result.dislodged.map((d) => ({ unit: d.unit, attackFrom: d.attackFrom }))
  const units = resolveRetreats(map, result.units, pending, ex.retreats ?? [], () => 0)
  return { units, report: result.report }
}

/** Стан для малювання: справжні власники провінцій на старті й задані юніти */
export const exampleState = (base: GameState, units: Unit[]): GameState => ({ ...base, units })

/** Ділянка карти навколо провінцій прикладу, зі співвідношенням сторін 4:3 */
export function exampleBox(view: MapView, ex: MoveExample) {
  const ids = new Set<string>()
  for (const [, , , at] of ex.units) ids.add(provOf(at))
  for (const o of ex.orders) if (o.type === 'move' || o.type === 'relocate') ids.add(provOf(o.to))
  for (const r of ex.retreats ?? []) ids.add(provOf(r.to))
  const pts = [...ids].map((id) => view.geometry[id]?.unit).filter((p): p is [number, number] => !!p)
  const pad = 110
  let x0 = Math.min(...pts.map((p) => p[0])) - pad
  let x1 = Math.max(...pts.map((p) => p[0])) + pad
  let y0 = Math.min(...pts.map((p) => p[1])) - pad
  let y1 = Math.max(...pts.map((p) => p[1])) + pad
  const ratio = 4 / 3
  if ((x1 - x0) / (y1 - y0) < ratio) {
    const extra = (y1 - y0) * ratio - (x1 - x0)
    x0 -= extra / 2
    x1 += extra / 2
  } else {
    const extra = (x1 - x0) / ratio - (y1 - y0)
    y0 -= extra / 2
    y1 += extra / 2
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
