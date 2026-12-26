import { useEffect, useState } from 'react'
import type { AdminEdit, GameMap, GameState, Phase, UnitType } from '../../core'
import { provOf } from '../../core'
import type { AdminInfo } from '../../shared/api'
import type { PlayerView } from '../../shared/protocol'
import { PrivateChats } from '../Chat'
import { powerName, provinceName, safe, t, tr, unitName, useLang } from '../i18n'
import type { MapView as View } from '../mapData'
import { pendingPowers } from '../notify'
import { PowerIcon } from '../PowerIcon'
import { clauseLabel } from '../TreatyPanel'
import { orderLine, type Tool, type ToolState } from './adminTools'

export type AdminTab = 'orders' | 'edit' | 'rollback' | 'chats'
const TABS: AdminTab[] = ['orders', 'edit', 'rollback', 'chats']
const TOOLS: Tool[] = ['view', 'move', 'add', 'remove', 'owner']
const REFRESH_MS = 2000

const INITIAL_TOOL: ToolState = { tool: 'view', owner: null, type: 'army' }

/** Стан адмін-режиму живе над NetGame, бо той перемонтовується щоразу, коли міняється фаза */
export function useAdminUi() {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<AdminTab>('orders')
  const [ts, setTs] = useState<ToolState>(INITIAL_TOOL)
  return { open, setOpen, tab, setTab, ts, setTs }
}
export type AdminUi = ReturnType<typeof useAdminUi>

/** Повні дані адміна: оновлюються при відкритті, при зміні вигляду гри й раз на кілька секунд */
export function useAdminInfo(active: boolean, version: string): [AdminInfo | null, () => void] {
  const [info, setInfo] = useState<AdminInfo | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!active) return
    let alive = true
    const load = () => void window.net?.adminInfo().then((i) => alive && setInfo(i))
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => { alive = false; clearInterval(timer) }
  }, [active, version, tick])
  return [active ? info : null, () => setTick((x) => x + 1)]
}

interface Props {
  map: GameMap
  mapView: View
  view: PlayerView
  state: GameState
  info: AdminInfo | null
  ui: AdminUi
  message: string
  onEdit: (edit: AdminEdit) => void
  onRollback: (turn: number, phase: Phase) => void
}

/** Адмін-панель хоста: накази всіх, правка стану, відкат, приватні розмови */
export function AdminPanel({ map, mapView, view, state, info, ui, message, onEdit, onRollback }: Props) {
  useLang()
  const { tab, setTab, ts, setTs } = ui
  const pname = (p: string) => powerName(mapView.powers[p], p)
  const units = new Map(state.units.map((u) => [u.id, u]))
  // Нейтральним державам і тим, кому в цій фазі нічого здавати, «ще не здала» не пишемо
  const pending = pendingPowers(map, { ...view, state })
  const living = map.powers.filter((p) => !state.eliminated.includes(p))
  const chooseTab = (x: AdminTab) => {
    setTab(x)
    setTs({ ...ts, tool: 'view', unit: undefined, coast: undefined })
  }
  const setTool = (tool: Tool) => setTs({ ...ts, tool, unit: undefined, coast: undefined })
  const placeName = (n: string) => (map.provinces[provOf(n)] ? provinceName(map.provinces[provOf(n)]!) : n)

  const ordersTab = (
    <div className="admin-orders">
      {info === null && <p className="empty">{t('admin.orders.none')}</p>}
      {info && living.map((p) => {
        const orders = info.orders.find(([x]) => x === p)?.[1] ?? []
        const betray = info.betray.find(([x]) => x === p)?.[1] ?? []
        const retreats = info.retreats.find(([x]) => x === p)?.[1] ?? []
        const form = info.form.find(([x]) => x === p)?.[1]
        const submitted = view.submitted.includes(p)
        return (
          <div className="alliance" key={p}>
            <div className="who"><PowerIcon look={mapView.powers[p]} id={p} size={16} powers={mapView.powers} /> {pname(p)} {(submitted || pending.includes(p)) && <span className="tag">{submitted ? t('game.done') : t('admin.orders.waiting')}</span>}</div>
            <ul className="log">
              {orders.filter((o) => o.type !== 'hold').map((o) => <li key={o.unit}>{orderLine(o, units, map)}</li>)}
              {betray.length > 0 && <li>{t('admin.orders.betray')}: {betray.map(pname).join(', ')}</li>}
              {retreats.map((c) => <li key={c.unit}>{t('admin.orders.retreat')}: {unitName(units.get(c.unit) ?? { id: c.unit, type: 'army' })} → {placeName(c.to)}</li>)}
              {form?.disbands.map((id) => <li key={id}>{t('admin.orders.disband')}: {unitName(units.get(id) ?? { id, type: 'army' })}</li>)}
              {form?.builds.map((b) => <li key={`${b.at}`}>{t('admin.orders.build')}: {t(`unit.${b.type}`)} → {placeName(b.at)}</li>)}
            </ul>
          </div>
        )
      })}
      {info && (
        <div className="alliance">
          <div className="who">{t('admin.alliances')}</div>
          <ul className="log">
            {info.alliances.length === 0 && <li>{t('ally.noneDot')}</li>}
            {info.alliances.map((a) => <li key={`${a.a}|${a.b}`}>{pname(a.a)} + {pname(a.b)} <span className="tag">{a.announced ? t('ally.announced') : t('ally.secret')}</span></li>)}
          </ul>
        </div>
      )}
      {info && (
        <div className="alliance">
          <div className="who">{t('admin.treaties')}</div>
          <ul className="log">
            {(info.treaties ?? []).length === 0 && <li>{t('treaty.none')}</li>}
            {(info.treaties ?? []).map((x) => (
              <li key={x.id}>
                {pname(x.a)} + {pname(x.b)} <span className="tag">{x.status === 'proposed' ? t('treaty.proposal') : x.announced ? t('treaty.announced') : t('treaty.secret')}</span>
                <ul className="log">
                  {x.clauses.map((c, i) => <li key={i}>{clauseLabel(map, c, pname)}</li>)}
                  {x.violations.map((v, i) => <li key={`v${i}`}>{t('treaty.violation', { turn: v.turn, power: pname(v.by), clause: clauseLabel(map, v.clause, pname) })}</li>)}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )

  const editTab = (
    <div className="admin-edit">
      <div className="seg" role="group">
        {TOOLS.map((x) => <button key={x} className={`small${ts.tool === x ? ' active' : ''}`} aria-pressed={ts.tool === x} onClick={() => setTool(x)}>{t(`admin.tool.${x}`)}</button>)}
      </div>
      {ts.tool !== 'view' && <p className="hint">{t(`admin.hint.${ts.tool}`)}</p>}
      {(ts.tool === 'add' || ts.tool === 'owner') && (
        <div className="row">
          <label>{t('admin.add.power')}{' '}
            <select value={ts.owner ?? ''} onChange={(e) => setTs({ ...ts, owner: e.target.value || null, coast: undefined })}>
              {ts.tool === 'owner' ? <option value="">{t('admin.owner.neutral')}</option> : <option value="" disabled>—</option>}
              {living.map((p) => <option key={p} value={p}>{pname(p)}</option>)}
            </select>
          </label>
          {ts.tool === 'add' && (
            <select aria-label={t('admin.add.type')} value={ts.type} onChange={(e) => setTs({ ...ts, type: e.target.value as UnitType, coast: undefined })}>
              <option value="army">{t('unit.army')}</option>
              <option value="fleet">{t('unit.fleet')}</option>
            </select>
          )}
        </div>
      )}
      {ts.tool === 'move' && ts.unit && <p>{unitName(units.get(ts.unit) ?? { id: ts.unit, type: 'army' })}</p>}
      {ts.coast && (
        <div className="row">
          <span>{t('admin.coast')}</span>
          {ts.coast.nodes.map((n) => (
            <button key={n} className="small" onClick={() => {
              const edit: AdminEdit | null = ts.tool === 'move' && ts.unit ? { t: 'move', unit: ts.unit, to: n } : ts.tool === 'add' && ts.owner ? { t: 'add', owner: ts.owner, type: ts.type, at: n } : null
              if (edit) onEdit(edit)
            }}>{n}</button>
          ))}
        </div>
      )}
      {state.retreats.length > 0 && (
        <div className="alliance">
          <div className="who">{t('admin.dislodged')}</div>
          {state.retreats.map((r) => (
            <div className="row" key={r.unit.id}>
              <span>{unitName(r.unit)} ({pname(r.unit.owner)}, {placeName(r.unit.at)})</span>
              <button className="small danger" onClick={() => onEdit({ t: 'remove', unit: r.unit.id })}>{t('admin.removeUnit')}</button>
            </div>
          ))}
        </div>
      )}
      <p className="hint">{t('admin.editNote')}</p>
    </div>
  )

  const rollbackTab = (
    <div className="admin-rollback">
      {(!info || info.rollback.length === 0) && <p className="empty">{t('admin.rollback.none')}</p>}
      {info?.rollback.map((r, i) => (
        <div className="row" key={`${r.turn}-${r.phase}`}>
          <span>{t('phase.turn', { turn: r.turn })} · {t(`phase.${r.phase}`)}{i === 0 && <> ({t('admin.rollback.current')})</>}</span>
          <button className="small danger" onClick={() => {
            if (window.confirm(t('admin.rollback.confirm', { turn: r.turn, phase: t(`phase.${r.phase}`) }))) onRollback(r.turn, r.phase)
          }}>{t('admin.rollback.do')}</button>
        </div>
      ))}
    </div>
  )

  return (
    <section className="card admin">
      <div className="seg" role="tablist">
        {TABS.map((x) => <button key={x} role="tab" aria-selected={tab === x} className={`small${tab === x ? ' active' : ''}`} onClick={() => chooseTab(x)}>{t(`admin.tab.${x}`)}</button>)}
      </div>
      {message && <p className="error" role="alert">{tr(safe(message))}</p>}
      {tab === 'orders' && ordersTab}
      {tab === 'edit' && editTab}
      {tab === 'rollback' && rollbackTab}
      {tab === 'chats' && <PrivateChats looks={mapView.powers} />}
    </section>
  )
}
