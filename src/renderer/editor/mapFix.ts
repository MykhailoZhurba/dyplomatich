import { provOf, type MapDef } from '../../core'
import { checkPlayable, type MapIssue } from '../../shared/mapCheck'
import type { EditorDoc } from './mapEdit'
import { freePowerColor } from './powerEdit'

type Edge = [string, string]
type Province = MapDef['provinces'][number]

const withMap = (doc: EditorDoc, patch: Partial<MapDef>): EditorDoc => ({ ...doc, map: { ...doc.map, ...patch } })
const str = (issue: MapIssue, key: string): string => String(issue.params?.[key] ?? '')

/** Прибирає петлі й повтори ребер (a–b і b–a це одне ребро) */
function cleanEdges(edges: Edge[]): Edge[] {
  const seen = new Set<string>()
  return edges.filter(([a, b]) => {
    if (provOf(a) === provOf(b)) return false
    const key = a < b ? `${a}|${b}` : `${b}|${a}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Помилки рушія: ребра в нікуди, юніти невідомих держав, ТЦК і власники там, де їх бути не може */
function fixEngine(doc: EditorDoc): EditorDoc {
  const byId = new Map(doc.map.provinces.map((p) => [p.id, p]))
  const powers = new Set(doc.map.powers)
  const blocked = (n: string) => byId.get(provOf(n))?.impassable === true
  const known = (n: string) => byId.has(provOf(n)) && !blocked(n)
  const typeFix = new Map<string, Province['type']>()
  const typeOf = (n: string) => typeFix.get(provOf(n)) ?? byId.get(provOf(n))?.type
  const armyOk = (e: Edge) => e.every((n) => known(n) && !n.includes('/') && typeOf(n) !== 'water')
  const fleetOk = (e: Edge) => e.every((n) => known(n) && typeOf(n) !== 'land')

  // Тип не пасує до ребер (море з армійськими ребрами, суходіл із флотськими). Якщо такі ребра не можна
  // перенести в інший вид, не втрачаємо сусідів, а робимо провінцію узбережжям: тоді чинні всі її ребра
  for (const p of doc.map.provinces) {
    if (p.impassable || p.type === 'coast') continue
    const own = p.type === 'water' ? doc.map.armyEdges : doc.map.fleetEdges
    const other = p.type === 'water' ? fleetOk : armyOk
    const mine = own.filter((e) => e.some((n) => provOf(n) === p.id) && known(e[0]) && known(e[1]))
    if (mine.some((e) => !other(e))) typeFix.set(p.id, 'coast')
  }

  const provinces = doc.map.provinces.map((p0): Province => {
    const p = typeFix.has(p0.id) ? { ...p0, type: typeFix.get(p0.id)! } : p0
    const bad = p.impassable || p.type === 'water'
    if (!bad && (!p.initialOwner || powers.has(p.initialOwner))) return p
    const next = { ...p }
    if (bad) next.supplyCenter = false
    if (bad || !powers.has(next.initialOwner ?? '')) delete next.initialOwner
    return next
  })
  // Решту ребер не того виду переносимо: армійське ребро моря стає флотським, флотське ребро суходолу армійським
  const armyEdges: Edge[] = []
  const fleetEdges: Edge[] = []
  for (const e of doc.map.armyEdges) (armyOk(e) ? armyEdges : fleetOk(e) ? fleetEdges : []).push(e)
  for (const e of doc.map.fleetEdges) (fleetOk(e) ? fleetEdges : armyOk(e) ? armyEdges : []).push(e)
  const startUnits = doc.map.startUnits.filter((u) => powers.has(u.owner) && byId.has(provOf(u.at)))
  return withMap(doc, { provinces, armyEdges: cleanEdges(armyEdges), fleetEdges: cleanEdges(fleetEdges), startUnits })
}

/**
 * Виправлення однієї проблеми перевірки. Повертає новий документ або null,
 * якщо автоматично виправити не можна (потрібно намалювати контур, додати сусідів тощо).
 */
export function fixIssue(doc: EditorDoc, issue: MapIssue): EditorDoc | null {
  const { map, view } = doc
  const byId = new Map(map.provinces.map((p) => [p.id, p]))
  switch (issue.code) {
    case 'orphanGeometry': {
      const geometry = { ...view.geometry }
      delete geometry[str(issue, 'id')]
      return { ...doc, view: { ...view, geometry } }
    }
    case 'noPowerLook': {
      const id = str(issue, 'id')
      return { ...doc, view: { ...view, powers: { ...view.powers, [id]: { name: id, color: freePowerColor(doc) } } } }
    }
    case 'noPowerName': {
      const id = str(issue, 'id')
      const old = view.powers[id]
      if (!old) return null
      return { ...doc, view: { ...view, powers: { ...view.powers, [id]: { ...old, name: old.nameEn?.trim() || id } } } }
    }
    case 'unknownEdge': {
      const known = (n: string) => byId.has(provOf(n))
      return withMap(doc, { armyEdges: map.armyEdges.filter((e) => e.every(known)), fleetEdges: map.fleetEdges.filter((e) => e.every(known)) })
    }
    case 'badShore': {
      // Береги лишаються лише у флоту в прибережній провінції; решта ребер веде до всієї провінції
      const node = str(issue, 'node')
      const whole = (n: string) => (n === node ? provOf(n) : n)
      const fleetWhole = (n: string) => (n === node && byId.get(provOf(n))?.type !== 'coast' ? provOf(n) : n)
      return withMap(doc, {
        armyEdges: cleanEdges(map.armyEdges.map((e) => e.map(whole) as Edge)),
        fleetEdges: cleanEdges(map.fleetEdges.map((e) => e.map(fleetWhole) as Edge))
      })
    }
    case 'noHomeCenter': {
      // Рідним ТЦК стає провінція стартового юніта держави, інакше будь-яка її провінція
      const power = str(issue, 'power')
      const unitProv = map.startUnits.find((u) => u.owner === power && byId.get(provOf(u.at))?.type !== 'water')
      const target = (unitProv && byId.get(provOf(unitProv.at))) ?? map.provinces.find((p) => p.initialOwner === power && p.type !== 'water' && !p.impassable)
      if (!target || (target.initialOwner && target.initialOwner !== power)) return null
      return withMap(doc, { provinces: map.provinces.map((p) => (p.id === target.id ? { ...p, supplyCenter: true, initialOwner: power } : p)) })
    }
    case 'noStartUnit': {
      // Армія на першому рідному ТЦК без юніта
      const power = str(issue, 'power')
      const taken = new Set(map.startUnits.map((u) => provOf(u.at)))
      const home = map.provinces.find((p) => p.supplyCenter && p.initialOwner === power && p.type !== 'water' && !taken.has(p.id))
      if (!home) return null
      return withMap(doc, { startUnits: [...map.startUnits, { owner: power, type: 'army', at: home.id }] })
    }
    case 'badStartUnit': {
      // Армія в морі стає флотом, флот на суходолі армією
      const at = str(issue, 'at')
      return withMap(doc, {
        startUnits: map.startUnits.map((u) => (u.at !== at ? u : u.type === 'army' ? { ...u, type: 'fleet' } : { ...u, type: 'army', at: provOf(at) }))
      })
    }
    case 'startNotHome': {
      // Юніт переходить до держави, якій належить провінція
      const at = str(issue, 'at')
      const owner = byId.get(provOf(at))?.initialOwner
      if (!owner) return null
      return withMap(doc, { startUnits: map.startUnits.map((u) => (u.at === at ? { ...u, owner } : u)) })
    }
    case 'startDup': {
      // Лишається перший юніт у провінції
      const prov = provOf(str(issue, 'at'))
      let kept = false
      return withMap(doc, {
        startUnits: map.startUnits.filter((u) => {
          if (provOf(u.at) !== prov) return true
          if (kept) return false
          kept = true
          return true
        })
      })
    }
    case 'engine':
      return fixEngine(doc)
    default:
      return null
  }
}

/** Чи має проблема автоматичне виправлення, яке справді щось змінює */
export function canFix(doc: EditorDoc, issue: MapIssue): boolean {
  const next = fixIssue(doc, issue)
  return next !== null && JSON.stringify(next) !== JSON.stringify(doc)
}

/** Виправляє все, що можна, за кілька проходів (одне виправлення може відкрити інше). Повертає новий документ. */
export function fixAll(doc: EditorDoc): EditorDoc {
  let cur = doc
  for (let pass = 0; pass < 5; pass++) {
    const before = JSON.stringify(cur)
    for (const issue of checkPlayable(cur.map, cur.view)) cur = fixIssue(cur, issue) ?? cur
    if (JSON.stringify(cur) === before) break
  }
  return cur
}
