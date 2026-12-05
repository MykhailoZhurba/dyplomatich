import type { GameMap, Order, Unit } from './types'
import { neighborProvinces, provOf } from './map'

/** Чи йде армія через конвой: не сусідня ціль або явний прапорець */
export function isConvoyMove(map: GameMap, unit: Unit, order: Extract<Order, { type: 'move' | 'relocate' }>): boolean {
  if (unit.type !== 'army' || order.type !== 'move') return false
  return order.convoy === true || !(map.armyAdj[unit.at] ?? []).includes(provOf(order.to))
}

/**
 * Статична перевірка наказу (без огляду на інші накази).
 * Повертає текст помилки або null. Невалідний наказ рушій вважає Hold.
 */
export function validateOrder(
  map: GameMap,
  unit: Unit,
  order: Order,
  units: Map<string, Unit>,
  friends: (a: string, b: string) => boolean = (a, b) => a === b
): string | null {
  switch (order.type) {
    case 'hold':
      return null
    case 'move':
    case 'relocate': {
      const toProv = map.provinces[provOf(order.to)]
      if (!toProv) return 'Немає такої провінції'
      if (provOf(order.to) === provOf(unit.at)) return 'Юніт уже в цій провінції'
      if (unit.type === 'fleet') {
        return (map.fleetAdj[unit.at] ?? []).includes(order.to) ? null : 'Флот не може піти туди'
      }
      if (order.to !== toProv.id) return 'Армія ходить у провінцію, а не на берег'
      if (toProv.type === 'water') return 'Армія не може йти в море'
      if (!isConvoyMove(map, unit, order)) {
        return order.type === 'relocate' && !(map.armyAdj[unit.at] ?? []).includes(toProv.id) ? 'Переміщення лише в сусідню провінцію' : null
      }
      const from = map.provinces[provOf(unit.at)]
      return from?.type === 'coast' && toProv.type === 'coast' ? null : 'Конвой лише між прибережними провінціями'
    }
    case 'supportMove': {
      const target = units.get(order.target)
      if (!target || target.id === unit.id) return 'Немає кого підтримувати'
      // Сапмув лише для своїх і союзних юнітів. Куди йде підтримуваний, береться з його мува під час розрахунку
      return target.owner === unit.owner || friends(unit.owner, target.owner) ? null : 'Сапмув можна дати лише своєму чи союзному юніту'
    }
    case 'supportHold': {
      const target = units.get(order.target)
      if (!target || target.id === unit.id) return 'Немає кого підтримувати'
      return neighborProvinces(map, unit).includes(provOf(target.at)) ? null : 'Підтримуючий юніт не межує з підтримуваним'
    }
    case 'convoy': {
      const army = units.get(order.army)
      if (unit.type !== 'fleet' || map.provinces[provOf(unit.at)]?.type !== 'water') return 'Конвоювати може лише флот у морі'
      if (!army || army.type !== 'army') return 'Конвоювати можна лише армію'
      return map.provinces[order.to]?.type === 'coast' ? null : 'Висадка лише в прибережну провінцію'
    }
  }
}
