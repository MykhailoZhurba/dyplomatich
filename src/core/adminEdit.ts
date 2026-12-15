import { areFriends } from './alliance'
import { provOf } from './map'
import { nextDefaultName } from './unitNames'
import type { GameMap, GameState, Node, PowerId, ProvinceId, UnitType } from './types'

/** Правка стану адміном хоста. Фаза, вибування, переможці й ліміт юнітів не змінюються. */
export type AdminEdit =
  | { t: 'move'; unit: string; to: Node }
  | { t: 'add'; owner: PowerId; type: UnitType; at: Node }
  | { t: 'remove'; unit: string }
  | { t: 'owner'; province: ProvinceId; owner: PowerId | null }

/** Вузли провінції, де може стояти юніт цього типу (флот у розділеній провінції: по вузлу на берег) */
export function standNodes(map: GameMap, type: UnitType, province: ProvinceId): Node[] {
  const p = map.provinces[province]
  if (!p || p.impassable) return []
  if (type === 'army') return p.type === 'water' ? [] : [province]
  return Object.keys(map.fleetAdj).filter((n) => provOf(n) === province)
}

/** Чи можна поставити юніт цієї держави в провінцію: порожньо або лише союзники, і ніхто з самої держави */
export function canPlace(state: GameState, owner: PowerId, province: ProvinceId, ignore?: string): boolean {
  const there = state.units.filter((u) => u.id !== ignore && provOf(u.at) === province)
  return there.every((u) => u.owner !== owner && areFriends(state, owner, u.owner))
}

/** Провінції, куди можна поставити юніт (для підсвітки на карті) */
export function placeOptions(map: GameMap, state: GameState, owner: PowerId, type: UnitType, ignore?: string): Node[] {
  return Object.keys(map.provinces)
    .filter((id) => canPlace(state, owner, id, ignore))
    .flatMap((id) => standNodes(map, type, id))
}

/** Застосовує правку й повертає новий стан. Невалідна правка кидає помилку, вхідний стан не змінюється. */
export function applyAdminEdit(map: GameMap, state: GameState, edit: AdminEdit): GameState {
  switch (edit.t) {
    case 'move': {
      const unit = state.units.find((u) => u.id === edit.unit)
      if (!unit) throw new Error('Такого юніта немає')
      if (unit.at === edit.to) throw new Error('Юніт уже там')
      checkPlace(map, state, unit.owner, unit.type, edit.to, unit.id)
      return { ...state, units: state.units.map((u) => (u.id === unit.id ? { ...u, at: edit.to } : u)) }
    }
    case 'add': {
      if (!map.powers.includes(edit.owner)) throw new Error('Такої держави немає')
      if (state.eliminated.includes(edit.owner)) throw new Error('Держава вибула')
      checkPlace(map, state, edit.owner, edit.type, edit.at)
      const unit = { id: `u${state.nextUnitId}`, owner: edit.owner, type: edit.type, at: edit.at, name: nextDefaultName(state.units, edit.owner, edit.type) }
      return { ...state, units: [...state.units, unit], nextUnitId: state.nextUnitId + 1 }
    }
    case 'remove': {
      const inUnits = state.units.some((u) => u.id === edit.unit)
      const inRetreats = state.retreats.some((r) => r.unit.id === edit.unit)
      if (!inUnits && !inRetreats) throw new Error('Такого юніта немає')
      return {
        ...state,
        units: state.units.filter((u) => u.id !== edit.unit),
        retreats: state.retreats.filter((r) => r.unit.id !== edit.unit)
      }
    }
    case 'owner': {
      const p = map.provinces[edit.province]
      if (!p) throw new Error('Такої провінції немає')
      if (p.type === 'water') throw new Error('Морем ніхто не володіє')
      if (p.impassable) throw new Error('Туди не можна поставити цей юніт')
      if (edit.owner !== null) {
        if (!map.powers.includes(edit.owner)) throw new Error('Такої держави немає')
        if (state.eliminated.includes(edit.owner)) throw new Error('Держава вибула')
      }
      return { ...state, owners: { ...state.owners, [edit.province]: edit.owner } }
    }
  }
}

function checkPlace(map: GameMap, state: GameState, owner: PowerId, type: UnitType, at: Node, ignore?: string): void {
  const province = provOf(at)
  if (!map.provinces[province]) throw new Error('Такої провінції немає')
  if (!standNodes(map, type, province).includes(at)) throw new Error('Туди не можна поставити цей юніт')
  if (!canPlace(state, owner, province, ignore)) throw new Error('Провінцію зайнято')
}
