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

  const rivalsOf = (m: Attempt): Attempt[] => moves.filter((r) => r !== m && provOf(r.order.to) === provOf(m.order.to))
  // Хто з цілі мува йде назустріч (решту там цей мув збив). Зі спільної провінції союзників їх буває кілька.
  const oncoming = (m: Attempt): Attempt[] => targetsOf(m).flatMap((occ) => moveOf(occ.id) ?? [])
  // Сила, з якою юніт блокує чужий вхід. Програш зустрічної атаки блокувати не дає.
  const prevent = (r: Attempt): number =>
    isRelocate(r) || oncoming(r).some((p) => strength(r) < strength(p)) ? 0 : strength(r)

  /** Мув заходить, якщо він строго сильніший за кожну іншу атаку туди і за кожен юніт у цілі: зустрічний міряється атакою, решта захистом */
  const enters = (m: Attempt): boolean =>
    rivalsOf(m).every((r) => strength(m) > prevent(r)) &&
    targetsOf(m).every((occ) => {
      const om = moveOf(occ.id)
      return strength(m) > (om ? strength(om) : defenceOf(occ))
    })

  const movedTo = new Map<string, Node>()
  // Мув від переміщень не залежить. Переміщенню треба, щоб туди більше ніхто не йшов.
  for (const m of moves) if (isRelocate(m) ? rivalsOf(m).length === 0 : enters(m)) movedTo.set(m.unit.id, m.order.to)

  // Ланцюг: переміщення відбувається, лише якщо з цілі пішли всі, а стояли там тільки свої й союзники. Хто не може зайти,
  // зупиняє того, хто за ним, тож повторюємо, доки є кого зупиняти. Замкнене коло не зупиняє ніхто, і воно рухається разом.
  const isStuck = (m: Attempt): boolean =>
    (occupants.get(provOf(m.order.to)) ?? []).some((occ) => !friends(m.unit.owner, occ.owner) || !movedTo.has(occ.id))
  let stuck: Attempt[]
  do {
    stuck = moves.filter((m) => isRelocate(m) && movedTo.has(m.unit.id) && isStuck(m))
    for (const m of stuck) movedTo.delete(m.unit.id)
  } while (stuck.length)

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

