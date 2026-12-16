import type { GameMap, SummaryEvent, SummaryUnit } from '../core'
import { nodeName, powerName, provinceName, t, unitName } from './i18n'
import type { MapView } from './mapData'

/** Текст одного рядка підсумку ходу в поточній мові */
export function describeEvent(map: GameMap, view: MapView, e: SummaryEvent): string {
  const power = (p: string | null | undefined): string => (p ? powerName(view.powers[p], p) : t('summary.neutral'))
  const node = (n: string | undefined): string => (n ? nodeName(map, n) : '')
  const prov = (id: string | undefined): string => {
    const p = id ? map.provinces[id] : undefined
    return p ? provinceName(p) : (id ?? '')
  }
  const unit = (u: SummaryUnit | undefined): string => (u ? unitName(u) : '')
  const common = { unit: unit(e.unit), power: power(e.power), from: node(e.from), to: node(e.to) }
  switch (e.kind) {
    case 'victory':
      return t(e.drawn ? 'summary.row.draw' : 'summary.row.victory', { winners: (e.winners ?? []).map((p) => power(p)).join(', ') })
    case 'eliminated':
      return t('summary.row.eliminated', { power: power(e.power) })
    case 'allianceBroken':
      return t('summary.row.allianceBroken', { a: power(e.power), b: power(e.other) })
    case 'dislodged':
      return t(e.other ? 'summary.row.dislodgedBy' : 'summary.row.dislodged', { ...common, attackFrom: prov(e.attackFrom), by: power(e.other) })
    case 'failed':
      return t(`summary.row.failed.${e.reason ?? 'invalid'}`, { ...common, order: e.order ? t(`order.type.${e.order}`) : '' })
    case 'destroyed':
      return t('summary.row.destroyed', common)
    case 'captured':
    case 'painted':
      return t(`summary.row.${e.kind}`, { province: prov(e.province), from: power(e.other), to: power(e.power) })
    case 'built':
      return t('summary.row.built', { ...common, at: common.to })
    case 'disbanded':
      return t('summary.row.disbanded', common)
    case 'retreat':
      return t('summary.row.retreat', common)
    case 'move':
      return t('summary.row.move', common)
  }
}
