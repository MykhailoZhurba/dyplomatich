/** Перевірка збереженої чернетки: сховище могло лишитися від іншої версії чи зіпсуватись */
import { MAP_LIMITS } from '../../../shared/mapCheck'
import { TRACE_SIZE, type TraceDoc } from '../../../shared/mapTrace/types'
import { MIN_SIDE } from './pictureSize'

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isPt = (x: unknown): boolean => Array.isArray(x) && x.length === 2 && x.every(isNum)
const list = (x: unknown, max: number, ok: (e: unknown) => boolean, min = 0): boolean =>
  Array.isArray(x) && x.length >= min && x.length <= max && x.every(ok)
const text = (x: unknown): boolean => typeof x === 'string' && x.length <= MAP_LIMITS.nameLength * 2
const optional = (x: unknown, ok: (v: unknown) => boolean): boolean => x === undefined || ok(x)
const side = (x: unknown): boolean => isNum(x) && Number.isInteger(x) && x >= MIN_SIDE && x <= TRACE_SIZE

const isStroke = (s: unknown): boolean =>
  isObj(s) && (s['kind'] === 'wall' || s['kind'] === 'erase') && isNum(s['width']) && s['width'] > 0 && s['width'] <= TRACE_SIZE && list(s['pts'], 20_000, isPt, 1)

const isMark = (m: unknown): boolean =>
  isObj(m) && isPt(m['at']) && optional(m['water'], (v) => typeof v === 'boolean') && optional(m['supplyCenter'], (v) => typeof v === 'boolean') &&
  optional(m['owner'], text) && optional(m['name'], text) && optional(m['nameEn'], text) && optional(m['unit'], (v) => v === 'army' || v === 'fleet')

const isPower = (p: unknown): boolean =>
  isObj(p) && typeof p['id'] === 'string' && /^P\d{1,4}$/.test(p['id']) && text(p['name']) && optional(p['nameEn'], text) &&
  typeof p['color'] === 'string' && /^#[0-9a-f]{6}$/i.test(p['color'])

export function isTraceDoc(x: unknown): x is TraceDoc {
  return (
    isObj(x) && x['v'] === 1 && side(x['width']) && side(x['height']) &&
    (x['sensitivity'] === null || (isNum(x['sensitivity']) && x['sensitivity'] >= 0 && x['sensitivity'] <= 1)) &&
    isNum(x['minArea']) && x['minArea'] >= 0 && x['minArea'] <= TRACE_SIZE * TRACE_SIZE &&
    list(x['strokes'], 10_000, isStroke) && list(x['marks'], 4000, isMark) &&
    list(x['joins'], 2000, (j) => list(j, 2, isPt, 2)) && list(x['powers'], MAP_LIMITS.powersMax, isPower, MAP_LIMITS.powersMin)
  )
}
