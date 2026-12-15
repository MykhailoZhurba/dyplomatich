import { useState } from 'react'
import type { GameMap, Order, Unit } from '../core'
import { MAX_UNIT_NAME, provOf } from '../core'
import { provinceName, t, unitName, useLang } from './i18n'
import { convoyChain, convoyDestinations, moveOptions, relocateOptions } from './orderDraft'
import { ORDER_COLORS, ORDER_TYPES } from './orderLook'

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
  /** Чи союзні держави: переміщення до союзника можливе */
  friends?: (a: string, b: string) => boolean
}

/** Назва юніта з вбудованим перейменуванням: Enter зберігає, Esc скасовує */
function UnitTitle({ unit, where, onRename }: { unit: Unit; where: string; onRename?: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  if (draft === null)
    return (
      <div className="unit-title">
        <div>
          <strong>{unitName(unit)}</strong>
          <small>{where}</small>
        </div>
        {onRename && <button className="small ghost" type="button" onClick={() => setDraft(unit.name ?? '')}>{t('order.rename')}</button>}
      </div>
    )
  return (
    <input className="text-input" aria-label={t('order.newName')} autoFocus value={draft} maxLength={MAX_UNIT_NAME} placeholder={t('order.renamePlaceholder')}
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
export function OrderPanel({ map, units, unit, order, onChange, drafts, onRename, powerName = (p) => p, friends }: Props) {
  useLang()
  const others = units.filter((u) => u.id !== unit.id)
  const type = order?.type ?? 'hold'
  const first = (xs: string[]) => xs[0] ?? ''
  const relocations = relocateOptions(map, unit, units, drafts, friends)
  const set = (kind: Order['type']) => {
    if (kind === 'hold') onChange({ type: 'hold', unit: unit.id })
    else if (kind === 'move') onChange({ type: 'move', unit: unit.id, to: first(moveOptions(map, unit, units, drafts)) })
    else if (kind === 'relocate') onChange({ type: 'relocate', unit: unit.id, to: first(relocations) })
    else if (kind === 'supportMove') onChange({ type: 'supportMove', unit: unit.id, target: '' })
    else if (kind === 'supportHold') onChange({ type: 'supportHold', unit: unit.id, target: first(others.map((u) => u.id)) })
    else onChange({ type: 'convoy', unit: unit.id, army: first(others.filter((u) => u.type === 'army').map((u) => u.id)), to: first(convoyDestinations(map)) })
  }
  const pick = <T extends string>(value: T, options: T[], text: (v: T) => string, on: (v: T) => void) => (
    <select value={value} onChange={(e) => on(e.target.value as T)}>
      {options.map((o) => <option key={o} value={o}>{text(o)}</option>)}
    </select>
  )
  const name = (id: string) => (map.provinces[provOf(id)] ? provinceName(map.provinces[provOf(id)]!) : id)
  const label = (u: Unit) => `${unitName(u)} (${powerName(u.owner)}, ${name(u.at)})`
  // Переміщення без атаки нікуди неможливе: кнопку не показуємо
  const kinds = ORDER_TYPES.filter((k) => (k !== 'convoy' || type === 'convoy') && (k !== 'relocate' || type === 'relocate' || relocations.length > 0))
  return (
    <div className="order-panel">
      <UnitTitle key={unit.id} unit={unit} where={`${powerName(unit.owner)} · ${name(unit.at)}`} onRename={onRename} />
      <div className="order-kinds" role="group" aria-label={t('order.label')}>
        {kinds.map((k) => (
          <button key={k} type="button" aria-pressed={type === k} className={type === k ? 'active' : undefined}
            title={t(`order.hint.${k}`)} onClick={() => type !== k && set(k)}>
            <span className="swatch" style={{ background: ORDER_COLORS[k] }} aria-hidden="true" />
            <span className="order-kind-copy">
              <span>{t(`order.type.${k}`)}</span>
              <small>{t(`order.summary.${k}`)}</small>
            </span>
          </button>
        ))}
      </div>
      <p className="hint order-hint">{t(`order.hint.${type}`)}</p>
      {order?.type === 'move' && (
        <>
          <label> {t('order.to')} {pick(order.to, moveOptions(map, unit, units, drafts), name, (to) => onChange({ ...order, to }))}</label>
          {unit.type === 'army' && !(map.armyAdj[unit.at] ?? []).includes(provOf(order.to)) && (
            <p className="hint">{t('order.autoConvoy')} {convoyChain(map, unit, provOf(order.to), units, drafts)?.map(unitName).join(' → ') ?? t('order.noPath')}</p>
          )}
        </>
      )}
      {order?.type === 'relocate' && (
        <label> {t('order.to')} {pick(order.to, relocations.includes(order.to) ? relocations : [order.to, ...relocations], name, (to) => onChange({ ...order, to }))}</label>
      )}
      {order?.type === 'supportMove' && (
        <>
          {order.target
            ? <p>{t('order.supporting')} {label(others.find((u) => u.id === order.target) ?? unit)} <button className="small" onClick={() => onChange({ ...order, target: '' })}>{t('order.pickOther')}</button></p>
            : <p className="hint">{t('order.pickHint')}</p>}
        </>
      )}
      {order?.type === 'supportHold' && (
        <label> {t('order.whom')} {pick(order.target, others.map((u) => u.id), (id) => label(others.find((u) => u.id === id) as Unit), (target) => onChange({ ...order, target }))}</label>
      )}
      {order?.type === 'convoy' && (
        <>
          <label> {t('order.army')} {pick(order.army, others.filter((u) => u.type === 'army').map((u) => u.id), (id) => label(others.find((u) => u.id === id) as Unit), (army) => onChange({ ...order, army }))}</label>
          <label> {t('order.landing')} {pick(order.to, convoyDestinations(map), name, (to) => onChange({ ...order, to }))}</label>
        </>
      )}
    </div>
  )
}
