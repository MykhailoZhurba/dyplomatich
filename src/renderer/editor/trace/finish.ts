/** Готова карта з обведення, перевірена так само, як файл карти */
import { MAP_LIMITS, parseMapBundle, type ParsedBundle } from '../../../shared/mapCheck'
import { buildTracedMap } from '../../../shared/mapTrace/build'
import { joinBlocked, tracedProvinces } from '../../../shared/mapTrace/provinces'
import type { Regions, TraceDoc } from '../../../shared/mapTrace/types'
import { fallbackName } from './traceState'

export function finishTrace(regions: Regions, doc: TraceDoc): ParsedBundle {
  // ліміт перевіряємо до побудови: з тисячами ділянок вона зависла б
  if (regions.count > MAP_LIMITS.provinces) return { ok: false, issue: { code: 'tooManyProvinces', params: { max: MAP_LIMITS.provinces } } }
  const marks = doc.marks.map((m) => (m.name === undefined ? m : { ...m, name: m.name.trim() }))
  const powers = doc.powers.map((p) => ({ ...p, name: p.name.trim() }))
  const map = joinBlocked(regions, tracedProvinces(regions, { ...doc, marks }, fallbackName))
  return parseMapBundle(buildTracedMap(map.regions, map.provinces, powers, 'traced'))
}
