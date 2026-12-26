import { provOf } from './map'
import { parseGameOptions } from './options'
import { isUnit, parseFrames } from './replay'
import type { GameMap, GameState } from './types'

type Check = (x: unknown) => boolean
const isRec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const list = (x: unknown, ok: Check): boolean => Array.isArray(x) && x.every(ok)
const optional = (x: unknown, ok: Check): boolean => x === undefined || ok(x)

/**
 * Чи годиться стан гри зі збереження. Рушій і карта довіряють стану, тож відсутнє поле валило б гру чи весь список
 * збережень. З `map` перевіряється ще й те, що держави, провінції та налаштування є на цій карті.
 */
export function isGameState(raw: unknown, map?: GameMap): raw is GameState {
  if (!isRec(raw) || !parseFrames([raw])) return false
  const power: Check = (x) => typeof x === 'string' && (!map || map.powers.includes(x))
  const place: Check = (x) => typeof x === 'string' && (!map || Object.hasOwn(map.provinces, provOf(x)))
  const unit: Check = (u) => isUnit(u) && power(u.owner) && place(u.at)
  const pair = (a: string, b: string): Check => (x) => isRec(x) && power(x[a]) && power(x[b])
  return (
    (raw['afterMove'] === 'paint' || raw['afterMove'] === 'form') &&
    (raw['victoryMode'] === 'majority' || raw['victoryMode'] === 'last') &&
    Number.isInteger(raw['nextUnitId']) &&
    list(raw['units'], unit) &&
    list(raw['winners'], power) &&
    list(raw['eliminated'], power) &&
    optional(raw['drawVotes'], (x) => list(x, power)) &&
    Object.entries(raw['owners'] as object).every(([id, owner]) => place(id) && (owner === null || power(owner))) &&
    isRec(raw['scSnapshot']) && Object.values(raw['scSnapshot']).every(Number.isInteger) &&
    list(raw['retreats'], (r) => isRec(r) && unit(r['unit']) && place(r['attackFrom'])) &&
    list(raw['alliances'], pair('a', 'b')) &&
    list(raw['proposals'], pair('from', 'to')) &&
    optional(raw['treaties'], (x) => list(x, (t) => pair('a', 'b')(t) && isRec(t) && Number.isInteger(t['id']) && list(t['clauses'], isRec) && list(t['violations'], isRec))) &&
    (!map || parseGameOptions(raw['options'], map.powers).ok)
  )
}
