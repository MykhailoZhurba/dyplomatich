import { useEffect, useState } from 'react'
import type { AdminEdit, Build, GameMap, Order, Phase, ReplayFrame, RetreatChoice } from '../core'
import { areFriends, buildSlots, formStatus, provOf, retreatOptions, validateOrder } from '../core'
import type { PlayerView } from '../shared/protocol'
import { BotSeats } from './BotSeats'
import { AdminPanel, useAdminInfo, type AdminUi } from './admin/AdminPanel'
import { adminState, othersOrders, pickProvince, pickUnit, toolTargets, type ToolState } from './admin/adminTools'
import { ChatPanel, type useChat } from './Chat'
import { buildBugReport, hostReportInput, saveBugReport } from './bugReport'
import { GameMenu } from './GameMenu'
import { HelpAsk } from './HelpAsk'
import { powerName, provinceName, safe, t, tr, unitName, useLang } from './i18n'
import { weekLabel } from './i18n/calendar'
import { MapView } from './MapView'
import { OrderPanel } from './OrderPanel'
import { PowerIcon } from './PowerIcon'
import { Replay } from './replay/Replay'
import { fleetNodes, moveOptions, supportableUnits, withConvoys } from './orderDraft'
import type { MapView as View } from './mapData'

interface Props {
  view: PlayerView
  map: GameMap
  mapView: View
  isHost: boolean
  chat: ReturnType<typeof useChat>
  admin: AdminUi
  onLeave: () => void
}

/** Партія по мережі: гравець бачить лише свої накази, здає їх хосту й чекає на інших */
export function NetGame({ view, map, mapView, isHost, chat, admin, onLeave }: Props) {
  useLang()
  const net = window.net
  const adminMode = isHost && admin.open
  const [adminMsg, setAdminMsg] = useState('')
  const [info, reloadInfo] = useAdminInfo(adminMode, `${view.state.turn}${view.state.phase}${view.log.length}`)
  // Власний вигляд хоста ховає чужі таємні союзи, адмін бачить усі
  const state = adminMode && info ? adminState(view.state, info) : view.state
  const power = view.yourPower
  const [drafts, setDrafts] = useState<Record<string, Order>>(() => Object.fromEntries(view.myOrders.map((o) => [o.unit, o])))
  const [selected, setSelected] = useState<string | null>(null)
  const [betray, setBetray] = useState<string[]>(view.myBetray)
  const [retreats, setRetreats] = useState<Record<string, string>>(() => Object.fromEntries(view.myRetreats.map((c) => [c.unit, c.to])))
  const [builds, setBuilds] = useState<Record<string, string>>(() =>
    Object.fromEntries((view.myForm?.builds ?? []).map((b) => [`${b.owner}:${provOf(b.at)}`, b.type]))
  )
  const [disbands, setDisbands] = useState<string[]>(view.myForm?.disbands ?? [])
  const [replayOpen, setReplayOpen] = useState(false)
  /** Запис партії: від старого хоста приходить у view, від нового його треба попросити */
  const [fetched, setFetched] = useState<ReplayFrame[] | null>(null)
  const [replayLoading, setReplayLoading] = useState(false)
  const frames = view.replay ?? fetched
  useEffect(() => net?.onReplay((f) => {
    setReplayLoading(false)
    if (f) {
      setFetched(f)
      setReplayOpen(true)
    }
  }), [net])
  const openReplay = () => {
    if (frames) return setReplayOpen(true)
    setReplayLoading(true)
    net?.getReplay()
  }

  const report = async (description: string) => {
    const orders = Object.values(drafts)
    if (isHost) {
      const d = await net?.debugSnapshot()
      if (d) return saveBugReport(buildBugReport(hostReportInput(d, description)))
    }
    return saveBugReport(buildBugReport({ mode: isHost ? 'host' : 'player', mapId: view.mapId, description, state: view.state, log: view.log, replay: frames ?? [], orders, view }))
  }

  const pname = (p: string) => powerName(mapView.powers[p], p)
  const pcolor = (p: string) => mapView.powers[p]?.color ?? '#888'
  const icon = (p: string, size?: number) => <PowerIcon look={mapView.powers[p]} id={p} size={size} />
  /** Хто грає за державу: ім'я гравця (і чи він у мережі) або бот */
  const holder = (p: string): { label: string; offline?: boolean } | null => {
    const pl = view.players.find((x) => x.power === p)
    if (pl) return { label: safe(pl.name), offline: !pl.connected }
    return view.bots.some((b) => b.power === p) ? { label: t('bots.tag') } : null
  }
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

  // Адмін-інструмент діє лише на вкладці «Правка»
  const ts: ToolState = admin.tab === 'edit' ? admin.ts : { ...admin.ts, tool: 'view' }
  const toolActive = adminMode && ts.tool !== 'view'
  const runEdit = (edit: AdminEdit) => {
    void net?.adminEdit(edit).then((r) => {
      setAdminMsg(r.ok ? '' : r.error)
      if (r.ok) admin.setTs({ ...admin.ts, unit: undefined, coast: undefined })
      reloadInfo()
    })
  }
  const runRollback = (turn: number, phase: Phase) => {
    void net?.rollback(turn, phase).then((r) => {
      setAdminMsg(r.ok ? '' : r.error)
      reloadInfo()
    })
  }
  const adminPickProvince = (id: string) => {
    const r = pickProvince(map, state, ts, id)
    if (!r) return
    if ('edit' in r) runEdit(r.edit)
    else admin.setTs({ ...admin.ts, coast: { province: id, nodes: r.coast } })
  }
  const adminTargets = toolActive ? toolTargets(map, state, ts) : []

  // Режим вибору підтримуваного: сапмув обрано, але юніта ще не названо. Доступні свої й союзні юніти
  const draftOfSelected = selectedUnit ? drafts[selectedUnit.id] : undefined
  const pickable = state.phase === 'move' && selectedUnit && draftOfSelected?.type === 'supportMove' && !draftOfSelected.target
    ? supportableUnits(state.units, selectedUnit, (a, b) => areFriends(state, a, b)).map((u) => u.id)
    : []
  const selectUnit = (id: string) => {
    if (toolActive) {
      const r = pickUnit(state, ts, id)
      if (r && 'edit' in r) runEdit(r.edit)
      else if (r) admin.setTs({ ...admin.ts, unit: r.select, coast: undefined })
      return
    }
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
        <MapView map={map} view={mapView} state={state} selected={toolActive ? (ts.unit ?? null) : selected}
          orders={state.phase === 'move' ? (adminMode && info ? [...orders, ...othersOrders(info, state.units, power)] : orders) : []}
          onSelectUnit={selectUnit} targets={toolActive ? adminTargets : targets} pickableUnits={toolActive ? [] : pickable}
          onPickTarget={(to) => (toolActive ? adminPickProvince(provOf(to)) : selectedUnit && setDrafts({ ...drafts, [selectedUnit.id]: { type: 'move', unit: selectedUnit.id, to } }))}
          onPickProvince={toolActive ? adminPickProvince : undefined} />
        <ChatPanel chat={chat} power={power} others={map.powers.filter((p) => p !== power)} looks={mapView.powers} />
      </div>
      <aside className="sidebar">
        <section className="card">
          <div className="phase">
            <span className="turn">{t('phase.turn', { turn: state.turn })}</span>
            <span className="badge">{t(`phase.${state.phase}`)}</span>
          </div>
          <p className="week">{weekLabel(state.turn)}</p>
          {!state.winners.length && <p className="phase-hint">{t(`phase.hint.${state.phase}`)}</p>}
          <p className="you-play">{power ? <>{icon(power, 22)}{t('game.youPlay')} <b style={{ color: pcolor(power) }}>{pname(power)}</b>.</> : t('game.observer')}</p>
          {over && <div className="winner" role="status">🏆 {t('game.winners')} {state.winners.map(pname).join(', ')}</div>}
          <div className="row">
            {over && (frames || view.replayReady) && <button className="primary" disabled={replayLoading} onClick={openReplay}>{replayLoading ? t('replay.loading') : t('replay.open')}</button>}
            {isHost && !over && <button className="small" onClick={() => net?.force()}>{t('game.forceNow')}</button>}
            {isHost && <button className="small" aria-pressed={adminMode} onClick={() => admin.setOpen(!admin.open)}>{adminMode ? t('admin.close') : t('admin.open')}</button>}
            <GameMenu nickname={view.players.find((x) => x.id === view.you)?.name} onRename={(n) => net?.setName(n)} onLeave={onLeave} onReport={report} reportHost={isHost} />
          </div>
        </section>

        {adminMode && <AdminPanel map={map} mapView={mapView} view={view} state={state} info={info} ui={admin} message={adminMsg} onEdit={runEdit} onRollback={runRollback} />}

        <section className="card">
          <h3>{t('game.powers')}</h3>
          <div className="scores">
            {map.powers.filter((p) => !state.eliminated.includes(p)).map((p) => {
              const who = holder(p)
              return (
              <div className={`score${p === power ? ' mine' : ''}`} key={p}>
                {icon(p)}
                <span className="name">{pname(p)}
                  {who && <small className={`player${who.offline ? ' offline' : ''}`}>{who.label}{who.offline && ` ${t('room.offline')}`}</small>}
                </span>
                <span className="bar" aria-hidden="true"><span style={{ width: `${(scOf(p) / totalSc) * 100}%`, background: pcolor(p) }} /></span>
                <span className="num">{view.submitted.includes(p) && <span className="done" title={t('game.done')} aria-label={t('game.done')}>✓ </span>}{scOf(p)} / {totalSc}</span>
              </div>
              )
            })}
          </div>
        </section>

        {!adminMode && power && !over && state.phase === 'move' && (
          <section className="card">
            <h3>{t('game.orders')}</h3>
            {selectedUnit
              ? <OrderPanel powerName={pname} map={map} units={state.units} unit={selectedUnit} order={drafts[selectedUnit.id]} drafts={drafts} friends={(a, b) => areFriends(state, a, b)}
                  onRename={(name) => net?.rename(selectedUnit.id, name)}
                  onChange={(o) => setDrafts({ ...drafts, [selectedUnit.id]: o })} />
              : <p>{t('game.orderHintNet')}</p>}
            {selectedUnit && (
              <HelpAsk key={selectedUnit.id} map={map} order={drafts[selectedUnit.id]} powerName={pname}
                bots={view.bots.map((b) => b.power).filter((b) => b !== power && !state.eliminated.includes(b))}
                asked={view.myHelp?.find((h) => h.unit === selectedUnit.id)}
                onAsk={(bot, to) => net?.help(bot, selectedUnit.id, to)} />
            )}
            <button className="primary" onClick={submitOrders}>{done ? t('game.updateOrders') : t('game.submitOrders')}</button>
            {done && <p className="hint" role="status">{t('game.submitted')}</p>}
          </section>
        )}
        {!adminMode && power && !over && state.phase === 'retreat' && myRetreats.length > 0 && (
          <section className="card">
            <h3>{t('game.retreat')}</h3>
            {myRetreats.map((r) => (
              <label key={r.unit.id}>
                {unitName(r.unit)} {t('game.retreats')}{' '}
                <select value={retreats[r.unit.id] ?? ''} onChange={(e) => setRetreats({ ...retreats, [r.unit.id]: e.target.value })}>
                  <option value="">{t('game.disband')}</option>
                  {retreatOptions(map, state.units, r, (a, b) => areFriends(state, a, b)).map((n) => <option key={n} value={n}>{map.provinces[provOf(n)] ? provinceName(map.provinces[provOf(n)]!) : n}</option>)}
                </select>
              </label>
            ))}
            <button className="primary" onClick={submitRetreats}>{done ? t('game.update') : t('game.submitRetreat')}</button>
          </section>
        )}
        {!adminMode && power && !over && state.phase === 'form' && st && (
          <section className="card">
            <h3>{t('game.form')}</h3>
            <p>{t('game.unitsOf', { units: st.units, limit: st.limit })}</p>
            {st.excess > 0 && (
              <div>{t('game.remove', { n: st.excess })}{' '}
                {mine.map((u) => (
                  <label key={u.id}><input type="checkbox" checked={disbands.includes(u.id)}
                    onChange={(e) => setDisbands(e.target.checked ? [...disbands, u.id] : disbands.filter((d) => d !== u.id))} />{unitName(u)}</label>
                ))}
              </div>
            )}
            {slots.map((slot) => (
              <label key={slot}>
                {t('game.buildIn', { name: map.provinces[slot] ? provinceName(map.provinces[slot]!) : slot })}{' '}
                <select value={builds[`${power}:${slot}`] ?? ''} onChange={(e) => setBuilds({ ...builds, [`${power}:${slot}`]: e.target.value })}>
                  <option value="">{t('game.buildNothing')}</option>
                  <option value="army">{t('game.buildArmy')}</option>
                  <option value="fleet">{t('game.buildFleet')}</option>
                </select>
              </label>
            ))}
            {st.excess <= 0 && slots.length === 0 && <p className="empty">{t('game.noChangesNet')}</p>}
            {(st.excess > 0 || slots.length > 0) && <button className="primary" onClick={submitForm}>{done ? t('game.update') : t('game.submitForm')}</button>}
          </section>
        )}

        {!adminMode && power && (
          <section className="card">
            <h3>{t('ally.title')}</h3>
            <div className="row">
              {others.filter((o) => !myAlliances.some((a) => a.a === o || a.b === o)).map((o) => (
                <button key={o} className="small" disabled={outgoing.some((p) => p.to === o)} onClick={() => net?.ally('propose', o)}>
                  {t('ally.proposeTo', { power: pname(o) })}
                </button>
              ))}
            </div>
            {incoming.map((p) => (
              <div className="alliance" key={p.from}>
                <div className="who">{icon(p.from, 16)} {t('ally.proposesAlliance', { power: pname(p.from) })}</div>
                <div className="row">
                  <button className="small" onClick={() => net?.ally('accept', p.from)}>{t('ally.accept')}</button>
                  <button className="small danger" onClick={() => net?.ally('decline', p.from)}>{t('ally.decline')}</button>
                </div>
              </div>
            ))}
            {myAlliances.map((a) => {
              const o = a.a === power ? a.b : a.a
              return (
                <div className="alliance" key={o}>
                  <div className="who">{icon(o, 16)} {pname(o)} <span className="tag">{a.announced ? t('ally.announced') : t('ally.secret')}</span></div>
                  <div className="row">
                    {!a.announced && <button className="small" onClick={() => net?.ally('announce', o)}>{t('ally.announce')}</button>}
                    <button className="small danger" onClick={() => net?.ally('break', o)}>{t('ally.breakNow')}</button>
                    {state.phase === 'move' && (
                      <label><input type="checkbox" checked={betray.includes(o)}
                        onChange={(e) => setBetray(e.target.checked ? [...betray, o] : betray.filter((x) => x !== o))} /> {t('ally.betrayThisTurn')}</label>
                    )}
                  </div>
                </div>
              )
            })}
            {myAlliances.length === 0 && incoming.length === 0 && <p className="empty">{t('ally.noneDot')}</p>}
          </section>
        )}

        {isHost && <BotSeats view={view} map={map} mapView={mapView} />}

        <section className="card">
          <h3>{t('game.log')}</h3>
          <ul className="log">{[...view.log].reverse().map((l, i) => <li key={i}>{tr(l)}</li>)}</ul>
        </section>
      </aside>
      {replayOpen && frames && <Replay map={map} view={mapView} base={state} frames={frames} onClose={() => setReplayOpen(false)} />}
    </div>
  )
}
