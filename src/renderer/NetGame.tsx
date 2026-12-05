import { useState } from 'react'
import type { Build, GameMap, Order, RetreatChoice } from '../core'
import { areFriends, buildSlots, formStatus, provOf, unitLabel, retreatOptions, validateOrder } from '../core'
import type { PlayerView } from '../shared/protocol'
import { AdminPanel, ChatPanel, type useChat } from './Chat'
import { MapView } from './MapView'
import { OrderPanel } from './OrderPanel'
import { PHASE_HINTS, PHASE_NAMES } from './gameText'
import { fleetNodes, moveOptions, supportableUnits, withConvoys } from './orderDraft'
import type { MapView as View } from './mapData'

interface Props {
  view: PlayerView
  map: GameMap
  mapView: View
  isHost: boolean
  chat: ReturnType<typeof useChat>
  onLeave: () => void
}

/** Партія по мережі: гравець бачить лише свої накази, здає їх хосту й чекає на інших */
export function NetGame({ view, map, mapView, isHost, chat, onLeave }: Props) {
  const net = window.net
  const state = view.state
  const power = view.yourPower
  const [drafts, setDrafts] = useState<Record<string, Order>>(() => Object.fromEntries(view.myOrders.map((o) => [o.unit, o])))
  const [selected, setSelected] = useState<string | null>(null)
  const [betray, setBetray] = useState<string[]>(view.myBetray)
  const [retreats, setRetreats] = useState<Record<string, string>>(() => Object.fromEntries(view.myRetreats.map((c) => [c.unit, c.to])))
  const [builds, setBuilds] = useState<Record<string, string>>(() =>
    Object.fromEntries((view.myForm?.builds ?? []).map((b) => [`${b.owner}:${provOf(b.at)}`, b.type]))
  )
  const [disbands, setDisbands] = useState<string[]>(view.myForm?.disbands ?? [])

  const pname = (p: string) => mapView.powers[p]?.name ?? p
  const pcolor = (p: string) => mapView.powers[p]?.color ?? '#888'
  const unitMap = new Map(state.units.map((u) => [u.id, u]))
  const mine = power ? state.units.filter((u) => u.owner === power) : []
  const selectedUnit = selected ? mine.find((u) => u.id === selected) : undefined
  const done = !!power && view.submitted.includes(power)
  const over = state.winners.length > 0

  const validOrders = Object.values(drafts).filter((o) => {
    const u = unitMap.get(o.unit)
    return u && u.owner === power && !validateOrder(map, u, o, unitMap, (a, b) => areFriends(state, a, b))
  })
  const orders = withConvoys(map, state.units, validOrders)
  const showTargets = state.phase === 'move' && !over && !!selectedUnit && ['hold', 'move'].includes(drafts[selectedUnit.id]?.type ?? 'hold')
  const targets = showTargets && selectedUnit ? moveOptions(map, selectedUnit, state.units, drafts) : []

  // Режим вибору підтримуваного: сапмув обрано, але юніта ще не названо. Доступні свої й союзні юніти
  const draftOfSelected = selectedUnit ? drafts[selectedUnit.id] : undefined
  const pickable = state.phase === 'move' && selectedUnit && draftOfSelected?.type === 'supportMove' && !draftOfSelected.target
    ? supportableUnits(state.units, selectedUnit, (a, b) => areFriends(state, a, b)).map((u) => u.id)
    : []
  const selectUnit = (id: string) => {
    if (selectedUnit && pickable.includes(id)) setDrafts({ ...drafts, [selectedUnit.id]: { type: 'supportMove', unit: selectedUnit.id, target: id } })
    else setSelected(mine.some((u) => u.id === id) ? id : null)
  }

  const submitOrders = () => net?.orders(orders, betray as string[])
  const myRetreats = state.retreats.filter((r) => r.unit.owner === power)
  const submitRetreats = () => {
    const choices: RetreatChoice[] = Object.entries(retreats).filter(([, to]) => to).map(([unit, to]) => ({ unit, to }))
    net?.retreats(choices)
  }
  const st = power ? formStatus(state, power) : null
  const slots = power && st && st.room > 0 ? buildSlots(map, state, power) : []
  const submitForm = () => {
    if (!power) return
    const list: Build[] = Object.entries(builds).filter(([, t]) => t).map(([key, type]) => {
      const [owner, at] = key.split(':') as [string, string]
      return { owner, type: type as 'army' | 'fleet', at: type === 'fleet' ? (fleetNodes(map, at)[0] ?? at) : at }
    })
    net?.form(list, disbands)
  }

  const others = map.powers.filter((p) => p !== power && !state.eliminated.includes(p))
  const totalSc = Object.values(map.provinces).filter((x) => x.supplyCenter).length
  const scOf = (p: string) => Object.values(map.provinces).filter((x) => x.supplyCenter && state.owners[x.id] === p).length
  const myAlliances = state.alliances.filter((a) => a.a === power || a.b === power)
  const incoming = state.proposals.filter((p) => p.to === power)
  const outgoing = state.proposals.filter((p) => p.from === power)

  return (
    <div className="game">
      <div className="board">
        <MapView map={map} view={mapView} state={state} orders={state.phase === 'move' ? orders : []} selected={selected}
          onSelectUnit={selectUnit} targets={targets} pickableUnits={pickable}
          onPickTarget={(to) => selectedUnit && setDrafts({ ...drafts, [selectedUnit.id]: { type: 'move', unit: selectedUnit.id, to } })} />
      </div>
      <aside className="sidebar">
        <section className="card">
          <div className="phase">
            <span className="turn">Хід {state.turn}</span>
            <span className="badge">{PHASE_NAMES[state.phase]}</span>
          </div>
          {!state.winners.length && <p className="phase-hint">{PHASE_HINTS[state.phase]}</p>}
          <p>{power ? <>Ви граєте за <b style={{ color: pcolor(power) }}>{pname(power)}</b>.</> : 'Ви спостерігач.'}</p>
          {over && <div className="winner" role="status">🏆 Переможці: {state.winners.map(pname).join(', ')}</div>}
          <div className="row">
            {isHost && !over && <button className="small" onClick={() => net?.force()}>Порахувати зараз</button>}
            <button className="small ghost" onClick={onLeave}>Вийти</button>
          </div>
        </section>

        <section className="card">
          <h3>Держави</h3>
          <div className="scores">
            {map.powers.filter((p) => !state.eliminated.includes(p)).map((p) => (
              <div className="score" key={p}>
                <span className="dot" style={{ background: pcolor(p) }} aria-hidden="true" />
                <span className="name">{pname(p)}</span>
                <span className="bar" aria-hidden="true"><span style={{ width: `${(scOf(p) / totalSc) * 100}%`, background: pcolor(p) }} /></span>
                <span className="num">{view.submitted.includes(p) && <span className="done" title="Накази здано" aria-label="накази здано">✓ </span>}{scOf(p)} / {totalSc}</span>
              </div>
            ))}
          </div>
        </section>

        {power && !over && state.phase === 'move' && (
          <section className="card">
            <h3>Накази</h3>
            {selectedUnit
              ? <OrderPanel powerName={pname} map={map} units={state.units} unit={selectedUnit} order={drafts[selectedUnit.id]} drafts={drafts}
                  onRename={(name) => net?.rename(selectedUnit.id, name)}
                  onChange={(o) => setDrafts({ ...drafts, [selectedUnit.id]: o })} />
              : <p>Клікніть свій юніт (або оберіть клавішею Tab і Enter): підсвітяться провінції, куди він може піти. Клік по підсвіченій ставить Мув.</p>}
            <button className="primary" onClick={submitOrders}>{done ? 'Оновити накази' : 'Здати накази'}</button>
            {done && <p className="hint" role="status">Накази здано. Чекаємо на інших.</p>}
          </section>
        )}
        {power && !over && state.phase === 'retreat' && myRetreats.length > 0 && (
          <section className="card">
            <h3>Відступ</h3>
            {myRetreats.map((r) => (
              <label key={r.unit.id}>
                {unitLabel(r.unit)} відступає:{' '}
                <select value={retreats[r.unit.id] ?? ''} onChange={(e) => setRetreats({ ...retreats, [r.unit.id]: e.target.value })}>
                  <option value="">знищити</option>
                  {retreatOptions(map, state.units, r, (a, b) => areFriends(state, a, b)).map((n) => <option key={n} value={n}>{map.provinces[provOf(n)]?.name ?? n}</option>)}
                </select>
              </label>
            ))}
            <button className="primary" onClick={submitRetreats}>{done ? 'Оновити' : 'Здати відступ'}</button>
          </section>
        )}
        {power && !over && state.phase === 'form' && st && (
          <section className="card">
            <h3>Формування</h3>
            <p>Юнітів {st.units} з {st.limit}.</p>
            {st.excess > 0 && (
              <div>Прибрати {st.excess}:{' '}
                {mine.map((u) => (
                  <label key={u.id}><input type="checkbox" checked={disbands.includes(u.id)}
                    onChange={(e) => setDisbands(e.target.checked ? [...disbands, u.id] : disbands.filter((d) => d !== u.id))} />{unitLabel(u)}</label>
                ))}
              </div>
            )}
            {slots.map((slot) => (
              <label key={slot}>
                Збудувати в {map.provinces[slot]?.name}:{' '}
                <select value={builds[`${power}:${slot}`] ?? ''} onChange={(e) => setBuilds({ ...builds, [`${power}:${slot}`]: e.target.value })}>
                  <option value="">нічого</option>
                  <option value="army">армію</option>
                  <option value="fleet">флот</option>
                </select>
              </label>
            ))}
            {st.excess <= 0 && slots.length === 0 && <p className="empty">Без змін, здавати нічого.</p>}
            {(st.excess > 0 || slots.length > 0) && <button className="primary" onClick={submitForm}>{done ? 'Оновити' : 'Здати ФОРМ'}</button>}
          </section>
        )}

        {power && (
          <section className="card">
            <h3>Союзи</h3>
            <div className="row">
              {others.filter((o) => !myAlliances.some((a) => a.a === o || a.b === o)).map((o) => (
                <button key={o} className="small" disabled={outgoing.some((p) => p.to === o)} onClick={() => net?.ally('propose', o)}>
                  Запропонувати {pname(o)}
                </button>
              ))}
            </div>
            {incoming.map((p) => (
              <div className="alliance" key={p.from}>
                <div className="who">{pname(p.from)} пропонує союз</div>
                <div className="row">
                  <button className="small" onClick={() => net?.ally('accept', p.from)}>Прийняти</button>
                  <button className="small danger" onClick={() => net?.ally('decline', p.from)}>Відхилити</button>
                </div>
              </div>
            ))}
            {myAlliances.map((a) => {
              const o = a.a === power ? a.b : a.a
              return (
                <div className="alliance" key={o}>
                  <div className="who">{pname(o)} <span className="tag">{a.announced ? 'оголошений' : 'таємний'}</span></div>
                  <div className="row">
                    {!a.announced && <button className="small" onClick={() => net?.ally('announce', o)}>Оголосити</button>}
                    <button className="small danger" onClick={() => net?.ally('break', o)}>Розірвати зараз</button>
                    {state.phase === 'move' && (
                      <label><input type="checkbox" checked={betray.includes(o)}
                        onChange={(e) => setBetray(e.target.checked ? [...betray, o] : betray.filter((x) => x !== o))} /> зрадити в цей хід</label>
                    )}
                  </div>
                </div>
              )
            })}
            {myAlliances.length === 0 && incoming.length === 0 && <p className="empty">Союзів поки немає.</p>}
          </section>
        )}

        <ChatPanel chat={chat} power={power} others={map.powers.filter((p) => p !== power)} looks={mapView.powers} />
        {isHost && <AdminPanel looks={mapView.powers} />}

        <section className="card">
          <h3>Журнал</h3>
          <ul className="log">{[...view.log].reverse().map((l, i) => <li key={i}>{l}</li>)}</ul>
        </section>
      </aside>
    </div>
  )
}
