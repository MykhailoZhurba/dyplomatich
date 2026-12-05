import type { MapDef, ProvinceType } from '../../core'
import { provinceName, t, tr } from '../i18n'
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
export type ProvincePatch = Partial<Pick<MapDef['provinces'][number], 'name' | 'nameEn' | 'type' | 'supplyCenter' | 'initialOwner'>>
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
    if (!next.nameEn) delete next.nameEn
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
export function splitProvince(doc: EditorDoc, id: string, ringIdx: number, i: number, j: number, newId: string, newName: string, newNameEn = ''): EditResult {
  const prov = doc.map.provinces.find((p) => p.id === id)
  const g = doc.view.geometry[id]
  const rings = g ? parsePath(g.path) : null
  const ring = rings?.[ringIdx]
  if (!prov || !g || !rings || !ring) return { ok: false, error: t('ed.err.noGeometry') }
  if (!/^[a-z0-9_]+$/.test(newId)) return { ok: false, error: t('ed.err.idFormat') }
  if (doc.map.provinces.some((p) => p.id === newId) || newId in doc.view.geometry) return { ok: false, error: t('ed.err.idTaken', { id: newId }) }
  if (!newName.trim()) return { ok: false, error: t('ed.err.needName') }
  const [lo, hi] = i < j ? [i, j] : [j, i]
  if (lo === hi || hi - lo < 2 || ring.length - (hi - lo) < 2) return { ok: false, error: t('ed.err.vertices') }
  const [a, b] = splitHalves(ring, lo, hi)
  const keepA = Math.abs(ringArea(a)) >= Math.abs(ringArea(b))
  const [keep, fresh] = keepA ? [a, b] : [b, a]
  // Інші підшляхи (острови) лишаються при оригіналі
  const keepRings = rings.map((r, k) => (k === ringIdx ? keep : r))
  const parts: [string, Ring][] = [[id, keep], [newId, fresh]]
  const joinArmy = prov.type !== 'water'
  const joinFleet = prov.type !== 'land'
  const keptGeometry = { ...g, path: serializePath(keepRings) }
  const provinces = [...doc.map.provinces, { id: newId, name: newName.trim(), ...(newNameEn.trim() ? { nameEn: newNameEn.trim() } : {}), type: prov.type, supplyCenter: false }]
  return {
    ok: true,
    doc: {
      map: { ...doc.map, provinces, armyEdges: splitEdges(doc, 'army', id, parts, joinArmy), fleetEdges: splitEdges(doc, 'fleet', id, parts, joinFleet) },
      view: { ...doc.view, geometry: { ...doc.view.geometry, [id]: keptGeometry, [newId]: geometryFor(g, fresh) } }
    }
  }
}

/** Допуск злиття: сусідні контури спрощувались окремо, тож їхня спільна межа збігається лише приблизно */
const JOIN_TOL = 2.5
/** Коротші дотики (кути, вузькі протоки) не вважаються спільною межею */
const MIN_RUN = 4

const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1])
function distToSeg(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const len2 = dx * dx + dy * dy
  const k = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0
  return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy)
}
const nearRing = (p: Pt, ring: Ring) => ring.some((a, k) => distToSeg(p, a, ring[(k + 1) % ring.length]!) <= JOIN_TOL)

/** Позначає ребра кільця `ring` (k: ring[k]→ring[k+1]), що лежать на контурі `other` */
function sharedFlags(ring: Ring, other: Ring): boolean[] {
  const n = ring.length
  const near = ring.map((p) => nearRing(p, other))
  return ring.map((p, k) => {
    const q = ring[(k + 1) % n]!
    return near[k]! && near[(k + 1) % n]! && nearRing([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], other)
  })
}

type Run = { start: number; count: number; len: number }
/** Суцільні відрізки спільних ребер (по колу), коротші за MIN_RUN відкинуто */
function runsOf(ring: Ring, flags: boolean[]): Run[] {
  const n = ring.length
  const edgeLen = (k: number) => Math.hypot(ring[(k + 1) % n]![0] - ring[k]![0], ring[(k + 1) % n]![1] - ring[k]![1])
  if (flags.every(Boolean)) return [{ start: 0, count: n, len: ring.reduce((s, _, k) => s + edgeLen(k), 0) }]
  const runs: Run[] = []
  for (let k = 0; k < n; k++) {
    if (!flags[k] || flags[(k + n - 1) % n]) continue
    const run = { start: k, count: 0, len: 0 }
    while (flags[(k + run.count) % n]) run.len += edgeLen((k + run.count++) % n)
    runs.push(run)
  }
  return runs.filter((r) => r.len >= MIN_RUN)
}

/** Вершини кільця без відрізка спільних ребер: від кінця відрізка вперед до його початку */
const outsideChain = (ring: Ring, { start, count }: Run): Ring => {
  const n = ring.length
  return Array.from({ length: n - count + 1 }, (_, k) => ring[(start + count + k) % n]!)
}

const SEAM_RADIUS = 40
const SPIKE_SHARPNESS = 0.6

/**
 * Прибирає дублікати й «шпильки» (виліт і майже повне повернення назад) біля кінців колишньої межі:
 * у даних Natural Earth краї сусідніх контурів часто збігаються не точно, і там лишаються тонкі волоски.
 */
function removeSpikes(ring: Ring, seams: Pt[]): Ring {
  const near = (q: Pt) => seams.some((s) => Math.hypot(q[0] - s[0], q[1] - s[1]) <= SEAM_RADIUS)
  let r = ring
  for (let changed = true; changed && r.length > 3;) {
    changed = false
    for (let i = 0; i < r.length && r.length > 3; i++) {
      const p = r[(i + r.length - 1) % r.length]!
      const q = r[i]!
      const n = r[(i + 1) % r.length]!
      if (!near(q)) continue
      const [ax, ay, bx, by] = [q[0] - p[0], q[1] - p[1], n[0] - q[0], n[1] - q[1]]
      const sharp = ax * bx + ay * by < 0 && Math.abs(ax * by - ay * bx) <= SPIKE_SHARPNESS * Math.hypot(ax, ay) * Math.hypot(bx, by)
      if (!samePt(p, q) && !sharp) continue
      r = r.filter((_, k) => k !== i)
      changed = true
    }
  }
  return r
}

/**
 * Зшиває два контури по спільній межі в один; null, якщо межі немає.
 * Якщо дотиків кілька (море довкола острова), шиємо по найдовшому: решта стає «дірою» всередині контуру.
 */
function joinRings(a: Ring, b: Ring): Ring | null {
  const runsA = runsOf(a, sharedFlags(a, b))
  const runsB = runsOf(b, sharedFlags(b, a))
  if (!runsA.length || !runsB.length) return null
  const runA = runsA.reduce((x, y) => (y.len > x.len ? y : x))
  if (runA.count === a.length) return b // a цілком лежить на межі b (дрібний клаптик)
  const ends = (r: Ring, run: Run) => [r[run.start]!, r[(run.start + run.count) % r.length]!]
  const [as, ae] = ends(a, runA)
  const gap = (run: Run) => {
    const [bs, be] = ends(b, run)
    return Math.min(dist(as!, be!) + dist(ae!, bs!), dist(as!, bs!) + dist(ae!, be!))
  }
  const runB = runsB.reduce((x, y) => (gap(y) < gap(x) ? y : x))
  if (runB.count === b.length) return a
  const chainA = outsideChain(a, runA) // e … s
  let chainB = outsideChain(b, runB)
  const [start, end] = [chainA[0]!, chainA[chainA.length - 1]!]
  const [b0, b1] = [chainB[0]!, chainB[chainB.length - 1]!]
  if (dist(b0, end) + dist(b1, start) > dist(b1, end) + dist(b0, start)) chainB = [...chainB].reverse() // має йти s … e
  // Кінці межі в сусідів можуть трохи не збігатися: зайві «шпильки» біля них прибирає removeSpikes
  return removeSpikes([...chainA, ...chainB], [start, end])
}

function mergedEdges(doc: EditorDoc, kind: EdgeKind, keepId: string, removeId: string): [string, string][] {
  const out: [string, string][] = []
  for (const e of edgesOf(doc, kind)) {
    const moved = e.map((n) => (provOf(n) === removeId ? keepId : n)) as [string, string]
    if (provOf(moved[0]) === provOf(moved[1])) continue
    if (!out.some((x) => sameEdge(x, moved[0], moved[1]))) out.push(moved)
  }
  return out
}

function mergedType(a: ProvinceType, b: ProvinceType): 'land' | 'coast' | null {
  if (a === 'water' || b === 'water') return null
  return a === 'land' && b === 'land' ? 'land' : 'coast'
}

/** Контури keep плюс контури gone: дотичні зшиваються, решта (острови, ексклави) додаються окремо */
function unionRings(keep: Ring[], gone: Ring[]): Ring[] {
  let rings = keep
  const extra: Ring[] = []
  for (const r of gone) {
    let joined = false
    for (let i = 0; i < rings.length && !joined; i++) {
      const j = joinRings(rings[i]!, r)
      if (j) {
        rings = rings.map((x, k) => (k === i ? j : x))
        joined = true
      }
    }
    if (!joined) extra.push(r)
  }
  return [...rings, ...extra]
}

/**
 * Зливає провінцію `removeId` у `keepId`: контур стає об'єднанням, ребра переходять до keepId.
 * Провінції без спільної межі (острів і берег) теж зливаються: контур removeId стає ще одним підшляхом keepId.
 * keepId зберігає власні властивості; ЦС із removeId (разом із власником) переходить до keepId, якщо там ЦС немає.
 * Тип land+coast дає coast, море зливається лише з морем.
 */
export function mergeProvinces(doc: EditorDoc, keepId: string, removeId: string): EditResult {
  const keep = doc.map.provinces.find((p) => p.id === keepId)
  const gone = doc.map.provinces.find((p) => p.id === removeId)
  const gk = doc.view.geometry[keepId]
  const gr = doc.view.geometry[removeId]
  const rk = gk ? parsePath(gk.path) : null
  const rr = gr ? parsePath(gr.path) : null
  if (keepId === removeId || !keep || !gone || !gk || !gr || !rk || !rr) return { ok: false, error: t('ed.err.pickTwo') }
  const water = keep.type === 'water' && gone.type === 'water'
  const type: ProvinceType | null = water ? 'water' : mergedType(keep.type, gone.type)
  if (!type) return { ok: false, error: t('ed.err.seaOnly') }
  if (keep.supplyCenter && gone.supplyCenter) return { ok: false, error: t('ed.err.bothSc') }
  const touches = (e: [string, string]) => e.some((n) => provOf(n) === removeId && n.includes('/'))
  if ([...doc.map.armyEdges, ...doc.map.fleetEdges].some(touches) || doc.map.startUnits.some((u) => provOf(u.at) === removeId && u.at.includes('/'))) {
    return { ok: false, error: t('ed.err.splitCoasts', { name: provinceName(gone) }) }
  }
  const unitsA = doc.map.startUnits.filter((u) => provOf(u.at) === keepId)
  const unitsB = doc.map.startUnits.filter((u) => provOf(u.at) === removeId)
  if (unitsA.length && unitsB.length) return { ok: false, error: t('ed.err.bothUnits') }
  const rings = unionRings(rk, rr)
  const takeSc = gone.supplyCenter && !keep.supplyCenter
  const merged = takeSc
    ? { ...keep, type, supplyCenter: true, ...(gone.initialOwner ? { initialOwner: gone.initialOwner } : {}) }
    : { ...keep, type }
  const { [removeId]: _dropped, ...geometry } = doc.view.geometry
  void _dropped
  const keptGeo = { ...gk, path: serializePath(rings), ...(takeSc && gr.sc ? { sc: gr.sc } : {}) }
  return {
    ok: true,
    doc: {
      map: {
        ...doc.map,
        provinces: doc.map.provinces.filter((p) => p.id !== removeId).map((p) => (p.id === keepId ? merged : p)),
        armyEdges: mergedEdges(doc, 'army', keepId, removeId),
        fleetEdges: mergedEdges(doc, 'fleet', keepId, removeId),
        startUnits: doc.map.startUnits.map((u) => (provOf(u.at) === removeId ? { ...u, at: keepId } : u))
      },
      view: { ...doc.view, geometry: { ...geometry, [keepId]: keptGeo } }
    }
  }
}

/** Перевірка карти: правила рушія плюс геометрія та ізольовані провінції (повідомлення в мові інтерфейсу) */
export function validateDoc(doc: EditorDoc): string[] {
  const errors: string[] = []
  const ids = doc.map.provinces.map((p) => p.id)
  const known = new Set(ids)
  for (const id of ids) if (ids.indexOf(id) !== ids.lastIndexOf(id)) errors.push(t('ed.val.dupId', { id }))
  for (const p of doc.map.provinces) {
    const g = doc.view.geometry[p.id]
    if (!g) errors.push(t('ed.val.noGeometry', { name: provinceName(p), id: p.id }))
    else if (!parsePath(g.path)) errors.push(t('ed.val.badPath', { id: p.id }))
  }
  for (const id of Object.keys(doc.view.geometry)) if (!known.has(id)) errors.push(t('ed.val.orphanGeometry', { id }))
  const connected = new Set<string>()
  for (const [a, b] of [...doc.map.armyEdges, ...doc.map.fleetEdges]) {
    for (const n of [a, b]) {
      if (!known.has(provOf(n))) errors.push(t('ed.val.unknownEdge', { a, b, prov: provOf(n) }))
      connected.add(provOf(n))
    }
  }
  for (const p of doc.map.provinces) if (!p.impassable && !connected.has(p.id)) errors.push(t('ed.val.isolated', { name: provinceName(p), id: p.id }))
  for (const u of doc.map.startUnits) {
    const kind = doc.map.provinces.find((p) => p.id === provOf(u.at))?.type
    if ((u.type === 'army' && kind === 'water') || (u.type === 'fleet' && kind === 'land')) errors.push(t('ed.val.badStartUnit', { unit: t(u.type === 'army' ? 'unit.armyLower' : 'unit.fleetLower'), at: u.at }))
  }
  return [...new Set([...errors, ...validateMap(buildMap(doc.map)).map(tr)])]
}
