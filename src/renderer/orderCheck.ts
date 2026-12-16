import type { GameMap, GameState, Order, PowerId, Unit } from '../core'
import { buildSlots, formStatus, neighborProvinces, provOf, validateOrder } from '../core'
import { buildsFromDraft, type BuildDraft } from './orderDraft'

/** Вид попередження перед здачею; текст береться за ключем `check.<kind>` */
export type WarningKind =
  | 'noOrder'
  | 'invalid'
  | 'supportIdle'
  | 'supportFar'
  | 'supportHoldMoving'
  | 'convoyNoArmy'
  | 'attackOwn'
  | 'relocateBlocked'
  | 'relocateContested'
  | 'formBuild'
  | 'formExcess'

export interface OrderWarning {
  kind: WarningKind
  /** Юніт, якого стосується (його вибирає клік по рядку) */
  unit?: string
  /** Інший юніт, про якого йдеться */
  other?: string
  /** Вузол чи провінція, про яку йдеться */
  at?: string
  /** Кількість (ФОРМ) */
  n?: number
  /** Чому наказ неможливий (повідомлення рушія) */
  reason?: string
}

const isMove = (o: Order): boolean => o.type === 'move' || o.type === 'relocate'

/**
 * Перед здачею: що в наказах гравця піде не так, як він, мабуть, хотів.
 * Дивиться лише на те, що гравець знає сам: свої накази й видимі юніти. Чужих наказів не знає,
 * тому підтримку чи переміщення, що залежать від чужого юніта, не оцінює.
 */
export function checkOrders(
  map: GameMap,
  state: GameState,
  power: PowerId,
  drafts: Record<string, Order>,
  friends: (a: string, b: string) => boolean = (a, b) => a === b
): OrderWarning[] {
  const units = new Map(state.units.map((u) => [u.id, u]))
  // Те, що рушій справді виконає: невалідний наказ це Hold
  const effective = (u: Unit): Order => {
    const o = drafts[u.id]
    return o && !validateOrder(map, u, o, units, friends) ? o : { type: 'hold', unit: u.id }
  }
  const out: OrderWarning[] = []
  for (const u of state.units) {
    if (u.owner !== power) continue
    const order = drafts[u.id]
    if (!order) {
      out.push({ kind: 'noOrder', unit: u.id })
      continue
    }
    const reason = validateOrder(map, u, order, units, friends)
    if (reason) {
      out.push({ kind: 'invalid', unit: u.id, reason })
      continue
    }
    out.push(...checkOne(map, state, power, u, order, effective, units, friends))
  }
  return out
}

function checkOne(
  map: GameMap,
  state: GameState,
  power: PowerId,
  u: Unit,
  order: Order,
  effective: (u: Unit) => Order,
  units: Map<string, Unit>,
  friends: (a: string, b: string) => boolean
): OrderWarning[] {
  const own = (id: string): Unit | undefined => {
    const x = units.get(id)
    return x && x.owner === power ? x : undefined
  }
  switch (order.type) {
    case 'supportMove': {
      const target = own(order.target)
      if (!target) return []
      const to = effective(target)
      if (to.type !== 'move') return [{ kind: 'supportIdle', unit: u.id, other: target.id }]
      if (!neighborProvinces(map, u).includes(provOf(to.to))) return [{ kind: 'supportFar', unit: u.id, other: target.id, at: to.to }]
      return []
    }
    case 'supportHold': {
      const target = own(order.target)
      return target && isMove(effective(target)) ? [{ kind: 'supportHoldMoving', unit: u.id, other: target.id }] : []
    }
    case 'convoy': {
      const army = own(order.army)
      if (!army) return []
      const to = effective(army)
      return to.type === 'move' && provOf(to.to) === order.to ? [] : [{ kind: 'convoyNoArmy', unit: u.id, other: army.id, at: order.to }]
    }
    case 'move': {
      const at = provOf(order.to)
      const stays = state.units.find((x) => x.id !== u.id && x.owner === power && provOf(x.at) === at && !isMove(effective(x)))
      return stays ? [{ kind: 'attackOwn', unit: u.id, other: stays.id, at: order.to }] : []
    }
    case 'relocate':
      return checkRelocate(state, power, u, order.to, effective, friends)
    default:
      return []
  }
}

/** Переміщення не відбудеться, коли в цілі лишається свій чи чужий не союзний юніт або туди йде ще хтось свій */
function checkRelocate(state: GameState, power: PowerId, u: Unit, to: string, effective: (u: Unit) => Order, friends: (a: string, b: string) => boolean): OrderWarning[] {
  const at = provOf(to)
  for (const x of state.units) {
    if (x.id === u.id) continue
    if (provOf(x.at) === at && !(x.owner === power && isMove(effective(x))) && (x.owner === power || !friends(power, x.owner))) {
      return [{ kind: 'relocateBlocked', unit: u.id, other: x.id, at: to }]
    }
    const o = x.owner === power ? effective(x) : null
    if (o && (o.type === 'move' || o.type === 'relocate') && provOf(o.to) === at) {
      return [{ kind: 'relocateContested', unit: u.id, other: x.id, at: to }]
    }
  }
  return []
}

/** ФОРМ: будівництво, яке ще можна зробити, але не обрано, і надлишок юнітів, який хтось прибере випадково */
export function checkForm(map: GameMap, state: GameState, power: PowerId, builds: BuildDraft, disbands: string[]): OrderWarning[] {
  const st = formStatus(state, power)
  const out: OrderWarning[] = []
  if (st.excess > 0) {
    const picked = new Set(disbands.filter((id) => state.units.some((u) => u.id === id && u.owner === power)))
    if (picked.size < st.excess) out.push({ kind: 'formExcess', n: st.excess - picked.size })
  }
  const slots = st.room > 0 ? buildSlots(map, state, power) : []
  if (slots.length > 0 && !buildsFromDraft(map, builds).some((b) => b.owner === power)) {
    out.push({ kind: 'formBuild', n: Math.min(st.room, slots.length) })
  }
  return out
}
