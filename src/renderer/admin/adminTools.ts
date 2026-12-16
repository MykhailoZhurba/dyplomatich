import type { AdminEdit, GameMap, GameState, Node, Order, PowerId, ProvinceId, Unit, UnitType } from '../../core'
import { canPlace, placeOptions, provOf, standNodes } from '../../core'
import type { AdminInfo } from '../../shared/api'
import { provinceName, t, unitName } from '../i18n'

export type Tool = 'view' | 'move' | 'add' | 'remove' | 'owner'

export interface ToolState {
  tool: Tool
  /** Вибраний юніт для «Перестановки» */
  unit?: string
  /** Для «Додати» і «Власник»: держава пензля (null: нейтральна) */
  owner: PowerId | null
  type: UnitType
  /** Провінція з кількома берегами: чекаємо вибору берега в панелі */
  coast?: { province: ProvinceId; nodes: Node[] }
}

/** Стан для адмін-карти: вигляд хоста (у тумані повний стан), але з повними таємними союзами */
export const adminState = (view: GameState, info: AdminInfo): GameState => ({ ...(info.state ?? view), alliances: info.alliances, proposals: info.proposals })

const provinces = (nodes: Node[]): ProvinceId[] => [...new Set(nodes.map(provOf))]

/** Провінції, які підсвічує поточний інструмент */
export function toolTargets(map: GameMap, state: GameState, ts: ToolState): ProvinceId[] {
  if (ts.tool === 'move') {
    const u = state.units.find((x) => x.id === ts.unit)
    return u ? provinces(placeOptions(map, state, u.owner, u.type, u.id).filter((n) => n !== u.at)) : []
  }
  if (ts.tool === 'add') return ts.owner ? provinces(placeOptions(map, state, ts.owner, ts.type)) : []
  if (ts.tool === 'owner') return Object.values(map.provinces).filter((p) => p.type !== 'water' && !p.impassable).map((p) => p.id)
  return []
}

/** Правка для вибраного вузла, або null, якщо інструмент її не дає */
function editFor(ts: ToolState, node: Node): AdminEdit | null {
  if (ts.tool === 'move' && ts.unit) return { t: 'move', unit: ts.unit, to: node }
  if (ts.tool === 'add' && ts.owner) return { t: 'add', owner: ts.owner, type: ts.type, at: node }
  return null
}

/** Клік по юніту: прибрати його, обрати для перестановки, або нічого */
export function pickUnit(state: GameState, ts: ToolState, unitId: string): { edit: AdminEdit } | { select: string } | null {
  if (!state.units.some((u) => u.id === unitId)) return null
  if (ts.tool === 'remove') return { edit: { t: 'remove', unit: unitId } }
  if (ts.tool === 'move') return { select: unitId }
  return null
}

/** Клік по провінції: готова правка, вибір берега або нічого */
export function pickProvince(map: GameMap, state: GameState, ts: ToolState, province: ProvinceId): { edit: AdminEdit } | { coast: Node[] } | null {
  if (ts.tool === 'owner') return map.provinces[province] && toolTargets(map, state, ts).includes(province) ? { edit: { t: 'owner', province, owner: ts.owner } } : null
  const unit = ts.tool === 'move' ? state.units.find((u) => u.id === ts.unit) : undefined
  const owner = unit?.owner ?? (ts.tool === 'add' ? ts.owner : null)
  const type = unit?.type ?? ts.type
  if (!owner || (ts.tool === 'move' && !unit) || !canPlace(state, owner, province, unit?.id)) return null
  const nodes = standNodes(map, type, province).filter((n) => n !== unit?.at)
  if (nodes.length === 0) return null
  if (nodes.length > 1) return { coast: nodes }
  const edit = editFor(ts, nodes[0]!)
  return edit ? { edit } : null
}

/** Накази інших держав для малювання на карті (власні чернетки хоста малюються окремо) */
export function othersOrders(info: AdminInfo, units: Unit[], me: PowerId | null): Order[] {
  const owner = new Map(units.map((u) => [u.id, u.owner]))
  return info.orders.filter(([power]) => power !== me).flatMap(([, list]) => list.filter((o) => owner.has(o.unit)))
}

/** Один наказ текстом: «Перша армія: Мув → Берлін» */
export function orderLine(o: Order, units: Map<string, Unit>, map: GameMap): string {
  const name = (id: string) => { const u = units.get(id); return u ? unitName(u) : id }
  const place = (n: string) => (map.provinces[provOf(n)] ? provinceName(map.provinces[provOf(n)]!) : n)
  const head = `${name(o.unit)}: ${t(`order.type.${o.type}`)}`
  switch (o.type) {
    case 'hold': return head
    case 'move':
    case 'relocate': return `${head} → ${place(o.to)}`
    case 'supportMove':
    case 'supportHold': return `${head} → ${name(o.target)}`
    case 'convoy': return `${head} → ${name(o.army)} → ${place(o.to)}`
  }
}
