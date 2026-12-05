import type { MapDef } from '../../core'
import { provOf, buildMap, validateMap } from '../../core'
import type { MapView, ProvinceGeometry } from '../mapData'
import { centroid, parsePath, ringArea, samePt, serializePath, type Pt, type Ring } from './path'

/** Усе, що редагує редактор: опис карти (map.json) і її вигляд (view.json) */
export interface EditorDoc {
  map: MapDef
  view: MapView
}

export type EdgeKind = 'army' | 'fleet'
export type StartUnitKind = 'none' | 'army' | 'fleet'
export type ProvincePatch = Partial<Pick<MapDef['provinces'][number], 'name' | 'type' | 'supplyCenter' | 'initialOwner'>>
export type EditResult = { ok: true; doc: EditorDoc } | { ok: false; error: string }

const edgesOf = (doc: EditorDoc, kind: EdgeKind) => (kind === 'army' ? doc.map.armyEdges : doc.map.fleetEdges)
const withEdges = (doc: EditorDoc, kind: EdgeKind, edges: [string, string][]): EditorDoc =>
  ({ ...doc, map: { ...doc.map, [kind === 'army' ? 'armyEdges' : 'fleetEdges']: edges } })
const sameEdge = (e: [string, string], a: string, b: string) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a)

/** Змінює властивості провінції. Море не може мати ЦС і власника, без ЦС немає початкового юніта. */
export function setProvince(doc: EditorDoc, id: string, patch: ProvincePatch): EditorDoc {
  const provinces = doc.map.provinces.map((p) => {
    if (p.id !== id) return p
    const next = { ...p, ...patch }
    if (next.type === 'water') next.supplyCenter = false
    if (next.initialOwner === undefined || next.type === 'water') delete next.initialOwner
    return next
  })
  const water = provinces.find((p) => p.id === id)?.type === 'water'
  const startUnits = water ? doc.map.startUnits.filter((u) => provOf(u.at) !== id) : doc.map.startUnits
  return { ...doc, map: { ...doc.map, provinces, startUnits } }
}

/** Стартовий юніт провінції: немає, армія чи флот (власник береться з initialOwner) */
export function startUnitKind(doc: EditorDoc, id: string): StartUnitKind {
  return doc.map.startUnits.find((u) => u.at === id)?.type ?? 'none'
}

export function setStartUnit(doc: EditorDoc, id: string, kind: StartUnitKind): EditorDoc {
  const owner = doc.map.provinces.find((p) => p.id === id)?.initialOwner
  const rest = doc.map.startUnits.filter((u) => u.at !== id)
  const startUnits = kind === 'none' || !owner ? rest : [...rest, { owner, type: kind, at: id }]
  return { ...doc, map: { ...doc.map, startUnits } }
}

/** Змінює підписи, точки й розмір тексту провінції; undefined прибирає необов'язкове поле */
export function setGeometry(doc: EditorDoc, id: string, patch: Partial<ProvinceGeometry>): EditorDoc {
  const g = doc.view.geometry[id]
  if (!g) return doc
  const next: ProvinceGeometry = { ...g, ...patch }
  for (const k of ['rot', 'tl', 'fs'] as const) if (next[k] === undefined) delete next[k]
  return { ...doc, view: { ...doc.view, geometry: { ...doc.view.geometry, [id]: next } } }
}

export function hasEdge(doc: EditorDoc, kind: EdgeKind, a: string, b: string): boolean {
  return edgesOf(doc, kind).some((e) => sameEdge(e, a, b))
}

/** Додає ребро, якщо його немає, і прибирає, якщо є. Ребро одне на пару, порядок кінців неважливий. */
export function toggleEdge(doc: EditorDoc, kind: EdgeKind, a: string, b: string): EditorDoc {
  if (a === b) return doc
  const edges = edgesOf(doc, kind)
  return withEdges(doc, kind, hasEdge(doc, kind, a, b) ? edges.filter((e) => !sameEdge(e, a, b)) : [...edges, [a, b]])
}

/** Сусіди провінції по цілих провінціях (без «/берег») та ребра з берегами окремо */
export function neighborsOf(doc: EditorDoc, kind: EdgeKind, id: string): { whole: string[]; coast: [string, string][] } {
  const whole: string[] = []
  const coast: [string, string][] = []
  for (const [a, b] of edgesOf(doc, kind)) {
    if (provOf(a) !== id && provOf(b) !== id) continue
    if (a.includes('/') || b.includes('/')) coast.push([a, b])
    else whole.push(a === id ? b : a)
  }
  return { whole, coast }
}

const roundTenth = (n: number) => Math.round(n * 10) / 10

/** Переносить вершину в усіх контурах, де вона є: спільні межі лишаються склеєними */
export function moveVertex(doc: EditorDoc, from: Pt, to: Pt): EditorDoc {
  const target: Pt = [roundTenth(to[0]), roundTenth(to[1])]
  if (samePt(from, target)) return doc
  const geometry = { ...doc.view.geometry }
  for (const [id, g] of Object.entries(geometry)) {
    const rings = parsePath(g.path)
    if (!rings?.some((r) => r.some((p) => samePt(p, from)))) continue
    geometry[id] = { ...g, path: serializePath(rings.map((r) => r.map((p) => (samePt(p, from) ? target : p)))) }
  }
  return { ...doc, view: { ...doc.view, geometry } }
}

const sharesVertex = (ring: Ring, other: Ring[] | null): boolean =>
  !!other?.some((r) => r.some((p) => ring.some((q) => samePt(p, q))))

function splitHalves(ring: Ring, i: number, j: number): [Ring, Ring] {
  return [ring.slice(i, j + 1), [...ring.slice(j), ...ring.slice(0, i + 1)]]
}

/** Ребра провінції `id` переходять до половин за спільними вершинами з сусідом; половини з'єднуються між собою */
function splitEdges(doc: EditorDoc, kind: EdgeKind, id: string, parts: [string, Ring][], joinHalves: boolean): [string, string][] {
  const out: [string, string][] = []
  const swap = (node: string, to: string) => to + node.slice(id.length)
  for (const e of edgesOf(doc, kind)) {
    if (provOf(e[0]) !== id && provOf(e[1]) !== id) { out.push(e); continue }
    const idx = provOf(e[0]) === id ? 0 : 1
    const other = idx === 0 ? e[1] : e[0]
    const otherRings = doc.view.geometry[provOf(other)] ? parsePath(doc.view.geometry[provOf(other)]!.path) : null
    const shared = parts.filter(([, r]) => sharesVertex(r, otherRings))
    for (const [pid] of shared.length ? shared : parts.slice(0, 1)) {
      const mine = swap(e[idx]!, pid)
      out.push(idx === 0 ? [mine, other] : [other, mine])
    }
  }
  if (joinHalves) out.push([parts[0]![0], parts[1]![0]])
  return out
}

/** Положення підписів нової половини: за центром ваги */
function geometryFor(base: ProvinceGeometry, ring: Ring): ProvinceGeometry {
  const [cx, cy] = centroid(ring)
  const g: ProvinceGeometry = { ...base, path: serializePath([ring]), label: [cx, cy - 16], unit: [cx, cy + 6], sc: [cx + 18, cy + 18] }
  delete g.rot
  delete g.tl
  return g
}

/**
 * Розрізає провінцію прямою між двома вершинами її контуру (i < j) на дві.
 * Більша половина лишає id, друга стає новою провінцією того ж типу без ЦС.
 */
export function splitProvince(doc: EditorDoc, id: string, ringIdx: number, i: number, j: number, newId: string, newName: string): EditResult {
  const prov = doc.map.provinces.find((p) => p.id === id)
  const g = doc.view.geometry[id]
  const rings = g ? parsePath(g.path) : null
  const ring = rings?.[ringIdx]
  if (!prov || !g || !rings || !ring) return { ok: false, error: 'У провінції немає геометрії' }
  if (!/^[a-z0-9_]+$/.test(newId)) return { ok: false, error: 'Id: лише малі латинські літери, цифри й _' }
  if (doc.map.provinces.some((p) => p.id === newId) || newId in doc.view.geometry) return { ok: false, error: `Id «${newId}» уже зайнято` }
  if (!newName.trim()) return { ok: false, error: 'Вкажіть назву нової провінції' }
  const [lo, hi] = i < j ? [i, j] : [j, i]
  if (lo === hi || hi - lo < 2 || ring.length - (hi - lo) < 2) return { ok: false, error: 'Оберіть дві вершини, між якими є ще вершини з обох боків' }
  const [a, b] = splitHalves(ring, lo, hi)
  const keepA = Math.abs(ringArea(a)) >= Math.abs(ringArea(b))
  const [keep, fresh] = keepA ? [a, b] : [b, a]
  // Інші підшляхи (острови) лишаються при оригіналі
  const keepRings = rings.map((r, k) => (k === ringIdx ? keep : r))
  const parts: [string, Ring][] = [[id, keep], [newId, fresh]]
  const joinArmy = prov.type !== 'water'
  const joinFleet = prov.type !== 'land'
  const keptGeometry = { ...g, path: serializePath(keepRings) }
  const provinces = [...doc.map.provinces, { id: newId, name: newName.trim(), type: prov.type, supplyCenter: false }]
  return {
    ok: true,
    doc: {
      map: { ...doc.map, provinces, armyEdges: splitEdges(doc, 'army', id, parts, joinArmy), fleetEdges: splitEdges(doc, 'fleet', id, parts, joinFleet) },
      view: { ...doc.view, geometry: { ...doc.view.geometry, [id]: keptGeometry, [newId]: geometryFor(g, fresh) } }
    }
  }
}

/** Перевірка карти: правила рушія плюс геометрія та ізольовані провінції (повідомлення українською) */
export function validateDoc(doc: EditorDoc): string[] {
  const errors: string[] = []
  const ids = doc.map.provinces.map((p) => p.id)
  const known = new Set(ids)
  for (const id of ids) if (ids.indexOf(id) !== ids.lastIndexOf(id)) errors.push(`Id «${id}» повторюється`)
  for (const p of doc.map.provinces) {
    const g = doc.view.geometry[p.id]
    if (!g) errors.push(`Провінція «${p.name}» (${p.id}) не має геометрії`)
    else if (!parsePath(g.path)) errors.push(`Контур провінції ${p.id} не розпізнано`)
  }
  for (const id of Object.keys(doc.view.geometry)) if (!known.has(id)) errors.push(`Геометрія «${id}» не належить жодній провінції`)
  const connected = new Set<string>()
  for (const [a, b] of [...doc.map.armyEdges, ...doc.map.fleetEdges]) {
    for (const n of [a, b]) {
      if (!known.has(provOf(n))) errors.push(`Ребро ${a}–${b} веде до невідомої провінції ${provOf(n)}`)
      connected.add(provOf(n))
    }
  }
  for (const p of doc.map.provinces) if (!connected.has(p.id)) errors.push(`Провінція «${p.name}» (${p.id}) ізольована: немає жодного сусіда`)
  for (const u of doc.map.startUnits) {
    const t = doc.map.provinces.find((p) => p.id === provOf(u.at))?.type
    if ((u.type === 'army' && t === 'water') || (u.type === 'fleet' && t === 'land')) errors.push(`Стартовий юніт ${u.type === 'army' ? 'армія' : 'флот'} у ${u.at} стояти не може`)
  }
  return [...new Set([...errors, ...validateMap(buildMap(doc.map))])]
}
