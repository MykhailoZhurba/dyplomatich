import type { GameMap, Order, Unit } from '../core'
import { neighborNodes, provOf } from '../core'
import { convoyChain, convoyDestinations, moveOptions, supportTargets } from './orderDraft'

interface Props {
  map: GameMap
  units: Unit[]
  unit: Unit
  order: Order | undefined
  onChange: (order: Order) => void
  /** Усі чернетки наказів: зайняті флоти не беруть участі в авто-конвої */
  drafts?: Record<string, Order>
}

const label = (u: Unit) => `${u.type === 'army' ? 'А' : 'Ф'} ${u.id} (${u.owner}, ${u.at})`

/** Панель наказу вибраного юніта */
export function OrderPanel({ map, units, unit, order, onChange, drafts }: Props) {
  const others = units.filter((u) => u.id !== unit.id)
  const type = order?.type ?? 'hold'
  const first = (xs: string[]) => xs[0] ?? ''
  const set = (t: Order['type']) => {
    if (t === 'hold') onChange({ type: 'hold', unit: unit.id })
    else if (t === 'move') onChange({ type: 'move', unit: unit.id, to: first(moveOptions(map, unit, units, drafts)) })
    else if (t === 'relocate') onChange({ type: 'relocate', unit: unit.id, to: first(neighborNodes(map, unit)) })
    else if (t === 'supportMove') onChange({ type: 'supportMove', unit: unit.id, target: first(others.map((u) => u.id)), to: first(supportTargets(map, unit)) })
    else if (t === 'supportHold') onChange({ type: 'supportHold', unit: unit.id, target: first(others.map((u) => u.id)) })
    else onChange({ type: 'convoy', unit: unit.id, army: first(others.filter((u) => u.type === 'army').map((u) => u.id)), to: first(convoyDestinations(map)) })
  }
  const pick = <T extends string>(value: T, options: T[], text: (v: T) => string, on: (v: T) => void) => (
    <select value={value} onChange={(e) => on(e.target.value as T)}>
      {options.map((o) => <option key={o} value={o}>{text(o)}</option>)}
    </select>
  )
  const name = (id: string) => map.provinces[provOf(id)]?.name ?? id
  return (
    <fieldset>
      <legend>{label(unit)}</legend>
      <label>Наказ: {pick(type, // Конвой вручну не потрібен: флоти отримують його автоматично, коли армія йде морем
        (type === 'convoy' ? ['hold', 'move', 'relocate', 'supportMove', 'supportHold', 'convoy'] : ['hold', 'move', 'relocate', 'supportMove', 'supportHold']) as Order['type'][],
        (t) => ({ hold: 'Стоїть', move: 'Мув', relocate: 'Переміщення', supportMove: 'Сапмув', supportHold: 'Сапхолд', convoy: 'Конвой' })[t], set)}</label>
      {order?.type === 'move' && (
        <>
          <label> Куди: {pick(order.to, moveOptions(map, unit, units, drafts), name, (to) => onChange({ ...order, to }))}</label>
          {unit.type === 'army' && !(map.armyAdj[unit.at] ?? []).includes(provOf(order.to)) && (
            <p className="hint">Конвой автоматично: {convoyChain(map, unit, provOf(order.to), units, drafts)?.map((f) => f.id).join(' → ') ?? 'шляху немає'}</p>
          )}
        </>
      )}
      {order?.type === 'relocate' && (
        <label> Куди: {pick(order.to, neighborNodes(map, unit), name, (to) => onChange({ ...order, to }))}</label>
      )}
      {order?.type === 'supportMove' && (
        <>
          <label> Кого: {pick(order.target, others.map((u) => u.id), (id) => label(others.find((u) => u.id === id) as Unit), (target) => onChange({ ...order, target }))}</label>
          <label> Куди: {pick(order.to, supportTargets(map, unit), name, (to) => onChange({ ...order, to }))}</label>
        </>
      )}
      {order?.type === 'supportHold' && (
        <label> Кого: {pick(order.target, others.map((u) => u.id), (id) => label(others.find((u) => u.id === id) as Unit), (target) => onChange({ ...order, target }))}</label>
      )}
      {order?.type === 'convoy' && (
        <>
          <label> Армія: {pick(order.army, others.filter((u) => u.type === 'army').map((u) => u.id), (id) => label(others.find((u) => u.id === id) as Unit), (army) => onChange({ ...order, army }))}</label>
          <label> Висадка: {pick(order.to, convoyDestinations(map), name, (to) => onChange({ ...order, to }))}</label>
        </>
      )}
    </fieldset>
  )
}
