/** Ділянки та позначки гравця в провінції */
import { regionAt } from './regions'
import { regionStats } from './stats'
import type { Kind, Mark, Regions, TraceDoc, TracedProvince } from './types'

type Fields = Omit<Mark, 'at'>
type Fallback = (n: number, kind: Kind) => { name: string; nameEn?: string }

const ID_LETTER: Record<Kind, string> = { land: 'p', sea: 's', blocked: 'x' }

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
  const total: Record<Kind, number> = { land: 0, sea: 0, blocked: 0 }
  return merged(regions, doc.marks).map((mark) => {
    const kind: Kind = mark.water ? 'sea' : mark.impassable ? 'blocked' : 'land'
    const n = ++total[kind]
    // власна назва без англійської не отримує чужу англійську від запасної
    const named = mark.name ? { name: mark.name, nameEn: mark.nameEn } : fallbackName(n, kind)
    const nameEn = mark.nameEn ?? named.nameEn
    const owner = kind === 'land' && mark.owner !== undefined && powers.has(mark.owner) ? mark.owner : undefined
    return {
      id: `${ID_LETTER[kind]}${n}`,
      name: named.name,
      ...(nameEn ? { nameEn } : {}),
      water: kind === 'sea',
      ...(kind === 'blocked' ? { impassable: true } : {}),
      ...(owner ? { owner } : {}),
      supplyCenter: kind === 'land' && mark.supplyCenter === true,
      ...(owner && mark.unit ? { unit: mark.unit } : {})
    }
  })
}

/** Нічиї озера й острівці, з усіх боків оточені непрохідною землею: туди ніхто не дістанеться. Номери ділянок */
export function enclosed(regions: Regions, provinces: TracedProvince[]): number[] {
  const { shared } = regionStats(regions)
  const open = (p: TracedProvince): boolean => !p.impassable && !p.owner && !p.supplyCenter
  return provinces.flatMap((p, i) => {
    if (!open(p)) return []
    const near = provinces.filter((_, o) => o !== i && shared(i, o) > 0)
    return near.length && near.every((o) => o.impassable) ? [i] : []
  })
}

/** Непрохідні ділянки з однаковою назвою стають однією провінцією: усе поза грою має один підпис, а не десятки */
export function joinBlocked(regions: Regions, provinces: TracedProvince[]): { regions: Regions; provinces: TracedProvince[] } {
  const kept: TracedProvince[] = []
  const blocked = new Map<string, number>()
  const next = provinces.map((p) => {
    const same = p.impassable ? blocked.get(p.name) : undefined
    if (same !== undefined) return same
    if (p.impassable) blocked.set(p.name, kept.length)
    return kept.push(p) - 1
  })
  if (kept.length === provinces.length) return { regions, provinces }
  return { regions: { ...regions, count: kept.length, labels: regions.labels.map((l) => next[l]!) }, provinces: kept }
}
