import { provOf, type Province } from '../../core'
import { MAP_LIMITS } from '../../shared/mapCheck'
import { t } from '../i18n'
import type { EditorDoc, EditResult } from './mapEdit'

/**
 * Розділені береги неявні: провінція типу coast без звичайного флотського вузла, лише з вузлами `id/суфікс`
 * у fleetEdges і startUnits[].at. Тож берег без ребер і юніта на карті не існує (редактор тримає такі «чернетки» окремо).
 */
export const COAST_SUFFIX = /^[a-z0-9]{1,4}$/
export const COAST_HINTS = ['nc', 'sc', 'ec', 'wc'] as const

type Edge = [string, string]
const node = (id: string, suffix: string) => `${id}/${suffix}`
const suffixOf = (n: string) => n.split('/')[1]
const isOf = (n: string, id: string) => provOf(n) === id
const sameEdge = (e: Edge, a: string, b: string) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a)
const withFleet = (doc: EditorDoc, fleetEdges: Edge[]): EditorDoc => ({ ...doc, map: { ...doc.map, fleetEdges } })
const fail = (error: string): EditResult => ({ ok: false, error })

type CoastNames = NonNullable<Province['coastNames']>

/** Замінює назви берегів провінції; порожній набір прибирає ключ, щоб файл (і id власної карти) не змінювався */
function withCoastNames(doc: EditorDoc, id: string, names: CoastNames): EditorDoc {
  const provinces = doc.map.provinces.map((p) => {
    if (p.id !== id) return p
    const rest: Province = { ...p }
    delete rest.coastNames
    return Object.keys(names).length ? { ...rest, coastNames: names } : rest
  })
  return { ...doc, map: { ...doc.map, provinces } }
}

const coastNamesOf = (doc: EditorDoc, id: string): CoastNames => doc.map.provinces.find((p) => p.id === id)?.coastNames ?? {}
const without = (names: CoastNames, suffix: string): CoastNames => Object.fromEntries(Object.entries(names).filter(([k]) => k !== suffix))
const clip = (s: string): string => [...s.trim()].slice(0, MAP_LIMITS.nameLength).join('')

/** Задає назву берега (українську й англійську); порожні обидві прибирають назву, порожня англійська ключ `nameEn` */
export function setCoastName(doc: EditorDoc, id: string, suffix: string, name: string, nameEn: string): EditorDoc {
  const others = without(coastNamesOf(doc, id), suffix)
  const [uk, en] = [clip(name), clip(nameEn)]
  return withCoastNames(doc, id, uk ? { ...others, [suffix]: en ? { name: uk, nameEn: en } : { name: uk } } : others)
}

/** Береги провінції, видимі в даних (за флотськими ребрами й стартовими юнітами), за абеткою */
export function listCoasts(doc: EditorDoc, id: string): string[] {
  const found = new Set<string>()
  for (const n of [...doc.map.fleetEdges.flat(), ...doc.map.startUnits.map((u) => u.at)]) {
    const s = suffixOf(n)
    if (s && isOf(n, id)) found.add(s)
  }
  return [...found].sort()
}

/** Вузли, з якими з'єднаний берег флотським ребром */
export function coastNeighbors(doc: EditorDoc, id: string, suffix: string): string[] {
  const me = node(id, suffix)
  return doc.map.fleetEdges.filter((e) => e.includes(me)).map((e) => (e[0] === me ? e[1] : e[0]))
}

/** Підказки суфіксів, яких у провінції ще немає */
export function suggestSuffix(doc: EditorDoc, id: string, extra: string[] = []): string {
  const have = new Set([...listCoasts(doc, id), ...extra])
  return COAST_HINTS.find((h) => !have.has(h)) ?? ''
}

function checkSuffix(doc: EditorDoc, id: string, suffix: string, extra: string[]): string | null {
  if (!COAST_SUFFIX.test(suffix)) return t('ed.err.coastSuffix')
  if (listCoasts(doc, id).includes(suffix) || extra.includes(suffix)) return t('ed.err.coastTaken', { suffix })
  return null
}

/** Усі цілопровінційні флотські ребра й стартовий флот `id` переходять на берег `suffix` */
function toCoast(doc: EditorDoc, id: string, suffix: string): EditorDoc {
  const to = node(id, suffix)
  const fleetEdges = doc.map.fleetEdges.map((e) => e.map((n) => (n === id ? to : n)) as Edge)
  const startUnits = doc.map.startUnits.map((u) => (u.at === id && u.type === 'fleet' ? { ...u, at: to } : u))
  return { ...doc, map: { ...doc.map, fleetEdges, startUnits } }
}

/**
 * Додає берег. Перший берег розділяє провінцію: всі її цілопровінційні флотські ребра й стартовий флот
 * переходять на нього. Наступні берега ребер не мають, тож у даних з'являються лише з першим ребром (`pending` це чернетки редактора).
 */
export function addCoast(doc: EditorDoc, id: string, suffix: string, pending: string[] = []): EditResult {
  const prov = doc.map.provinces.find((p) => p.id === id)
  if (!prov || prov.type !== 'coast') return fail(t('ed.err.coastNotCoast'))
  const bad = checkSuffix(doc, id, suffix, pending)
  if (bad) return fail(bad)
  return { ok: true, doc: listCoasts(doc, id).length === 0 ? toCoast(doc, id, suffix) : doc }
}

/** Перейменовує суфікс берега в ребрах і стартових юнітах */
export function renameCoast(doc: EditorDoc, id: string, from: string, to: string): EditResult {
  if (!listCoasts(doc, id).includes(from)) return fail(t('ed.err.coastUnknown'))
  if (from === to) return { ok: true, doc }
  const bad = checkSuffix(doc, id, to, [])
  if (bad) return fail(bad)
  const [a, b] = [node(id, from), node(id, to)]
  const swap = (n: string) => (n === a ? b : n)
  const carried = coastNamesOf(doc, id)[from]
  const others = without(coastNamesOf(doc, id), from)
  const named = withCoastNames(doc, id, carried ? { ...others, [to]: carried } : others)
  return {
    ok: true,
    doc: {
      ...named,
      map: {
        ...named.map,
        fleetEdges: doc.map.fleetEdges.map((e) => [swap(e[0]), swap(e[1])] as Edge),
        startUnits: doc.map.startUnits.map((u) => ({ ...u, at: swap(u.at) }))
      }
    }
  }
}

/**
 * Видаляє берег разом з його ребрами; юніт на ньому переходить на інший берег.
 * Останній берег перетворює провінцію назад на цілу: його ребра стають цілопровінційними (без дублікатів і петель).
 */
export function removeCoast(doc: EditorDoc, id: string, suffix: string): EditResult {
  const coasts = listCoasts(doc, id)
  if (!coasts.includes(suffix)) return fail(t('ed.err.coastUnknown'))
  const gone = node(id, suffix)
  const other = coasts.find((c) => c !== suffix)
  const startUnits = doc.map.startUnits.map((u) => (u.at === gone ? { ...u, at: other ? node(id, other) : id } : u))
  const touching = (e: Edge) => e.includes(gone)
  const fleetEdges: Edge[] = []
  for (const e of doc.map.fleetEdges) {
    if (!touching(e)) { fleetEdges.push(e); continue }
    if (other) continue
    const whole = e.map((n) => (n === gone ? id : n)) as Edge
    if (provOf(whole[0]) === provOf(whole[1]) || fleetEdges.some((x) => sameEdge(x, whole[0], whole[1]))) continue
    fleetEdges.push(whole)
  }
  const named = withCoastNames(doc, id, without(coastNamesOf(doc, id), suffix))
  return { ok: true, doc: { ...named, map: { ...named.map, fleetEdges, startUnits } } }
}

/**
 * Перемикає флотське ребро між берегом `id/suffix` і вузлом `target` (ціла провінція чи інший берег).
 * Якщо в провінції ще немає розділених берегів, її цілі ребра спершу переходять на цей берег.
 */
export function toggleCoastEdge(doc: EditorDoc, id: string, suffix: string, target: string): EditResult {
  const prov = doc.map.provinces.find((p) => p.id === id)
  const other = doc.map.provinces.find((p) => p.id === provOf(target))
  if (!prov || prov.type !== 'coast') return fail(t('ed.err.coastNotCoast'))
  if (!COAST_SUFFIX.test(suffix)) return fail(t('ed.err.coastSuffix'))
  if (!other || other.type === 'land' || other.id === id) return fail(t('ed.err.coastTarget'))
  const base = listCoasts(doc, id).length === 0 ? toCoast(doc, id, suffix) : doc
  const me = node(id, suffix)
  const edges = base.map.fleetEdges
  const has = edges.some((e) => sameEdge(e, me, target))
  const next = withFleet(base, has ? edges.filter((e) => !sameEdge(e, me, target)) : [...edges, [me, target]])
  // Берег без ребер у даних не існує, тож його назва не лишається
  const alive = new Set(listCoasts(next, id))
  const kept = Object.fromEntries(Object.entries(coastNamesOf(next, id)).filter(([k]) => alive.has(k)))
  return { ok: true, doc: withCoastNames(next, id, kept) }
}
