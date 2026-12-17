import type { GameMap, GameState, PowerId, Province, ProvinceId, Unit } from '../core'
import { neighborProvinces, provOf } from '../core'
import { convoyChain } from './orderDraft'

/** Що показує підказка над провінцією */
export interface ProvinceInfo {
  province: Province
  owner?: PowerId
  /** Чий це рідний ТЦК (лише для ТЦК з початковим власником) */
  homeOf?: PowerId
  /** Юніти, що стоять у провінції (кілька, якщо союзники) */
  units: Unit[]
  /** Юніти будь-якої держави, що можуть увійти сюди цього ходу самі (суміжність армії чи флоту) */
  reach: Unit[]
  /** Армії, що дістануться сюди лише конвоєм свого ланцюга флотів */
  convoy: Unit[]
}

/** Хто що бачить: провінція видима, якщо юніти в ній можна показувати (для туману війни). Типово видно все */
export type Visibility = (province: ProvinceId) => boolean

const SEEN: Visibility = () => true

/**
 * Зведення про провінцію для підказки. «Дістануться» рахується лише у фазі ходу й лише з суміжності
 * (і з готового конвою для армій), без урахування наказів та конфліктів.
 * Юніти у провінціях, які не видно, не показуються.
 */
export function provinceInfo(map: GameMap, state: GameState, id: ProvinceId, visible: Visibility = SEEN): ProvinceInfo | null {
  const province = map.provinces[id]
  if (!province) return null
  const units = state.units.filter((u) => provOf(u.at) === id && visible(id))
  const moving = state.phase === 'move' && !state.winners.length && !province.impassable
  const seen = moving ? state.units.filter((u) => provOf(u.at) !== id && visible(provOf(u.at))) : []
  const reach = seen.filter((u) => neighborProvinces(map, u).includes(id))
  const convoy = province.type === 'coast'
    ? seen.filter((u) => u.type === 'army' && !reach.includes(u) && map.provinces[provOf(u.at)]?.type === 'coast' && convoyChain(map, u, id, state.units))
    : []
  return {
    province,
    ...(state.owners[id] ? { owner: state.owners[id] } : {}),
    ...(province.supplyCenter && province.initialOwner ? { homeOf: province.initialOwner } : {}),
    units,
    reach,
    convoy
  }
}

/** Чи фарбується ця провінція: суходіл чи узбережжя без ТЦК. Море й непрохідні не фарбуються */
const paintable = (p: Province): boolean => p.type !== 'water' && !p.supplyCenter && !p.impassable

/**
 * Чи стане провінція вашою після ПОФАРБУВАННЯ: ваш юніт стоїть у провінції без ТЦК,
 * а власник не ви й не ваш союзник. Тоді повертає true.
 */
export function willBecomeMine(map: GameMap, state: GameState, id: ProvinceId, me: PowerId, friends: (a: string, b: string) => boolean): boolean {
  const p = map.provinces[id]
  if (!p || !paintable(p)) return false
  const owner = state.owners[id]
  if (owner && (owner === me || friends(me, owner))) return false
  return state.units.some((u) => u.owner === me && provOf(u.at) === id)
}
