import type { GameMap, GameState, Order, PowerId } from '../../core'
import { createGame, provOf } from '../../core'

/** Навчання йде на карті Європи за Велику Британію: в неї є і армія, і флоти, тож можливий конвой */
export const TUTORIAL_MAP = 'europe'
export const TUTORIAL_POWER: PowerId = 'GBR'
/** Ірландія: порожня прибережна провінція, куди армію з Мідлендса перевозить флот із Ірландського моря */
export const TUTORIAL_LANDING = 'dublin'
/** Скільки перших ходів боти не нападають на британців, щоб накази навчання не ламалися */
export const CALM_TURNS = 2

const ARMY_AT = 'midlands'
const PORT_FLEET_AT = 'liverpool/wc'
const SEA_FLEET_AT = 'irish_sea'

/**
 * Стартова позиція навчання: звичайна гра, у якій лише Британія трохи змінена.
 * - Три юніти замість чотирьох: армія в Мідлендсі, флот у Ліверпулі й флот в Ірландському морі
 *   (стартовий лондонський флот переставлено в море поруч з армією, едінбурзький прибрано). Тоді конвой
 *   готовий з першого ходу, а в першому ФОРМІ є куди й чого будувати: ліміт 4, юнітів 3, вільні рідні ТЦК є.
 * - Ірландія нейтральна, тож після конвою на ній видно ПОФАРБУВАННЯ.
 * Інші держави стоять як на звичайному старті.
 */
export function tutorialStart(map: GameMap): GameState {
  const startUnits = map.startUnits
    .filter((u) => !(u.owner === TUTORIAL_POWER && u.type === 'fleet' && provOf(u.at) === 'edinburgh'))
    .map((u) => (u.owner === TUTORIAL_POWER && u.type === 'fleet' && u.at === 'london' ? { ...u, at: SEA_FLEET_AT } : u))
  const state = createGame({ ...map, startUnits })
  return { ...state, owners: { ...state.owners, [TUTORIAL_LANDING]: null } }
}

/** Чи підходить карта для навчання (власні карти й демо ні) */
export const tutorialFits = (map: GameMap): boolean =>
  map.powers.includes(TUTORIAL_POWER) && !!map.provinces[TUTORIAL_LANDING] && ARMY_AT in map.provinces && PORT_FLEET_AT in map.fleetAdj && SEA_FLEET_AT in map.fleetAdj

/**
 * Накази ботів у перші ходи навчання без нападів на британські юніти й провінції (і на посадочну провінцію конвою):
 * такі муви й переміщення стають «стоїть». Далі боти грають як завжди.
 */
export function calmBotOrders(state: GameState, human: PowerId, orders: Order[]): Order[] {
  if (state.turn > CALM_TURNS) return orders
  const protectedProvinces = new Set([TUTORIAL_LANDING, ...state.units.filter((u) => u.owner === human).map((u) => provOf(u.at))])
  for (const [id, owner] of Object.entries(state.owners)) if (owner === human) protectedProvinces.add(id)
  const own = new Set(state.units.filter((u) => u.owner === human).map((u) => u.id))
  return orders.map((o) =>
    !own.has(o.unit) && (o.type === 'move' || o.type === 'relocate') && protectedProvinces.has(provOf(o.to)) ? { type: 'hold', unit: o.unit } : o
  )
}
