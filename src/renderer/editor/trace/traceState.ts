/** Зміни чернетки обведення: чиста логіка без React */
import { MAP_LIMITS } from '../../../shared/mapCheck'
import { traceEn } from '../../i18n/trace.en'
import { traceUk } from '../../i18n/trace.uk'
import { innerPoint } from '../../../shared/mapTrace/labelSpot'
import { regionAt } from '../../../shared/mapTrace/regions'
import { regionStats, type Stats } from '../../../shared/mapTrace/stats'
import { MIN_REGION_AREA, type Kind, type Mark, type Pt, type Regions, type TraceDoc, type TracePower, type TracedProvince } from '../../../shared/mapTrace/types'
import { freeColor } from '../powerEdit'

export type Fields = Omit<Mark, 'at'>
export type Brush = 'sea' | 'neutral' | 'blocked' | 'sc' | 'army' | 'fleet' | { power: string }
/** Пензлі, що фарбують саму ділянку, а не ставлять на неї щось */
export const isArea = (brush: Brush): boolean => typeof brush === 'object' || brush === 'sea' || brush === 'neutral' || brush === 'blocked'
/** Площа, з якої починає «Знайти межі»: на полотні 1700 така ділянка менша за значок юніта */
export const DETECT_MIN_AREA = 400

export type BrushHint = 'scSea' | 'unitSea' | 'unitOwner' | 'fleetInland' | 'blocked'

const fill = (text: string, n: number): string => text.replace('{n}', String(n))

/** Назва провінції, яку гравець не назвав: потрапляє в карту обома мовами. У непрохідної землі вона одна на всіх */
export const fallbackName = (n: number, kind: Kind): { name: string; nameEn: string } => {
  const key = `trace.fallback.${kind}` as const
  return { name: fill(traceUk[key], n), nameEn: fill(traceEn[key], n) }
}

export function newPower(powers: TracePower[]): TracePower {
  let n = 1
  while (powers.some((p) => p.id === `P${n}`)) n++
  return {
    id: `P${n}`,
    name: fill(traceUk['trace.fallback.power'], n),
    nameEn: fill(traceEn['trace.fallback.power'], n),
    color: freeColor(powers.map((p) => p.color))
  }
}

export function newTraceDoc(width: number, height: number): TraceDoc {
  const first = newPower([])
  return { v: 1, width, height, sensitivity: null, minArea: MIN_REGION_AREA, strokes: [], marks: [], joins: [], powers: [first, newPower([first])] }
}

export const addPower = (doc: TraceDoc): TraceDoc =>
  doc.powers.length >= MAP_LIMITS.powersMax ? doc : { ...doc, powers: [...doc.powers, newPower(doc.powers)] }

/** Нова назва від гравця замінює й англійську: чужий переклад до неї не пасує */
export function setPower(doc: TraceDoc, id: string, patch: { name?: string; color?: string }): TraceDoc {
  const powers = doc.powers.map((p) => {
    if (p.id !== id) return p
    const next = { ...p, ...patch }
    if (patch.name !== undefined) delete next.nameEn
    return next
  })
  return { ...doc, powers }
}

/** Видаляє державу; її землі стають нейтральними, юніти зникають */
export function removePower(doc: TraceDoc, id: string): TraceDoc {
  if (doc.powers.length <= MAP_LIMITS.powersMin) return doc
  const marks = doc.marks.map((m) => {
    if (m.owner !== id) return m
    const { owner: _o, unit: _u, ...rest } = m
    void _o
    void _u
    return rest
  })
  return { ...doc, powers: doc.powers.filter((p) => p.id !== id), marks }
}

/**
 * Задає поля ділянці під точкою: усі її позначки зливаються в одну (точка найпершої),
 * нова стає далеко від меж, щоб пережити їх зміну. Поле зі значенням undefined прибирається.
 */
export function markRegion(doc: TraceDoc, regions: Regions, at: Pt, patch: Fields, stats: Stats = regionStats(regions)): TraceDoc {
  const region = regionAt(regions, at)
  const own: Mark[] = []
  const others: Mark[] = []
  for (const mark of doc.marks) (regionAt(regions, mark.at) === region ? own : others).push(mark)
  let fields: Fields = {}
  for (const mark of own) fields = { ...fields, ...mark }
  const entries = Object.entries({ ...fields, ...patch }).filter(([k, v]) => k !== 'at' && v !== undefined && v !== false && v !== '')
  if (entries.length === 0) return own.length ? { ...doc, marks: others } : doc
  const spot = own[0]?.at ?? innerPoint(regions, stats, region).at
  return { ...doc, marks: [...others, { ...(Object.fromEntries(entries) as Fields), at: spot }] }
}

/** Клік пензлем по ділянці. `provinces[i]` описує ділянку з номером i, `coastal` каже, чи є море поруч */
export function applyBrush(
  doc: TraceDoc, regions: Regions, provinces: TracedProvince[], at: Pt, brush: Brush, coastal: () => boolean, stats?: Stats
): { doc: TraceDoc; hint?: BrushHint } {
  const p = provinces[regionAt(regions, at)]!
  const set = (patch: Fields): TraceDoc => markRegion(doc, regions, at, patch, stats)
  const land: Fields = { water: undefined, impassable: undefined }
  const bare: Fields = { ...land, owner: undefined, supplyCenter: undefined, unit: undefined }
  if (brush === 'sea') return { doc: set(p.water ? land : { ...bare, water: true }) }
  if (brush === 'blocked') return { doc: set(p.impassable ? land : { ...bare, impassable: true }) }
  if (brush === 'neutral') return { doc: set({ ...land, owner: undefined, unit: undefined }) }
  if (typeof brush === 'object') return { doc: set({ ...land, owner: brush.power }) }
  if (p.impassable) return { doc, hint: 'blocked' }
  if (brush === 'sc') return p.water ? { doc, hint: 'scSea' } : { doc: set({ supplyCenter: !p.supplyCenter }) }
  if (p.water) return { doc, hint: 'unitSea' }
  if (!p.owner) return { doc, hint: 'unitOwner' }
  const unit = p.unit === brush ? undefined : brush
  return { doc: set({ unit }), ...(unit === 'fleet' && !coastal() ? { hint: 'fleetInland' as const } : {}) }
}

/** Пензель моря, землі, непрохідної землі чи держави по кількох ділянках одразу (`targets` це їхні номери) */
export function paintRegions(doc: TraceDoc, regions: Regions, provinces: TracedProvince[], targets: number[], brush: Brush): TraceDoc {
  const stats = regionStats(regions)
  return targets.reduce((next, i) => {
    // повторний клік повертає звичайну землю, а тут пензель лише додає
    if ((brush === 'sea' && provinces[i]!.water) || (brush === 'blocked' && provinces[i]!.impassable)) return next
    return applyBrush(next, regions, provinces, innerPoint(regions, stats, i).at, brush, () => true, stats).doc
  }, doc)
}
