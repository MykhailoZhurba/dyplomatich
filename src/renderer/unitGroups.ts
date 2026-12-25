import type { GameMap, Order, PowerId, Unit } from '../core'
import { nodeName, t, unitName } from './i18n'

export interface UnitGroup {
  power: PowerId
  units: Unit[]
}

/** Юніти за державами: спершу ваша, далі в порядку карти. Держави без (видимих) юнітів пропускаються */
export function groupUnits(powers: readonly PowerId[], units: readonly Unit[], me?: PowerId | null): UnitGroup[] {
  const order = me ? [me, ...powers.filter((p) => p !== me)] : powers
  return order.map((power) => ({ power, units: units.filter((u) => u.owner === power) })).filter((g) => g.units.length > 0)
}

/** Наказ коротко, без назви самого юніта: «Мув → Пікардія», «Сапмув → 1-а армія» */
export function orderBrief(o: Order | undefined, units: readonly Unit[], map: GameMap): string {
  if (!o) return t('units.noOrder')
  const type = t(`order.type.${o.type}`)
  const unit = (id: string): string => {
    const u = units.find((x) => x.id === id)
    return u ? ` → ${unitName(u)}` : ''
  }
  switch (o.type) {
    case 'hold': return type
    case 'move':
    case 'relocate': return `${type} → ${nodeName(map, o.to)}`
    case 'supportMove':
    case 'supportHold': return `${type}${unit(o.target)}`
    case 'convoy': return `${type}${unit(o.army)} → ${nodeName(map, o.to)}`
  }
}
