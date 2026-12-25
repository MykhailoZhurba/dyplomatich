/** Ділянки та позначки гравця в провінції */
import { regionAt } from './regions'
import type { Mark, Regions, TraceDoc, TracedProvince } from './types'

type Fields = Omit<Mark, 'at'>
type Fallback = (n: number, water: boolean) => { name: string; nameEn?: string }

/** Позначки однієї ділянки складаються по полях: пізніша перемагає лише там, де щось задає */
function merged(regions: Regions, marks: Mark[]): Fields[] {
  const fields: Fields[] = Array.from({ length: regions.count }, () => ({}))
  for (const { at, ...mark } of marks) {
    const given = Object.fromEntries(Object.entries(mark).filter(([, v]) => v !== undefined))
    const i = regionAt(regions, at)
    fields[i] = { ...fields[i], ...given }
  }
  return fields
}

export function tracedProvinces(regions: Regions, doc: TraceDoc, fallbackName: Fallback): TracedProvince[] {
  const powers = new Set(doc.powers.map((p) => p.id))
  let land = 0
  let sea = 0
  return merged(regions, doc.marks).map((mark) => {
    const water = mark.water === true
    const n = water ? ++sea : ++land
    // власна назва без англійської не отримує чужу англійську від запасної
    const named = mark.name ? { name: mark.name, nameEn: mark.nameEn } : fallbackName(n, water)
    const nameEn = mark.nameEn ?? named.nameEn
    const owner = !water && mark.owner !== undefined && powers.has(mark.owner) ? mark.owner : undefined
    return {
      id: `${water ? 's' : 'p'}${n}`,
      name: named.name,
      ...(nameEn ? { nameEn } : {}),
      water,
      ...(owner ? { owner } : {}),
      supplyCenter: !water && mark.supplyCenter === true,
      ...(owner && mark.unit ? { unit: mark.unit } : {})
    }
  })
}
