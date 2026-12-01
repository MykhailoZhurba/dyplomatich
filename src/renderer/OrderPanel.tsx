import type { GameMap, Order, Unit } from '../core'
import { provOf } from '../core'
import { convoyDestinations, moveOptions, supportTargets } from './orderDraft'

interface Props {
  map: GameMap
  units: Unit[]
  unit: Unit
  order: Order | undefined
  onChange: (order: Order) => void
}

const label = (u: Unit) => `${u.type === 'army' ? 'А' : 'Ф'} ${u.id} (${u.owner}, ${u.at})`

/** Панель наказу вибраного юніта */
export function OrderPanel({ map, units, unit, order, onChange }: Props) {
  const others = units.filter((u) => u.id !== unit.id)
  const type = order?.type ?? 'hold'
  const first = (xs: string[]) => xs[0] ?? ''
  const set = (t: Order['type']) => {
    if (t === 'hold') onChange({ type: 'hold', unit: unit.id })
    else if (t === 'move') onChange({ type: 'move', unit: unit.id, to: first(moveOptions(map, unit)) })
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
      <label>Наказ: {pick(type, ['hold', 'move', 'supportMove', 'supportHold', 'convoy'] as Order['type'][],
        (t) => ({ hold: 'Стоїть', move: 'Мув', supportMove: 'Сапмув', supportHold: 'Сапхолд', convoy: 'Конвой' })[t], set)}</label>
      {order?.type === 'move' && (
        <>
          <label> Куди: {pick(order.to, moveOptions(map, unit), name, (to) => onChange({ ...order, to }))}</label>
          <label> <input type="checkbox" checked={order.follows !== undefined}
            onChange={(e) => onChange({ ...order, follows: e.target.checked ? first(others.map((u) => u.id)) : undefined })} /> ланцюг, слідом за </label>
          {order.follows !== undefined && pick(order.follows, others.map((u) => u.id), (id) => label(others.find((u) => u.id === id) as Unit), (follows) => onChange({ ...order, follows }))}
        </>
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
