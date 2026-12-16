import type { GameMap, GameState, Node, Order, PowerId, ProvinceId, SummaryEvent, Unit } from '../core'
import { eventProvinces, provOf } from '../core'

/** Ефект юніта на кінці перегляду: удар (наказ не вдався), зникнення, вибивання (удар і зникнення) або поява */
export type UnitFx = 'shake' | 'fade' | 'dislodged' | 'pop'

/** Що показати на карті для однієї події підсумку: дошка до розрахунку, після нього й стрілки між ними */
export interface EventStage {
  /** Провінції події: карта центрується на них */
  provinces: ProvinceId[]
  /** Дошка до події: змінено лише те, що стосується події, решта як у поточному стані */
  start: GameState
  /** Дошка після події: юніти плавно переходять із `start` (CSS-перехід за id юніта) */
  end: GameState
  /** Стрілки на початку: власні накази глядача й проста стежка руху. Чужих наказів тут нема */
  arrows: Order[]
  /** Ефекти юнітів на `end` (юніти, що зникають, лишаються в `end`, щоб згаснути) */
  fx: Record<string, UnitFx>
}

const unitOf = (e: SummaryEvent, at: Node): Unit | null =>
  e.unit && e.power ? { id: e.unit.id, owner: e.power, type: e.unit.type, name: e.unit.name, at } : null

const place = (units: Unit[], unit: Unit | null): Unit[] => (unit ? [...units.filter((u) => u.id !== unit.id), unit] : units)
const drop = (units: Unit[], id: string | undefined): Unit[] => units.filter((u) => u.id !== id)

/** Власні накази, що стосуються юнітів події: наказ самого юніта, підтримка й конвой навколо нього. Hold стрілки не має */
function relatedOrders(own: Order[], ids: Set<string>, present: Set<string>): Order[] {
  return own.filter((o) => {
    if (o.type === 'hold' || !present.has(o.unit)) return false
    if (ids.has(o.unit)) return true
    if (o.type === 'supportMove' || o.type === 'supportHold') return ids.has(o.target)
    return o.type === 'convoy' && ids.has(o.army)
  })
}

/** Стрілки: власні накази, де вони є, для решти юнітів проста стежка руху з різниці дощок (її видно всім) */
function arrowsFor(own: Order[], plain: [string, ProvinceId][], present: Set<string>): Order[] {
  const ids = new Set(plain.map(([id]) => id))
  const given = relatedOrders(own, ids, present)
  const hasMove = new Set(given.filter((o) => o.type === 'move' || o.type === 'relocate').map((o) => o.unit))
  return [...given, ...plain.filter(([id]) => !hasMove.has(id)).map(([unit, to]): Order => ({ type: 'move', unit, to }))]
}

/**
 * Показ однієї події на карті (клік по рядку підсумку). `base` це дошка до розрахунку (першої фази підсумку),
 * `now` поточна. Дві дошки відрізняються лише тим, що стосується події, решта юнітів стоїть однаково, тому на карті
 * рухається тільки вона. `ownOrders`: накази глядача (у грі на одному ПК усі); чужі накази сюди не передають,
 * для чужих юнітів малюється лише рух. Події без провінцій (союзи, вибування, перемога) на карті не показуються.
 */
export function eventStage(map: GameMap, base: GameState | null, now: GameState, e: SummaryEvent, ownOrders: Order[]): EventStage | null {
  const provinces = eventProvinces(e)
  if (provinces.length === 0) return null
  const still = (units: Unit[]): GameState => ({ ...now, units })
  const same = (units: Unit[], plain: [string, ProvinceId][], fx: Record<string, UnitFx>, startUnits = units): EventStage => ({
    provinces,
    start: still(startUnits),
    end: still(units),
    arrows: arrowsFor(ownOrders, plain, new Set(startUnits.map((u) => u.id))),
    fx
  })
  const id = e.unit?.id
  switch (e.kind) {
    case 'move':
    case 'retreat': {
      const from = unitOf(e, e.from ?? '')
      const to = unitOf(e, e.to ?? '')
      if (!from || !to || !e.to) return null
      const plain: [string, ProvinceId][] = [[to.id, provOf(e.to)]]
      const startUnits = place(now.units, from)
      return { provinces, start: still(startUnits), end: still(place(now.units, to)), arrows: arrowsFor(ownOrders, plain, new Set(startUnits.map((u) => u.id))), fx: {} }
    }
    case 'failed': {
      const unit = unitOf(e, e.from ?? '')
      if (!unit || !id) return null
      const units = place(now.units, unit)
      return same(units, e.to ? [[id, provOf(e.to)]] : [], { [id]: 'shake' })
    }
    case 'dislodged': {
      const victim = unitOf(e, e.from ?? '')
      if (!victim || !e.from) return null
      // Нападник: інший юніт, що тепер стоїть у провінції вибитого. Його стартову позицію знає лише дошка до розрахунку
      const attacker = now.units.find((u) => u.id !== victim.id && provOf(u.at) === provOf(e.from!) && (!e.other || u.owner === e.other))
      const origin = attacker ? base?.units.find((u) => u.id === attacker.id) : undefined
      const endUnits = place(now.units, victim)
      const startUnits = origin && attacker ? place(endUnits, { ...attacker, at: origin.at }) : endUnits
      const plain: [string, ProvinceId][] = attacker && origin ? [[attacker.id, provOf(e.from)]] : []
      return { provinces, start: still(startUnits), end: still(endUnits), arrows: arrowsFor(ownOrders, plain, new Set(startUnits.map((u) => u.id))), fx: { [victim.id]: 'dislodged' } }
    }
    case 'destroyed':
    case 'disbanded': {
      const unit = unitOf(e, e.from ?? '')
      if (!unit) return null
      return same(place(now.units, unit), [], { [unit.id]: e.kind === 'destroyed' ? 'dislodged' : 'fade' })
    }
    case 'built': {
      const unit = unitOf(e, e.to ?? '')
      if (!unit) return null
      return { provinces, start: still(drop(now.units, unit.id)), end: still(place(now.units, unit)), arrows: [], fx: { [unit.id]: 'pop' } }
    }
    case 'captured':
    case 'painted': {
      const province = e.province
      if (!province) return null
      const was: PowerId | null = e.other ?? null
      return { provinces, start: { ...now, owners: { ...now.owners, [province]: was } }, end: now, arrows: [], fx: {} }
    }
    default:
      return null
  }
}

/** Чи є в події що показати на карті (рядок клікається) */
export const isReplayable = (e: SummaryEvent): boolean => eventProvinces(e).length > 0

/** Номери подій, які можна показати на карті, у порядку показу */
export const replayableIndices = (events: SummaryEvent[]): number[] => events.flatMap((e, i) => (isReplayable(e) ? [i] : []))

/** Наступна (`delta` = 1) чи попередня (-1) подія для показу на карті; за краєм списку нічого, тобто `null` */
export function stepEvent(events: SummaryEvent[], current: number, delta: 1 | -1): number | null {
  const all = replayableIndices(events)
  const at = all.indexOf(current)
  return at < 0 ? null : (all[at + delta] ?? null)
}
