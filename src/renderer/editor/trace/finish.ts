/** Готова карта з обведення, перевірена так само, як файл карти */
import { MAP_LIMITS, parseMapBundle, type ParsedBundle } from '../../../shared/mapCheck'
import { buildTracedMap } from '../../../shared/mapTrace/build'
import { enclosed, joinBlocked, tracedProvinces } from '../../../shared/mapTrace/provinces'
import type { Regions, TraceDoc } from '../../../shared/mapTrace/types'
import { fallbackName, paintRegions } from './traceState'

export function finishTrace(regions: Regions, doc: TraceDoc): ParsedBundle {
  // ліміт перевіряємо до побудови: з тисячами ділянок вона зависла б
  if (regions.count > MAP_LIMITS.provinces) return { ok: false, issue: { code: 'tooManyProvinces', params: { max: MAP_LIMITS.provinces } } }
  const describe = (d: TraceDoc) => tracedProvinces(regions, d, fallbackName)
  const named = { ...doc, marks: doc.marks.map((m) => (m.name === undefined ? m : { ...m, name: m.name.trim() })) }
  const drawn = describe(named)
  const reachable = paintRegions(named, regions, drawn, enclosed(regions, drawn), 'blocked')
  const powers = doc.powers.map((p) => ({ ...p, name: p.name.trim() }))
  const map = joinBlocked(regions, describe(reachable))
  return parseMapBundle(buildTracedMap(map.regions, map.provinces, powers, 'traced'))
}
