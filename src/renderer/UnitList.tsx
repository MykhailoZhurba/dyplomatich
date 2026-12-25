import type { ReactNode } from 'react'
import { LocateFixed, Ship, Swords } from 'lucide-react'
import type { GameMap, Order, PowerId, Unit } from '../core'
import { nodeName, t, unitName, useLang } from './i18n'
import { ICON } from './icon'
import { ORDER_COLORS } from './orderLook'
import { groupUnits, orderBrief } from './unitGroups'

interface RowsProps {
  map: GameMap
  /** Юніти рядків */
  units: Unit[]
  /** Усі видимі юніти: щоб назвати ціль сапмуву, сапхолду чи конвою */
  all: Unit[]
  /** Накази цього ходу за id юніта; без них рядок наказу не показуємо */
  orders?: Record<string, Order>
  selected: string | null
  /** Чи можна цьому юніту зараз віддати наказ: інакше клік лише показує його на карті */
  canOrder: (u: Unit) => boolean
  onPick: (u: Unit) => void
}

/** Рядки юнітів: клік по своєму вибирає його для наказу й показує на карті, по чужому лише показує */
export function UnitRows({ map, units, all, orders, selected, canOrder, onPick }: RowsProps) {
  useLang()
  return (
    <ul className="unit-rows">
      {units.map((u) => {
        const mine = canOrder(u)
        const order = orders?.[u.id]
        const Icon = u.type === 'army' ? Swords : Ship
        return (
          <li key={u.id}>
            <button type="button" className={u.id === selected ? 'active' : undefined} aria-pressed={mine ? u.id === selected : undefined}
              title={mine ? t('units.pick') : t('units.show')} onClick={() => onPick(u)}>
              <Icon {...ICON} size={18} />
              <span className="unit-row-copy">
                <span><b>{unitName(u)}</b> <span className="unit-row-place">· {nodeName(map, u.at)}</span></span>
                {mine && orders && (
                  <small><span className="swatch" style={{ background: order ? ORDER_COLORS[order.type] : 'transparent' }} aria-hidden="true" />{orderBrief(order, all, map)}</small>
                )}
              </span>
              <LocateFixed {...ICON} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

interface ListProps extends Omit<RowsProps, 'units' | 'all'> {
  /** Лише видимі гравцеві юніти: у тумані війни стан уже відфільтровано */
  units: Unit[]
  powers: PowerId[]
  me?: PowerId | null
  fog?: boolean
  pname: (p: PowerId) => string
  icon: (p: PowerId, size?: number) => ReactNode
}

/** Усі юніти на карті за державами: ваша розгорнута, інші відкриваються кліком. Без своєї держави розгорнуто всі */
export function UnitList({ units, powers, me, fog, pname, icon, ...rows }: ListProps) {
  useLang()
  const groups = groupUnits(powers, units, me)
  return (
    <section className="card">
      <p className="hint">{t(units.some(rows.canOrder) ? 'units.hint' : 'units.hintView')}{fog && ` ${t('units.fog')}`}</p>
      {groups.map((g) => (
        <details key={g.power} className="unit-group" open={!me || g.power === me}>
          <summary>{icon(g.power, 18)} <span>{pname(g.power)}</span> <small>{g.units.length}</small></summary>
          <UnitRows {...rows} units={g.units} all={units} />
        </details>
      ))}
      {groups.length === 0 && <p className="empty">{t('units.empty')}</p>}
    </section>
  )
}
