import { buildMap, provOf, validateMap, type MapDef } from '../core'
import { findBanword } from './banwords'
import type { MapView } from './maps'
import { parsePath } from './svgPath'

/** Проблема карти без тексту: `code` це ключ `map.err.<code>`, `params` підставляються в текст (переклад робить UI) */
export interface MapIssue {
  code: string
  params?: Record<string, string | number>
}

export interface MapBundle {
  map: MapDef
  view: MapView
  /** Назва карти (необов'язкова) */
  title?: string
}

/** Жорсткі ліміти: карта може прийти від чужого хоста чи з файлу */
export const MAP_LIMITS = {
  provinces: 400,
  powersMin: 2,
  /** На картах спільноти буває й 14 держав */
  powersMax: 16,
  edges: 4000,
  pathLength: 20_000,
  nameLength: 40,
  sizeMin: 100,
  sizeMax: 10_000,
  /** Довжина тексту JSON */
  jsonLength: 2 * 1024 * 1024,
  title: 60
} as const

const PATH_CHARS = /^[MLHVCSQTAZmlhvcsqtaz0-9eE.,\s+-]*$/
const COLOR = /^#[0-9a-fA-F]{6}$/
const NODE_ID = /^[a-z0-9_]{1,32}(\/[a-z0-9]{1,4})?$/
const POWER_ID = /^[A-Za-z0-9_]{1,32}$/
/** Ключі, що збивають звичайні об'єкти-словники */
const RESERVED = new Set(['__proto__', 'constructor', 'prototype'])

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isStr = (x: unknown): x is string => typeof x === 'string'
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isPt = (x: unknown): boolean => Array.isArray(x) && x.length === 2 && x.every(isNum)
const isPair = (x: unknown): boolean => Array.isArray(x) && x.length === 2 && x.every(isStr)
const isList = (x: unknown, ok: (e: unknown) => boolean): boolean => Array.isArray(x) && x.every(ok)
const issue = (code: string, params?: MapIssue['params']): MapIssue => (params ? { code, params } : { code })
const okId = (id: string, re: RegExp): boolean => re.test(id) && !RESERVED.has(id.split('/')[0] ?? '')

const isCoastNames = (c: unknown): boolean =>
  isObj(c) && Object.values(c).every((n) => isObj(n) && isStr(n.name) && (n.nameEn === undefined || isStr(n.nameEn)))
const isProvince = (p: unknown): boolean =>
  isObj(p) && isStr(p.id) && isStr(p.name) && (p.nameEn === undefined || isStr(p.nameEn)) && ['land', 'coast', 'water'].includes(p.type as string) && typeof p.supplyCenter === 'boolean' &&
  (p.initialOwner === undefined || isStr(p.initialOwner)) && (p.impassable === undefined || typeof p.impassable === 'boolean') && (p.coastNames === undefined || isCoastNames(p.coastNames))
const isStartUnit = (u: unknown): boolean => isObj(u) && isStr(u.owner) && ['army', 'fleet'].includes(u.type as string) && isStr(u.at)
const isGeometry = (g: unknown): boolean =>
  isObj(g) && isStr(g.path) && isPt(g.label) && isPt(g.unit) && isPt(g.sc) && [g.fs, g.rot, g.tl].every((n) => n === undefined || isNum(n))
const isPower = (p: unknown): boolean => isObj(p) && isStr(p.name) && (p.nameEn === undefined || isStr(p.nameEn)) && isStr(p.color)

function mapShapeIssue(m: unknown): MapIssue | null {
  if (!isObj(m)) return issue('noMap')
  if (!isStr(m.id) || !isList(m.powers, isStr)) return issue('mapIdPowers')
  if (!isList(m.provinces, isProvince)) return issue('mapProvinces')
  if (!isList(m.armyEdges, isPair) || !isList(m.fleetEdges, isPair)) return issue('mapEdges')
  if (!isList(m.startUnits, isStartUnit)) return issue('mapStartUnits')
  return null
}

function viewShapeIssue(v: unknown): MapIssue | null {
  if (!isObj(v)) return issue('noView')
  if (!isNum(v.width) || !isNum(v.height)) return issue('viewSize', { min: MAP_LIMITS.sizeMin, max: MAP_LIMITS.sizeMax })
  if (!isObj(v.powers) || !Object.values(v.powers).every(isPower)) return issue('viewPowers')
  if (!isObj(v.geometry) || !Object.values(v.geometry).every(isGeometry)) return issue('viewGeometry')
  return null
}

const tooLong = (...names: (string | undefined)[]): boolean => names.some((n) => n !== undefined && [...n].length > MAP_LIMITS.nameLength)

/** Назви берегів: суфікс мусить бути вузлом у флотських ребрах, назва не задовга й без заборонених слів */
function coastNameIssue(p: MapDef['provinces'][number], nodes: Set<string>): MapIssue | null {
  for (const [suffix, c] of Object.entries(p.coastNames ?? {})) {
    const id = `${p.id}/${suffix}`
    if (RESERVED.has(suffix) || !nodes.has(id)) return issue('badCoastName', { id })
    if (tooLong(c.name, c.nameEn)) return issue('nameTooLong', { id })
    if (findBanword(c.name) || (c.nameEn && findBanword(c.nameEn))) return issue('badCoastName', { id })
  }
  return null
}

/** Ліміти для даних, які вже мають правильну форму */
function limitIssue(map: MapDef, view: MapView): MapIssue | null {
  const L = MAP_LIMITS
  if (map.provinces.length > L.provinces) return issue('tooManyProvinces', { max: L.provinces })
  if (map.powers.length < L.powersMin || map.powers.length > L.powersMax) return issue('powersCount', { min: L.powersMin, max: L.powersMax })
  if (map.armyEdges.length + map.fleetEdges.length > L.edges) return issue('tooManyEdges', { max: L.edges })
  if (map.startUnits.length > L.provinces) return issue('tooManyProvinces', { max: L.provinces })
  if (view.width < L.sizeMin || view.width > L.sizeMax || view.height < L.sizeMin || view.height > L.sizeMax) return issue('viewSize', { min: L.sizeMin, max: L.sizeMax })
  const nodes = new Set(map.fleetEdges.flat())
  for (const p of map.provinces) {
    if (!okId(p.id, NODE_ID) || p.id.includes('/')) return issue('badId', { id: p.id })
    if (tooLong(p.name, p.nameEn)) return issue('nameTooLong', { id: p.id })
    const bad = coastNameIssue(p, nodes)
    if (bad) return bad
  }
  for (const id of map.powers) if (!okId(id, POWER_ID)) return issue('badId', { id })
  for (const e of [...map.armyEdges, ...map.fleetEdges, ...map.startUnits.map((u) => [u.at, u.at])]) {
    for (const n of e) if (!okId(n, NODE_ID)) return issue('badId', { id: n })
  }
  for (const [id, p] of Object.entries(view.powers)) {
    if (!okId(id, POWER_ID)) return issue('badId', { id })
    if (!COLOR.test(p.color)) return issue('badColor', { id })
    if (tooLong(p.name, p.nameEn)) return issue('nameTooLong', { id })
  }
  for (const [id, g] of Object.entries(view.geometry)) {
    if (!okId(id, NODE_ID) || id.includes('/')) return issue('badId', { id })
    if (g.path.length > L.pathLength) return issue('pathTooLong', { id, max: L.pathLength })
    if (!PATH_CHARS.test(g.path) || parsePath(g.path) === null) return issue('badPath', { id })
  }
  return null
}

/** Перевіряє назву карти: до 60 символів, без заборонених слів. Порожня назва означає «без назви» */
export function checkTitle(x: unknown): { ok: true; title?: string } | { ok: false; issue: MapIssue } {
  if (x === undefined || x === null) return { ok: true }
  if (!isStr(x)) return { ok: false, issue: issue('badTitle') }
  const title = x.trim()
  if ([...title].length > MAP_LIMITS.title || (title && findBanword(title))) return { ok: false, issue: issue('badTitle') }
  return title ? { ok: true, title } : { ok: true }
}

export type ParsedBundle = { ok: true; bundle: MapBundle } | { ok: false; issue: MapIssue }

/** Перевіряє форму й ліміти пакета { map, view, title? }. Лише дані: нічого з файлу не виконується. */
export function parseMapBundle(raw: unknown): ParsedBundle {
  if (!isObj(raw)) return { ok: false, issue: issue('badShape') }
  const bad = mapShapeIssue(raw['map']) ?? viewShapeIssue(raw['view'])
  if (bad) return { ok: false, issue: bad }
  const map = raw['map'] as MapDef
  const view = raw['view'] as MapView
  const title = checkTitle(raw['title'])
  if (!title.ok) return title
  const over = limitIssue(map, view)
  if (over) return { ok: false, issue: over }
  return { ok: true, bundle: { map, view, ...(title.title ? { title: title.title } : {}) } }
}

/** Те саме з тексту JSON (з обмеженням розміру) */
export function parseMapBundleText(text: string): ParsedBundle {
  if (text.length > MAP_LIMITS.jsonLength) return { ok: false, issue: issue('tooBig') }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, issue: issue('badJson') }
  }
  return parseMapBundle(raw)
}

/** Чи можна грати на карті: правила редактора і валідатор рушія. Порожній список означає «можна» */
export function checkPlayable(def: MapDef, view: MapView): MapIssue[] {
  const out: MapIssue[] = []
  const ids = def.provinces.map((p) => p.id)
  const byId = new Map(def.provinces.map((p) => [p.id, p]))
  for (const id of new Set(ids)) if (ids.indexOf(id) !== ids.lastIndexOf(id)) out.push(issue('dupId', { id }))
  for (const p of def.provinces) {
    const g = view.geometry[p.id]
    if (!g) out.push(issue('noGeometry', { name: p.name, nameEn: p.nameEn ?? '', id: p.id }))
    else if (!parsePath(g.path)) out.push(issue('badPath', { id: p.id }))
  }
  for (const id of Object.keys(view.geometry)) if (!byId.has(id)) out.push(issue('orphanGeometry', { id }))
  for (const id of def.powers) {
    if (!view.powers[id]) out.push(issue('noPowerLook', { id }))
    else if (!view.powers[id]!.name.trim()) out.push(issue('noPowerName', { id }))
  }
  const connected = new Set<string>()
  for (const [kind, edges] of [['army', def.armyEdges], ['fleet', def.fleetEdges]] as const) {
    for (const [a, b] of edges) {
      for (const n of [a, b]) {
        const p = byId.get(provOf(n))
        if (!p) out.push(issue('unknownEdge', { a, b, prov: provOf(n) }))
        else if (n.includes('/') && (kind === 'army' || p.type !== 'coast')) out.push(issue('badShore', { node: n }))
        connected.add(provOf(n))
      }
    }
  }
  for (const p of def.provinces) if (!p.impassable && !connected.has(p.id)) out.push(issue('isolated', { name: p.name, nameEn: p.nameEn ?? '', id: p.id }))
  out.push(...startIssues(def, byId))
  return [...out, ...validateMap(buildMap(def)).map((text) => issue('engine', { text }))]
}

/** Рідні ТЦК і стартові юніти: кожна держава має хоча б по одному, юніт стоїть на своєму рідному ТЦК */
function startIssues(def: MapDef, byId: Map<string, MapDef['provinces'][number]>): MapIssue[] {
  const out: MapIssue[] = []
  for (const power of def.powers) {
    if (!def.provinces.some((p) => p.supplyCenter && p.initialOwner === power)) out.push(issue('noHomeCenter', { power }))
    if (!def.startUnits.some((u) => u.owner === power)) out.push(issue('noStartUnit', { power }))
  }
  const used = new Set<string>()
  for (const u of def.startUnits) {
    const p = byId.get(provOf(u.at))
    if (p && ((u.type === 'army' && p.type === 'water') || (u.type === 'fleet' && p.type === 'land'))) out.push(issue('badStartUnit', { unit: u.type, at: u.at }))
    else if (p?.initialOwner && p.initialOwner !== u.owner) out.push(issue('startNotHome', { at: u.at, power: u.owner }))
    if (used.has(provOf(u.at))) out.push(issue('startDup', { at: u.at }))
    used.add(provOf(u.at))
  }
  return out
}
