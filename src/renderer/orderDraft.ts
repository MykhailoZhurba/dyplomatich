import type { Build, GameMap, Node, Order, ProvinceId, Unit } from '../core'
import { buildChoices, isConvoyMove, neighborNodes, neighborProvinces, provOf } from '../core'
import { ORDER_TYPES } from './orderLook'

/**
 * Ланцюг своїх вільних флотів, яким армія може перепливти з `from` до `to` (найкоротший).
 * Вільний флот: без наказу чи з наказом Hold у чернетці.
 */
export function convoyChain(map: GameMap, army: Unit, to: ProvinceId, units: Unit[], drafts: Record<string, Order> = {}): Unit[] | null {
  const fleets = units.filter((u) => u.type === 'fleet' && u.owner === army.owner && (drafts[u.id]?.type ?? 'hold') === 'hold')
  const near = (f: Unit, p: ProvinceId) => neighborProvinces(map, f).includes(p)
  const prev = new Map<string, Unit | null>()
  const queue = fleets.filter((f) => near(f, provOf(army.at)))
  for (const f of queue) prev.set(f.id, null)
  while (queue.length) {
    const f = queue.shift() as Unit
    if (near(f, to)) {
      const chain: Unit[] = []
      for (let c: Unit | null | undefined = f; c; c = prev.get(c.id)) chain.unshift(c)
      return chain
    }
    for (const g of fleets) {
      if (!prev.has(g.id) && near(f, provOf(g.at))) {
        prev.set(g.id, f)
        queue.push(g)
      }
    }
  }
  return null
}

/** Куди може піти юніт: сусідні вузли, а прибережна армія ще й туди, куди її довезе ланцюг власних вільних флотів */
export function moveOptions(map: GameMap, unit: Unit, units: Unit[] = [], drafts: Record<string, Order> = {}): Node[] {
  // Мув на провінцію зі своїм юнітом був би атакою на себе: для руху крізь своїх є «Переміщення».
  // Союзні провінції лишаються: вхід до союзника дозволений (див. CLAUDE.md, 2.8)
  const ownProvinces = new Set(units.filter((u) => u.owner === unit.owner && u.id !== unit.id).map((u) => provOf(u.at)))
  const options = new Set(neighborNodes(map, unit).filter((n) => !ownProvinces.has(provOf(n))))
  if (unit.type === 'army' && map.provinces[provOf(unit.at)]?.type === 'coast') {
    for (const p of Object.values(map.provinces)) {
      if (p.type === 'coast' && p.id !== provOf(unit.at) && !ownProvinces.has(p.id) && convoyChain(map, unit, p.id, units, drafts)) options.add(p.id)
    }
  }
  return [...options]
}

/**
 * Куди можна переміститися без атаки: сусідня провінція порожня, у ній союзник (чи піде він сам, гравець не знає),
 * або всі свої юніти там самі йдуть геть (мув чи переміщення в чернетці). Інакше переміщення неможливе.
 */
export function relocateOptions(map: GameMap, unit: Unit, units: Unit[], drafts: Record<string, Order> = {}, friends: (a: string, b: string) => boolean = (a, b) => a === b): Node[] {
  const leaving = (u: Unit) => drafts[u.id]?.type === 'move' || drafts[u.id]?.type === 'relocate'
  const free = (n: Node) => units.every((u) => u.id === unit.id || provOf(u.at) !== provOf(n) || (u.owner === unit.owner ? leaving(u) : friends(unit.owner, u.owner)))
  return neighborNodes(map, unit).filter(free)
}

/** Сусідні вузли, де стоїть інший свій юніт: мув туди не пропонується (рушій вважав би його атакою на себе) */
export function ownNeighbors(map: GameMap, unit: Unit, units: Unit[]): Node[] {
  const own = new Set(units.filter((u) => u.owner === unit.owner && u.id !== unit.id).map((u) => provOf(u.at)))
  return neighborNodes(map, unit).filter((n) => own.has(provOf(n)))
}

/**
 * Що буде, якщо гравець спробує зайти у свою провінцію: 'relocate', якщо свій юніт звідти йде геть
 * (тоді можна Переміщенням), 'blocked', якщо стоїть, і null, якщо там нікого свого.
 */
export function moveIntoOwn(map: GameMap, unit: Unit, to: Node, units: Unit[], drafts: Record<string, Order> = {}, friends?: (a: string, b: string) => boolean): 'relocate' | 'blocked' | null {
  if (!ownNeighbors(map, unit, units).some((n) => provOf(n) === provOf(to))) return null
  return relocateOptions(map, unit, units, drafts, friends).some((n) => provOf(n) === provOf(to)) ? 'relocate' : 'blocked'
}

/** Клік по провінції зі своїм юнітом у режимі Мув: Переміщення (з поясненням) або лише підказка. Мув у свою провінцію не віддається ніколи */
export function pickOwnProvince(map: GameMap, unit: Unit, to: Node, units: Unit[], drafts: Record<string, Order> = {}, friends?: (a: string, b: string) => boolean): { order: Order | null; notice: 'order.ownReplaced' | 'order.ownBlocked' } | null {
  const kind = moveIntoOwn(map, unit, to, units, drafts, friends)
  if (!kind) return null
  return kind === 'relocate' ? { order: { type: 'relocate', unit: unit.id, to }, notice: 'order.ownReplaced' } : { order: null, notice: 'order.ownBlocked' }
}

/**
 * Додає накази Конвой для вільних флотів на шляху кожної армії, що йде морем.
 * Гравцю не треба віддавати їх вручну.
 */
export function withConvoys(map: GameMap, units: Unit[], orders: Order[]): Order[] {
  const drafts = Object.fromEntries(orders.map((o) => [o.unit, o]))
  const out = [...orders]
  const used = new Set<string>()
  for (const o of orders) {
    const army = units.find((u) => u.id === o.unit)
    if (!army || o.type !== 'move' || !isConvoyMove(map, army, o)) continue
    const free = Object.fromEntries(Object.entries(drafts).filter(([id]) => !used.has(id)))
    const chain = convoyChain(map, army, provOf(o.to), units.filter((u) => !used.has(u.id)), free)
    for (const f of chain ?? []) {
      used.add(f.id)
      out.push({ type: 'convoy', unit: f.id, army: army.id, to: provOf(o.to) })
    }
  }
  return out
}

/** Кого можна підтримати сапмувом: свої й союзні юніти (крім самого підтримуючого) */
export const supportableUnits = (units: Unit[], unit: Unit, friends: (a: string, b: string) => boolean): Unit[] =>
  units.filter((u) => u.id !== unit.id && (u.owner === unit.owner || friends(unit.owner, u.owner)))

/** Куди можна висадити армію конвоєм */
export const convoyDestinations = (map: GameMap): ProvinceId[] =>
  Object.values(map.provinces).filter((p) => p.type === 'coast').map((p) => p.id)

/** Чернетка будівництва: ключ `держава:провінція`, значення `army` або `fleet:<вузол>` (вузол — берег для флоту) */
export type BuildDraft = Record<string, string>

export const buildDraftKey = (owner: string, province: ProvinceId): string => `${owner}:${province}`
export const FLEET_PREFIX = 'fleet:'

/** Чернетка з уже здано́го ФОРМУ (повернення на сторінку, перепідключення) */
export const draftFromBuilds = (builds: Build[]): BuildDraft =>
  Object.fromEntries(builds.map((b) => [buildDraftKey(b.owner, provOf(b.at)), b.type === 'army' ? 'army' : `${FLEET_PREFIX}${b.at}`]))

/** Наказ ФОРМУ з чернетки: відкидає вибір, який у цій провінції недопустимий (те саме правило, що в рушія) */
export function buildsFromDraft(map: GameMap, draft: BuildDraft): Build[] {
  const out: Build[] = []
  for (const [key, value] of Object.entries(draft)) {
    const sep = key.indexOf(':')
    const owner = key.slice(0, sep)
    const province = key.slice(sep + 1)
    const choices = buildChoices(map, province)
    if (value === 'army' && choices.army) out.push({ owner, type: 'army', at: province })
    else if (value.startsWith(FLEET_PREFIX)) {
      const at = value.slice(FLEET_PREFIX.length)
      if (choices.fleet.includes(at)) out.push({ owner, type: 'fleet', at })
    }
  }
  return out
}

type Friends = (a: string, b: string) => boolean

/** Які типи наказу доступні юніту: без переміщення, якого нема куди зробити, і конвою не для флоту в морі */
export function orderKinds(map: GameMap, units: Unit[], unit: Unit, current: Order['type'], drafts: Record<string, Order> = {}, friends?: Friends): Order['type'][] {
  const canRelocate = relocateOptions(map, unit, units, drafts, friends).length > 0
  const canConvoy = unit.type === 'fleet' && map.provinces[provOf(unit.at)]?.type === 'water' && units.some((u) => u.id !== unit.id && u.type === 'army')
  return ORDER_TYPES.filter((k) => (k !== 'convoy' || current === 'convoy' || canConvoy) && (k !== 'relocate' || current === 'relocate' || canRelocate))
}

/** Наказ заданого типу з першими допустимими параметрами (для кнопок панелі й гарячих клавіш) */
export function defaultOrder(map: GameMap, units: Unit[], unit: Unit, kind: Order['type'], drafts: Record<string, Order> = {}, friends?: Friends): Order {
  const others = units.filter((u) => u.id !== unit.id)
  const first = (xs: string[]) => xs[0] ?? ''
  switch (kind) {
    case 'hold':
      return { type: 'hold', unit: unit.id }
    case 'move':
      return { type: 'move', unit: unit.id, to: first(moveOptions(map, unit, units, drafts)) }
    case 'relocate':
      return { type: 'relocate', unit: unit.id, to: first(relocateOptions(map, unit, units, drafts, friends)) }
    case 'supportMove':
      return { type: 'supportMove', unit: unit.id, target: '' }
    case 'supportHold':
      return { type: 'supportHold', unit: unit.id, target: first(others.map((u) => u.id)) }
    case 'convoy': {
      // Армія, яка вже йде через море за чернеткою, вигідніша за першу-ліпшу
      const armies = others.filter((u) => u.type === 'army')
      const sailing = armies.find((a) => {
        const o = drafts[a.id]
        return o?.type === 'move' && isConvoyMove(map, a, o)
      })
      const o = sailing ? drafts[sailing.id] : undefined
      return { type: 'convoy', unit: unit.id, army: sailing?.id ?? first(armies.map((u) => u.id)), to: o?.type === 'move' ? provOf(o.to) : first(convoyDestinations(map)) }
    }
  }
}
