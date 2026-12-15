import type { GameMap, Node, Order, ProvinceId, Unit } from '../types'
import { neighborProvinces, provOf } from '../map'
import { isConvoyMove, validateOrder } from '../validate'

type MoveOrder = Extract<Order, { type: 'move' | 'relocate' }>
type SupportMove = Extract<Order, { type: 'supportMove' }>
type SupportHold = Extract<Order, { type: 'supportHold' }>

export interface Dislodged {
  unit: Unit
  attackFrom: ProvinceId
}

export interface UnitReport {
  order: Order
  /** Наказ невалідний, тому виконано Hold */
  invalid: boolean
  /** Юніт атакований, тому його наказ збито */
  cut: boolean
  /** Для мува: чи юніт змінив місце */
  moved: boolean
  dislodged: boolean
}

export interface MoveResult {
  units: Unit[]
  dislodged: Dislodged[]
  report: Record<string, UnitReport>
}

interface Attempt {
  unit: Unit
  order: MoveOrder
  convoyed: boolean
}

/**
 * Розрахунок фази ХІД (правила в CLAUDE.md, розділ 2.5).
 * Порядок: збивання наказів атакою, сила сапмувів і сапхолдів, успіх мувів, вибивання.
 */
export function resolveMoves(
  map: GameMap,
  units: Unit[],
  rawOrders: Order[],
  friends: (a: string, b: string) => boolean = (a, b) => a === b
): MoveResult {
  const byId = new Map(units.map((u) => [u.id, u]))
  // У провінції може стояти по одному юніту від кожної з союзних держав (спільна провінція)
  const occupants = new Map<ProvinceId, Unit[]>()
  for (const u of units) occupants.set(provOf(u.at), [...(occupants.get(provOf(u.at)) ?? []), u])
  // Цілі атаки: власний юніт або чужий не союзний. Вхід до союзника атакою не є.
  const targetsOf = (a: Attempt): Unit[] =>
    (occupants.get(provOf(a.order.to)) ?? []).filter((o) => o.id !== a.unit.id && (o.owner === a.unit.owner || !friends(a.unit.owner, o.owner)))
  const orders = new Map<string, Order>(units.map((u) => [u.id, { type: 'hold', unit: u.id }]))
  const invalid = new Set<string>()
  for (const o of rawOrders) {
    const u = byId.get(o.unit)
    if (!u) continue
    if (validateOrder(map, u, o, byId, friends)) invalid.add(u.id)
    else {
      orders.set(u.id, o)
      invalid.delete(u.id)
    }
  }
  const declared = (id: string): Order => orders.get(id) as Order

  // Конвой існує, якщо є ланцюг незбитих флотів із наказом конвоювати саме цю армію в ту саму провінцію
  const hasConvoyPath = (army: Unit, to: ProvinceId, cut: Set<string>): boolean => {
    const fleets = units.filter((f) => {
      const o = declared(f.id)
      return o.type === 'convoy' && o.army === army.id && o.to === to && !cut.has(f.id) && !invalid.has(f.id)
    })
    const near = (f: Unit, p: ProvinceId) => neighborProvinces(map, f).includes(p)
    const queue = fleets.filter((f) => near(f, provOf(army.at)))
    const seen = new Set(queue.map((f) => f.id))
    while (queue.length) {
      const f = queue.shift() as Unit
      if (near(f, to)) return true
      for (const g of fleets) {
        if (!seen.has(g.id) && near(f, provOf(g.at))) {
          seen.add(g.id)
          queue.push(g)
        }
      }
    }
    return false
  }

  const attemptsFor = (cut: Set<string>): Attempt[] => {
    const res: Attempt[] = []
    for (const u of units) {
      const o = declared(u.id)
      if ((o.type !== 'move' && o.type !== 'relocate') || invalid.has(u.id)) continue
      const convoyed = isConvoyMove(map, u, o)
      if (convoyed && !hasConvoyPath(u, provOf(o.to), cut)) continue
      res.push({ unit: u, order: o, convoyed })
    }
    return res
  }

  // Переміщення ніколи не атакує (рішення власника 2026-12-15): нікого не збиває, не вибиває й не блокує чужий вхід
  const isRelocate = (a: Attempt): boolean => a.order.type === 'relocate'

  // Зустрічна атака буває лише між двома мувами
  const headToHead = (a: Attempt, b: Attempt): boolean =>
    !isRelocate(a) && !isRelocate(b) && !a.convoyed && !b.convoyed && provOf(a.order.to) === provOf(b.unit.at) && provOf(b.order.to) === provOf(a.unit.at)

  // Наказ збивається, якщо на провінцію юніта був мув (навіть невдалий), крім зустрічної атаки.
  // Залежність лише через конвой, тому повторюємо до стабільності.
  const computeCuts = (attempts: Attempt[]): Set<string> => {
    const cut = new Set<string>()
    for (const a of attempts) {
      if (isRelocate(a)) continue
      for (const occ of targetsOf(a)) {
        const b = attempts.find((x) => x.unit.id === occ.id)
        if (b && headToHead(a, b)) continue
        cut.add(occ.id)
      }
    }
    return cut
  }
  let cut = new Set<string>()
  for (let i = 0; i < 10; i++) {
    const next = computeCuts(attemptsFor(cut))
    if (next.size === cut.size && [...next].every((id) => cut.has(id))) break
    cut = next
  }

  // Дійсні мувы: збиті юніти нікуди не йдуть
  const moves = attemptsFor(cut).filter((a) => !cut.has(a.unit.id))
  const moveOf = (id: string) => moves.find((m) => m.unit.id === id)

  const supportsFor = (a: Attempt): number => {
    let n = 1
    for (const s of units) {
      const o = declared(s.id)
      if (o.type !== 'supportMove' || invalid.has(s.id) || cut.has(s.id)) continue
      const so = o as SupportMove
      // Підтримка діє на мув чи переміщення підтримуваного, у провінцію, з якою межує підтримуючий
      if (so.target === a.unit.id && (a.order.type === 'move' || a.order.type === 'relocate') && neighborProvinces(map, s).includes(provOf(a.order.to))) n++
    }
    return n
  }
  const defenceOf = (target: Unit): number => {
    let n = 1
    for (const s of units) {
      const o = declared(s.id)
      if (o.type !== 'supportHold' || invalid.has(s.id) || cut.has(s.id)) continue
      const so = o as SupportHold
      if (so.target === target.id && declared(target.id).type !== 'move' && declared(target.id).type !== 'relocate') n++
    }
    return n
  }

  const attack = new Map(moves.map((m) => [m.unit.id, supportsFor(m)]))
  const strength = (m: Attempt) => attack.get(m.unit.id) as number

  const partnerOf = (m: Attempt): Attempt | undefined => {
    for (const occ of targetsOf(m)) {
      const b = moveOf(occ.id)
      if (b && headToHead(m, b)) return b
    }
    return undefined
  }
  // Сила, з якою юніт блокує чужий вхід. Програш зустрічної атаки блокувати не дає.
  const prevent = (r: Attempt): number => {
    if (isRelocate(r)) return 0
    const p = partnerOf(r)
    return p && strength(r) < strength(p) ? 0 : strength(r)
  }

  const memo = new Map<string, boolean>()
  const resolving = new Set<string>()
  /**
   * Переміщення заходить, лише якщо туди більше ніхто не йде і кожен свій юніт у цілі сам звідти йде (ланцюг).
   * Юніт, що стоїть, чи чужий не союзний юніт у цілі: переміщення не відбувається, юніт стоїть.
   */
  const relocates = (m: Attempt): boolean => {
    const target = provOf(m.order.to)
    if (moves.some((r) => r !== m && provOf(r.order.to) === target)) return false
    return targetsOf(m).every((occ) => {
      const om = moveOf(occ.id)
      return occ.owner === m.unit.owner && !!om && succeeds(om)
    })
  }
  const succeeds = (m: Attempt): boolean => {
    const id = m.unit.id
    if (memo.has(id)) return memo.get(id) as boolean
    if (resolving.has(id)) return true // коло ланцюга: усі разом рухаються
    resolving.add(id)
    if (isRelocate(m)) {
      const ok = relocates(m)
      resolving.delete(id)
      memo.set(id, ok)
      return ok
    }
    let ok = true
    const target = provOf(m.order.to)
    for (const r of moves) {
      if (r !== m && provOf(r.order.to) === target && strength(m) <= prevent(r)) ok = false
    }
    const partner = partnerOf(m)
    for (const occ of ok ? targetsOf(m) : []) {
      const om = moveOf(occ.id)
      if (partner && om === partner) ok = ok && strength(m) > strength(partner)
      else if (om) ok = ok && succeeds(om) // ланцюг: заходимо, лише якщо юніт попереду справді пішов, інакше все позаду анулюється
      else ok = ok && strength(m) > defenceOf(occ)
    }
    resolving.delete(id)
    memo.set(id, ok)
    return ok
  }

  const movedTo = new Map<string, Node>()
  for (const m of moves) if (succeeds(m)) movedTo.set(m.unit.id, m.order.to)

  const dislodged: Dislodged[] = []
  for (const m of moves) {
    if (!movedTo.has(m.unit.id)) continue
    for (const occ of targetsOf(m)) {
      if (!movedTo.has(occ.id)) dislodged.push({ unit: occ, attackFrom: provOf(m.unit.at) })
    }
  }
  const out = new Set(dislodged.map((d) => d.unit.id))
  const newUnits = units.filter((u) => !out.has(u.id)).map((u) => (movedTo.has(u.id) ? { ...u, at: movedTo.get(u.id) as Node } : u))

  const report: Record<string, UnitReport> = {}
  for (const u of units) {
    report[u.id] = {
      order: declared(u.id),
      invalid: invalid.has(u.id),
      cut: cut.has(u.id),
      moved: movedTo.has(u.id),
      dislodged: out.has(u.id)
    }
  }
  return { units: newUnits, dislodged, report }
}

