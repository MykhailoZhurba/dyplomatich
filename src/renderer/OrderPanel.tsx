import { useState } from 'react'
import type { GameMap, Order, Unit } from '../core'
import { MAX_UNIT_NAME, neighborNodes, provOf, unitLabel } from '../core'
import { convoyChain, convoyDestinations, moveOptions } from './orderDraft'
import { ORDER_LOOK } from './gameText'

interface Props {
  map: GameMap
  units: Unit[]
  unit: Unit
  order: Order | undefined
  onChange: (order: Order) => void
  /** Усі чернетки наказів: зайняті флоти не беруть участі в авто-конвої */
  drafts?: Record<string, Order>
  /** Є лише там, де гравець може перейменувати цей юніт */
  onRename?: (name: string) => void
  /** Назва держави для підписів (без неї видно id) */
  powerName?: (power: string) => string
}

/** Назва юніта з вбудованим перейменуванням: Enter зберігає, Esc скасовує */
function UnitTitle({ unit, where, onRename }: { unit: Unit; where: string; onRename?: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  if (draft === null)
    return (
      <div className="unit-title">
        <div>
          <strong>{unitLabel(unit)}</strong>
          <small>{where}</small>
        </div>
        {onRename && <button className="small ghost" type="button" onClick={() => setDraft(unit.name ?? '')}>Перейменувати</button>}
      </div>
    )
  return (
    <input className="text-input" autoFocus value={draft} maxLength={MAX_UNIT_NAME} placeholder="Порожнє: типова назва" aria-label="Нова назва юніта"
      onChange={(e) => setDraft(e.target.value)} onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          onRename?.(draft)
          setDraft(null)
        } else if (e.key === 'Escape') setDraft(null)
      }} />
  )
}

/** Панель наказу вибраного юніта */
export function OrderPanel({ map, units, unit, order, onChange, drafts, onRename, powerName = (p) => p }: Props) {
  const others = units.filter((u) => u.id !== unit.id)
  const type = order?.type ?? 'hold'
  const first = (xs: string[]) => xs[0] ?? ''
  const set = (t: Order['type']) => {
    if (t === 'hold') onChange({ type: 'hold', unit: unit.id })
    else if (t === 'move') onChange({ type: 'move', unit: unit.id, to: first(moveOptions(map, unit, units, drafts)) })
    else if (t === 'relocate') onChange({ type: 'relocate', unit: unit.id, to: first(neighborNodes(map, unit)) })
    else if (t === 'supportMove') onChange({ type: 'supportMove', unit: unit.id, target: '' })
    else if (t === 'supportHold') onChange({ type: 'supportHold', unit: unit.id, target: first(others.map((u) => u.id)) })
    else onChange({ type: 'convoy', unit: unit.id, army: first(others.filter((u) => u.type === 'army').map((u) => u.id)), to: first(convoyDestinations(map)) })
  }
  const pick = <T extends string>(value: T, options: T[], text: (v: T) => string, on: (v: T) => void) => (
    <select value={value} onChange={(e) => on(e.target.value as T)}>
      {options.map((o) => <option key={o} value={o}>{text(o)}</option>)}
    </select>
  )
  const name = (id: string) => map.provinces[provOf(id)]?.name ?? id
  const label = (u: Unit) => `${unitLabel(u)} (${powerName(u.owner)}, ${name(u.at)})`
  const kinds: Order['type'][] = ['hold', 'move', 'relocate', 'supportMove', 'supportHold', ...(type === 'convoy' ? ['convoy' as const] : [])]
  return (
    <div className="order-panel">
      <UnitTitle key={unit.id} unit={unit} where={`${powerName(unit.owner)} · ${name(unit.at)}`} onRename={onRename} />
      <div className="order-kinds" role="group" aria-label="Наказ">
        {kinds.map((t) => (
          <button key={t} type="button" aria-pressed={type === t} className={type === t ? 'active' : undefined}
            title={ORDER_LOOK[t].hint} onClick={() => type !== t && set(t)}>
            <span className="swatch" style={{ background: ORDER_LOOK[t].color }} aria-hidden="true" />{ORDER_LOOK[t].name}
          </button>
        ))}
      </div>
      <p className="hint order-hint">{ORDER_LOOK[type].hint}.</p>
      {order?.type === 'move' && (
        <>
          <label> Куди: {pick(order.to, moveOptions(map, unit, units, drafts), name, (to) => onChange({ ...order, to }))}</label>
          {unit.type === 'army' && !(map.armyAdj[unit.at] ?? []).includes(provOf(order.to)) && (
            <p className="hint">Конвой автоматично: {convoyChain(map, unit, provOf(order.to), units, drafts)?.map(unitLabel).join(' → ') ?? 'шляху немає'}</p>
          )}
        </>
      )}
      {order?.type === 'relocate' && (
        <label> Куди: {pick(order.to, neighborNodes(map, unit), name, (to) => onChange({ ...order, to }))}</label>
      )}
      {order?.type === 'supportMove' && (
        <>
          {order.target
            ? <p>Підтримуєте: {label(others.find((u) => u.id === order.target) ?? unit)} <button className="small" onClick={() => onChange({ ...order, target: '' })}>Обрати іншого</button></p>
            : <p className="hint">Клікніть на карті юніта (свого чи союзного), якого підтримуєте.</p>}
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
    </div>
  )
}
