import type { MapDef } from '../../core'
import type { MapView } from '../mapData'
import type { EditorDoc } from './mapEdit'
import { t } from '../i18n'
import { parsePath } from './path'

export { MAP_FILE_MAX_BYTES } from '../../shared/mapFile'

/** map.json: відступ в 1 пробіл, як у maps/<id>/map.json */
export const formatMapJson = (map: MapDef): string => `${JSON.stringify(map, null, 1)}\n`

/** view.json: заголовок і кожна провінція на окремому рядку, як у maps/europe/view.json */
export function formatViewJson(view: MapView): string {
  const rows = Object.entries(view.geometry).map(([id, g]) => `${JSON.stringify(id)}:${JSON.stringify(g)}`)
  return `{\n"width":${view.width},\n"height":${view.height},\n"powers":${JSON.stringify(view.powers)},\n"geometry":{\n${rows.join(',\n')}\n}\n}\n`
}

/** Єдиний файл редактора: { "map": …, "view": … } */
export const formatBundle = (doc: EditorDoc): string => `${JSON.stringify({ map: doc.map, view: doc.view }, null, 1)}\n`

type Parsed = { ok: true; doc: EditorDoc } | { ok: false; error: string }

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isStr = (x: unknown): x is string => typeof x === 'string'
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isPt = (x: unknown): boolean => Array.isArray(x) && x.length === 2 && x.every(isNum)
const isPair = (x: unknown): boolean => Array.isArray(x) && x.length === 2 && x.every(isStr)
const isList = (x: unknown, ok: (e: unknown) => boolean): boolean => Array.isArray(x) && x.every(ok)
const COLOR = /^#[0-9a-fA-F]{3,8}$/

const isProvince = (p: unknown): boolean =>
  isObj(p) && isStr(p.id) && isStr(p.name) && (p.nameEn === undefined || isStr(p.nameEn)) && ['land', 'coast', 'water'].includes(p.type as string) && typeof p.supplyCenter === 'boolean' &&
  (p.initialOwner === undefined || isStr(p.initialOwner))
const isStartUnit = (u: unknown): boolean => isObj(u) && isStr(u.owner) && ['army', 'fleet'].includes(u.type as string) && isStr(u.at)
const isGeometry = (g: unknown): boolean =>
  isObj(g) && isStr(g.path) && parsePath(g.path) !== null && isPt(g.label) && isPt(g.unit) && isPt(g.sc) &&
  [g.fs, g.rot, g.tl].every((n) => n === undefined || isNum(n))
const isPower = (p: unknown): boolean => isObj(p) && isStr(p.name) && (p.nameEn === undefined || isStr(p.nameEn)) && isStr(p.color) && COLOR.test(p.color)

function mapShapeError(m: unknown): string | null {
  if (!isObj(m)) return t('ed.io.noMap')
  if (!isStr(m.id) || !isList(m.powers, isStr)) return t('ed.io.mapIdPowers')
  if (!isList(m.provinces, isProvince)) return t('ed.io.mapProvinces')
  if (!isList(m.armyEdges, isPair) || !isList(m.fleetEdges, isPair)) return t('ed.io.mapEdges')
  if (!isList(m.startUnits, isStartUnit)) return t('ed.io.mapStartUnits')
  return null
}

function viewShapeError(v: unknown): string | null {
  if (!isObj(v)) return t('ed.io.noView')
  if (!isNum(v.width) || !isNum(v.height) || v.width <= 0 || v.height <= 0) return t('ed.io.viewSize')
  if (!isObj(v.powers) || !Object.values(v.powers).every(isPower)) return t('ed.io.viewPowers')
  if (!isObj(v.geometry) || !Object.values(v.geometry).every(isGeometry)) return t('ed.io.viewGeometry')
  return null
}

/** Розбирає й перевіряє файл редактора. Лише дані: нічого з файлу не виконується. */
export function parseBundle(text: string): Parsed {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: t('ed.io.badJson') }
  }
  if (!isObj(raw)) return { ok: false, error: t('ed.io.badShape') }
  const error = mapShapeError(raw.map) ?? viewShapeError(raw.view)
  return error ? { ok: false, error } : { ok: true, doc: { map: raw.map as MapDef, view: raw.view as MapView } }
}
