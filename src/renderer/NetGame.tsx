import { useEffect, useRef, useState } from 'react'
import type { AdminEdit, GameMap, Order, Phase, ReplayFrame, RetreatChoice, Unit } from '../core'
import { areFriends, buildSlots, drawTally, fogActive, formStatus, provOf, validateOrder, visibleProvinces, visibleTreaties } from '../core'
import type { PlayerView } from '../shared/protocol'
import { can, crewOf, powersWith } from '../shared/roles'
import { BotSeats } from './BotSeats'
import { CrewCard, crewLine, SeatsCard } from './Crew'
import { byUnit, mergeTeamDraft, mergeTeamList } from './teamSync'
import { AdminPanel, useAdminInfo, type AdminUi } from './admin/AdminPanel'
import { adminState, othersOrders, pickProvince, pickUnit, toolTargets, type ToolState } from './admin/adminTools'
import { ChatPanel, type useChat } from './Chat'
import { buildBugReport, hostReportInput, saveBugReport } from './bugReport'
import { DeadlineBox } from './DeadlineBox'
import { GameMenu } from './GameMenu'
import { HelpAsk } from './HelpAsk'
import { powerName, safe, t, tr, useLang } from './i18n'
import { MapView } from './MapView'
import { NotesCard, useNotes } from './NotesPanel'
import { loadNotes, saveNotes } from './notes'
import { FormPanel } from './FormPanel'
import { OrderPanel } from './OrderPanel'
import { PowerIcon } from './PowerIcon'
import { TreatyPanel } from './TreatyPanel'
import { RetreatPanel } from './RetreatPanel'
import type { SummaryBase } from './summaryBase'
import { useSummaryLayer, type SummaryUi } from './useTurnSummary'
import { Replay } from './replay/Replay'
import { CheckDialog, useSubmitGuard } from './CheckDialog'
import { loadDraft, pruneDraft } from './draftStore'
import { runHotkey } from './hotkeys'
import { checkForm, checkOrders } from './orderCheck'
import { useDraftSync } from './useDraftSync'
import { useHotkeys } from './useHotkeys'
import { buildsFromDraft, draftFromBuilds, moveOptions, ownNeighbors, pickOwnProvince, type BuildDraft, supportableUnits, withConvoys } from './orderDraft'
import type { MapView as View } from './mapData'
import { useDeadlineLeft } from './useDeadline'
import { Hud } from './Hud'
import { Seal } from './Seal'
import { useSettings } from './settings'
import { SideTabs, type SideTab, type SideTabId } from './SideTabs'
import { UnitList, UnitRows } from './UnitList'
import { useMapFocus } from './useMapFocus'
import { groupTreaties } from './treatyDraft'
import { ICON } from './icon'
import { ArrowLeft, Flag, Gavel, Handshake, Newspaper, ScrollText, Shield, Stamp } from 'lucide-react'
import { LeaderBar } from './press/LeaderBar'
import { LeaderPress } from './press/LeaderPress'
import { PressPage } from './press/PressPage'
import { unratedPowers } from './press/pressModel'
import type { Press } from './press/usePress'

interface Props {
  view: PlayerView
  map: GameMap
  mapView: View
  isHost: boolean
  /** Ключ партії на цьому ПК: до нього прив'язані приватні мітки й незздані чернетки; без нього їх немає */
  gameKey?: string
  chat: ReturnType<typeof useChat>
  admin: AdminUi
  /** Вікно підсумку живе над грою (вона перемонтовується щофази), дошка до розрахунку теж */
  summaryUi: SummaryUi
  summaryBase: SummaryBase | null
  /** Газети гри з ведучим: живуть у NetApp */
  press: Press
  onLeave: () => void
}

/** Партія по мережі: гравець бачить лише свої накази, здає їх хосту й чекає на інших */
export function NetGame({ view, map, mapView, isHost, gameKey, chat, admin, summaryUi, summaryBase, press, onLeave }: Props) {
  useLang()
  const { tooltips } = useSettings()
  // Приватні мітки: лише на цьому ПК. Вікно перемальовується щофази, тож мітки читаються зі сховища
  const ns = useNotes(() => (gameKey ? loadNotes(localStorage, gameKey) : []))
  useEffect(() => {
    if (gameKey) saveNotes(localStorage, gameKey, ns.notes)
  }, [gameKey, ns.notes])
  const net = window.net
  // Ведучий не грає: адмін-дані в нього завжди перед очима
  const leader = view.players.some((x) => x.id === view.you && x.leader)
  const adminMode = isHost && (leader || admin.open)
  const [adminMsg, setAdminMsg] = useState('')
  const [info, reloadInfo] = useAdminInfo(adminMode, `${view.state.turn}${view.state.phase}${view.log.length}`)
  // Власний вигляд хоста ховає чужі таємні союзи, адмін бачить усі
  const state = adminMode && info ? adminState(view.state, info) : view.state
  const power = view.yourPower
  // Туман війни: затінюємо провінції поза зором (адмін-панель хоста показує все)
  const visible = power && !adminMode && fogActive(state) ? visibleProvinces(map, state, power) : undefined
  // Роль у державі: накази здають президент і маршал, союзи ведуть президент і міністр закордонних справ
  const me = view.players.find((x) => x.id === view.you)
  const canArmy = !!me && can(me, 'army')
  const canTalk = !!me && can(me, 'diplomacy')
  const crew = power ? crewOf(view.players, power) : []
  const draftRef = gameKey && power && canArmy ? { game: gameKey, turn: view.state.turn, phase: view.state.phase, power } : null
  // Накази, здані хосту, сильніші за збережену чернетку; без них (перезапуск, перепідключення) повертаємо чернетку
  const [stored] = useState(() => {
    if (!draftRef || view.submitted.includes(draftRef.power)) return null
    const saved = loadDraft(localStorage, draftRef)
    return saved ? pruneDraft(view.state, saved, draftRef.power) : null
  })
  const [drafts, setDrafts] = useState<Record<string, Order>>(() => stored?.orders ?? Object.fromEntries(view.myOrders.map((o) => [o.unit, o])))
  const [selected, setSelected] = useState<string | null>(null)
  // Закладка бічного аркуша: null = типова для ролі. Екран перемонтовується щофази, тож нова фаза завжди починається з типової
  const [tab, setTab] = useState<SideTabId | null>(null)
  const mapFocus = useMapFocus()
  const openNote = (province: string) => {
    ns.open(province)
    setTab('log')
  }
  const [ownNote, setOwnNote] = useState<{ unit: string; key: 'order.ownReplaced' | 'order.ownBlocked' } | null>(null)
  const [betray, setBetray] = useState<string[]>(stored?.betray ?? view.myBetray)
  const [retreats, setRetreats] = useState<Record<string, string>>(() => stored?.retreats ?? Object.fromEntries(view.myRetreats.map((c) => [c.unit, c.to])))
  const [builds, setBuilds] = useState<BuildDraft>(() => stored?.builds ?? draftFromBuilds(view.myForm?.builds ?? []))
  const [disbands, setDisbands] = useState<string[]>(stored?.disbands ?? view.myForm?.disbands ?? [])
  // Товариш по державі здав накази чи змінив зраду: чернетка бере нове, крім того, що ви вже поміняли самі
  const team = { orders: byUnit(view.myOrders), betray: view.myBetray, retreats: Object.fromEntries(view.myRetreats.map((c) => [c.unit, c.to])), builds: draftFromBuilds(view.myForm?.builds ?? []), disbands: view.myForm?.disbands ?? [] }
  const seenTeam = useRef(team)
  const teamKey = JSON.stringify(team)
  useEffect(() => {
    const prev = seenTeam.current
    seenTeam.current = team
    setBetray((x) => mergeTeamList(x, prev.betray, team.betray))
    if (view.submittedBy === undefined || view.submittedBy === view.you) return
    setDrafts((x) => mergeTeamDraft(x, prev.orders, team.orders))
    setRetreats((x) => mergeTeamDraft(x, prev.retreats, team.retreats))
    setBuilds((x) => mergeTeamDraft(x, prev.builds, team.builds) as BuildDraft)
    setDisbands((x) => mergeTeamList(x, prev.disbands, team.disbands))
  }, [teamKey])
  useDraftSync(draftRef, { orders: drafts, betray, retreats, builds, disbands })
  const [replayOpen, setReplayOpen] = useState(false)
  // Підсумок ходу: відкривається сам у NetApp, коли хост надіслав новий; при вході в гру лишається закритим, кнопка поруч
  const summary = view.lastSummary
  const summaryLayer = useSummaryLayer(summaryUi, {
    map, view: mapView, summary, base: summaryBase?.state ?? null, now: view.state, ownOrders: summaryBase?.orders ?? [], you: view.yourPower
  })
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
  const icon = (p: string, size?: number) => <PowerIcon look={mapView.powers[p]} id={p} size={size} powers={mapView.powers} />
  /** Хто грає за державу: ім'я гравця (і чи він у мережі) або бот */
  const holder = (p: string): { label: string; title?: string; offline?: boolean } | null => {
    const people = crewOf(view.players, p)
    if (people.length) return { label: people.map((x) => safe(x.name)).join(', '), title: crewLine(view.players, p), offline: people.every((x) => !x.connected) }
    return view.bots.some((b) => b.power === p) ? { label: t('bots.tag') } : null
  }
  const unitMap = new Map(state.units.map((u) => [u.id, u]))
  const mine = power ? state.units.filter((u) => u.owner === power) : []
  const selectedUnit = selected ? mine.find((u) => u.id === selected) : undefined
  const done = !!power && view.submitted.includes(power)
  const over = state.winners.length > 0
  const spectator = view.spectator === true
  const spectators = view.players.filter((x) => x.spectator)
  // Голосують живі держави, за які грає бот чи людина, що веде дипломатію
  const draw = drawTally(map, state, [...powersWith(view.players, 'diplomacy'), ...view.bots.map((b) => b.power)])
  const canDraw = canTalk && !!power && !over && !spectator && !state.eliminated.includes(power)
  const deadlineLeft = useDeadlineLeft(view)
  const due = deadlineLeft !== null && deadlineLeft <= 0

  const validOrders = Object.values(drafts).filter((o) => {
    const u = unitMap.get(o.unit)
    return u && u.owner === power && !validateOrder(map, u, o, unitMap, (a, b) => areFriends(state, a, b))
  })
  const orders = withConvoys(map, state.units, validOrders)
  const showTargets = state.phase === 'move' && !over && !!selectedUnit && ['hold', 'move'].includes(drafts[selectedUnit.id]?.type ?? 'hold')
  const targets = showTargets && selectedUnit ? moveOptions(map, selectedUnit, state.units, drafts) : []
  const ownTargets = showTargets && selectedUnit ? ownNeighbors(map, selectedUnit, state.units) : []
  const pickOwn = (to: string) => {
    if (!selectedUnit) return
    const r = pickOwnProvince(map, selectedUnit, to, state.units, drafts, (a, b) => areFriends(state, a, b))
    if (!r) return
    if (r.order) setDrafts({ ...drafts, [selectedUnit.id]: r.order })
    setOwnNote({ unit: selectedUnit.id, key: r.notice })
  }

  // Адмін-інструмент діє лише на вкладці «Правка»
  const ts: ToolState = admin.tab === 'edit' ? admin.ts : { ...admin.ts, tool: 'view' }
  // У ведучого інструменти правки діють лише на його вкладці
  const toolActive = adminMode && (!leader || tab === null || tab === 'lead') && ts.tool !== 'view'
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
    if (!canArmy) return
    if (selectedUnit && pickable.includes(id)) setDrafts({ ...drafts, [selectedUnit.id]: { type: 'supportMove', unit: selectedUnit.id, target: id } })
    else {
      const own = mine.some((u) => u.id === id)
      setSelected(own ? id : null)
      if (!own) return
    }
    setTab('orders')
  }
  // Список юнітів: клік завжди показує юніт на карті, а своїм чи тим, кого можна підтримати, ще й вибирає
  const canOrder = (u: Unit) => canArmy && state.phase === 'move' && !over && u.owner === power
  const pickFromList = (u: Unit) => {
    if (canOrder(u) || pickable.includes(u.id)) selectUnit(u.id)
    mapFocus.show(provOf(u.at))
  }

  /** Без права на накази зрада йде хосту одразу, бо кнопки «Здати накази» немає */
  const toggleBetray = (o: string, on: boolean) => {
    const next = on ? [...betray, o] : betray.filter((x) => x !== o)
    setBetray(next)
    if (!canArmy) net?.orders([], next)
  }
  const submitter = view.submittedBy && view.submittedBy !== view.you ? view.players.find((x) => x.id === view.submittedBy) : undefined
  const submitterLine = submitter && <p className="hint" role="status">{t('crew.submittedBy', { name: safe(submitter.name) })}</p>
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
    net?.form(buildsFromDraft(map, builds), [...new Set(disbands)])
  }

  // Перед здачею наказів і ФОРМУ перевіряємо чернетку; Ctrl+Enter іде тим самим шляхом, що й кнопка
  const { pending, guard, close } = useSubmitGuard()
  const friends = (a: string, b: string) => areFriends(state, a, b)
  const canForm = !!st && (st.excess > 0 || slots.length > 0)
  const askSubmitOrders = () => guard(power ? checkOrders(map, state, power, drafts, friends) : [], submitOrders)
  const askSubmitForm = () => guard(power ? checkForm(map, state, power, builds, disbands) : [], submitForm)
  const submitCurrent = (): boolean => {
    if (!power || !canArmy || over) return false
    if (state.phase === 'move') askSubmitOrders()
    else if (state.phase === 'retreat' && myRetreats.length > 0) submitRetreats()
    else if (state.phase === 'form' && canForm) askSubmitForm()
    else return false
    return true
  }
  // Здача наказів унизу аркуша: одна кнопка на фазу, лише коли є що здавати
  const action = adminMode || !power || !canArmy || over ? null
    : state.phase === 'move' ? { run: askSubmitOrders, text: done ? t('game.updateOrders') : t('game.submitOrders') }
    : state.phase === 'retreat' && myRetreats.length > 0 ? { run: submitRetreats, text: done ? t('game.update') : t('game.submitRetreat') }
    : state.phase === 'form' && canForm ? { run: askSubmitForm, text: done ? t('game.update') : t('game.submitForm') }
    : null
  useHotkeys(!adminMode && !!power && canArmy && !over && !replayOpen, (action) => {
    if (action.type === 'submit') return submitCurrent()
    if (state.phase !== 'move') return false
    const r = runHotkey(action, { map, units: state.units, mine, drafts, selected, friends })
    if (!r) return false
    if (r.drafts) setDrafts(r.drafts)
    if (r.selected !== undefined) setSelected(r.selected)
    setTab('orders')
    return true
  })

  const others = map.powers.filter((p) => p !== power && !state.eliminated.includes(p))
  const totalSc = Object.values(map.provinces).filter((x) => x.supplyCenter).length
  const scOf = (p: string) => Object.values(map.provinces).filter((x) => x.supplyCenter && state.owners[x.id] === p).length
  const myAlliances = state.alliances.filter((a) => a.a === power || a.b === power)
  const incoming = state.proposals.filter((p) => p.to === power)
  const outgoing = state.proposals.filter((p) => p.from === power)

  // Накази для списку: чернетка, а для флотів на шляху армії ще й автоматичний конвой
  const given = { ...drafts, ...Object.fromEntries(orders.map((o) => [o.unit, o])) }
  const idle = canArmy && ((state.phase === 'retreat' && myRetreats.length === 0) || state.phase === 'paint')
  const ordersPage = (
    <>
      {power && !over && !canArmy && (
        <section className="card">
          <p>{done ? t('crew.ordersIn') : t('crew.ordersWait')}</p>
          {submitterLine}
        </section>
      )}
      {power && canArmy && !over && state.phase === 'move' && (
        <section className="card">
          {selectedUnit && <button type="button" className="small ghost unit-back" onClick={() => setSelected(null)}><ArrowLeft {...ICON} /> {t('units.back')}</button>}
          {selectedUnit
            ? <OrderPanel powerName={pname} map={map} units={state.units} unit={selectedUnit} order={drafts[selectedUnit.id]} drafts={drafts} friends={friends}
                onRename={(name) => net?.rename(selectedUnit.id, name)}
                onChange={(o) => setDrafts({ ...drafts, [selectedUnit.id]: o })} />
            : (
              <>
                <p className="hint">{t('game.orderHintNet')}</p>
                <UnitRows map={map} units={mine} all={state.units} orders={given} selected={selected} canOrder={canOrder} onPick={pickFromList} />
              </>
            )}
          {selectedUnit && ownNote?.unit === selectedUnit.id && <p className="hint" role="status">{t(ownNote.key)}</p>}
          {selectedUnit && (
            <HelpAsk key={selectedUnit.id} map={map} order={drafts[selectedUnit.id]} powerName={pname}
              bots={view.bots.map((b) => b.power).filter((b) => b !== power && !state.eliminated.includes(b))}
              asked={view.myHelp?.find((h) => h.unit === selectedUnit.id)}
              onAsk={(bot, to) => net?.help(bot, selectedUnit.id, to)} />
          )}
        </section>
      )}
      {power && canArmy && !over && state.phase === 'retreat' && myRetreats.length > 0 && (
        <section className="card">
          <h3>{t('game.retreat')}</h3>
          <RetreatPanel map={map} state={state} retreats={myRetreats} choices={retreats} onChange={setRetreats} />
        </section>
      )}
      {power && canArmy && !over && state.phase === 'form' && st && (
        <section className="card">
          <h3>{t('game.form')}</h3>
          <p>{t('game.unitsOf', { units: st.units, limit: st.limit })}</p>
          <FormPanel map={map} state={state} power={power} disbands={disbands} builds={builds} onDisbands={setDisbands} onBuilds={setBuilds} emptyText={t('game.noChangesNet')} />
        </section>
      )}
      {idle && <section className="card"><p className="empty">{t('side.nothing')}</p></section>}
    </>
  )
  const adminPanel = adminMode && <AdminPanel map={map} mapView={mapView} view={view} state={state} info={info} ui={admin} message={adminMsg} onEdit={runEdit} onRollback={runRollback} />
  const powersPage = (
    <>
      {!adminMode && power && <CrewCard view={view} power={power} />}
      <section className="card">
        {adminMode && <h3>{t('game.powers')}</h3>}
        <div className="scores">
          {map.powers.filter((p) => !state.eliminated.includes(p)).map((p) => {
            const who = holder(p)
            return (
            <div className={`score${p === power ? ' mine' : ''}`} key={p}>
              {icon(p)}
              <span className="name">{pname(p)}
                {who && <small className={`player${who.offline ? ' offline' : ''}`} title={who.title}>{who.label}{who.offline && ` ${t('room.offline')}`}</small>}
              </span>
              <span className="bar" aria-hidden="true"><span style={{ width: `${(scOf(p) / totalSc) * 100}%`, background: pcolor(p) }} /></span>
              <span className="num">{view.submitted.includes(p) && <span role="img" title={t('game.done')} aria-label={t('game.done')}><Seal size={22} /></span>}{scOf(p)} / {totalSc}</span>
            </div>
            )
          })}
        </div>
        {spectators.length > 0 && <p className="hint">{t('room.spectators', { n: spectators.length })}: {spectators.map((x) => safe(x.name)).join(', ')}</p>}
      </section>
      {isHost && !over && <SeatsCard view={view} map={map} mapView={mapView} />}
      {isHost && <BotSeats view={view} map={map} mapView={mapView} />}
    </>
  )
  const diplomacyPage = (
    <>
      {power && (
        <section className="card">
          {!canTalk && <p className="hint">{t('crew.noDiplomacy')}</p>}
          {canTalk && <div className="row">
            {others.filter((o) => !myAlliances.some((a) => a.a === o || a.b === o)).map((o) => (
              <button key={o} className="small" disabled={outgoing.some((p) => p.to === o)} onClick={() => net?.ally('propose', o)}>
                {t('ally.proposeTo', { power: pname(o) })}
              </button>
            ))}
          </div>}
          {incoming.map((p) => (
            <div className="alliance" key={p.from}>
              <div className="who">{icon(p.from, 16)} {t('ally.proposesAlliance', { power: pname(p.from) })}</div>
              {canTalk && <div className="row">
                <button className="small" onClick={() => net?.ally('accept', p.from)}>{t('ally.accept')}</button>
                <button className="small danger" onClick={() => net?.ally('decline', p.from)}>{t('ally.decline')}</button>
              </div>}
            </div>
          ))}
          {myAlliances.map((a) => {
            const o = a.a === power ? a.b : a.a
            return (
              <div className="alliance" key={o}>
                <div className="who">{icon(o, 16)} {pname(o)} <span className="tag">{a.announced ? t('ally.announced') : t('ally.secret')}</span></div>
                <div className="row">
                  {canTalk && !a.announced && <button className="small" onClick={() => net?.ally('announce', o)}>{t('ally.announce')}</button>}
                  {canTalk && <button className="small danger" onClick={() => net?.ally('break', o)}>{t('ally.breakNow')}</button>}
                  {state.phase === 'move' && (
                    <label><input type="checkbox" checked={betray.includes(o)} disabled={!canTalk}
                      onChange={(e) => toggleBetray(o, e.target.checked)} /> {t('ally.betrayThisTurn')}</label>
                  )}
                </div>
              </div>
            )
          })}
          {myAlliances.length === 0 && incoming.length === 0 && <p className="empty">{t('ally.noneDot')}</p>}
          <TreatyPanel map={map} state={state} power={power} others={others} pname={pname} icon={icon} readOnly={!canTalk}
            onPropose={(_from, to, clauses) => net?.treaty('propose', to, { clauses })}
            onAccept={(_me, x) => net?.treaty('accept', x.proposedBy, { id: x.id })}
            onDecline={(_me, x) => net?.treaty('decline', x.proposedBy, { id: x.id })}
            onCancel={(me, x) => net?.treaty('cancel', x.a === me ? x.b : x.a, { id: x.id })}
            onAnnounce={(me, x) => net?.treaty('announce', x.a === me ? x.b : x.a, { id: x.id })} />
        </section>
      )}
    </>
  )
  const logPage = (
    <>
      {gameKey && <NotesCard map={map} ns={ns} />}

      <section className="card">
        <h3>{t('game.log')}</h3>
        <ul className="log">{[...view.log].reverse().map((l, i) => <li key={i}>{tr(l)}</li>)}</ul>
      </section>
    </>
  )
  const asks = power && canTalk ? incoming.length + groupTreaties(power, visibleTreaties(state, power)).incoming.length : 0
  const unrated = state.phase === 'move' && !over ? unratedPowers(info?.press?.drafts ?? []).length : 0
  const leadTab: SideTab = { id: 'lead', label: t('leader.tab'), icon: Gavel, content: adminPanel }
  const pressTab: SideTab | null = view.led && view.press
    ? { id: 'press', label: t('press.title'), icon: Newspaper, count: leader ? unrated : undefined, mark: press.unread, content: leader
        ? <LeaderPress view={view} drafts={info?.press?.drafts} press={press} order={map.powers} pname={pname} icon={icon} onDone={reloadInfo} />
        : <PressPage view={view} press={press} order={map.powers} pname={pname} pcolor={pcolor} icon={icon} /> }
    : null
  const tabs: SideTab[] = [
    ...(leader ? [leadTab, ...(pressTab ? [pressTab] : [])] : []),
    ...(power && !over ? [{ id: 'orders' as const, label: t('game.orders'), icon: Stamp, content: ordersPage }] : []),
    { id: 'units', label: t('units.title'), icon: Shield, content: (
      <UnitList map={map} units={state.units} powers={map.powers} me={power} fog={!!visible} orders={state.phase === 'move' ? given : undefined}
        selected={selected} canOrder={canOrder} onPick={pickFromList} pname={pname} icon={icon} />
    ) },
    ...(power ? [{ id: 'diplomacy' as const, label: t('ally.title'), icon: Handshake, count: asks, content: diplomacyPage }] : []),
    { id: 'powers', label: t('game.powers'), icon: Flag, content: powersPage },
    { id: 'log', label: t('game.log'), icon: ScrollText, content: logPage },
    ...(!leader && pressTab ? [pressTab] : [])
  ]
  const homeTab: SideTabId = leader ? 'lead' : !power || over ? 'powers' : canArmy ? 'orders' : canTalk ? 'diplomacy' : 'powers'
  const activeTab = tab && tabs.some((x) => x.id === tab) ? tab : homeTab

  return (
    <div className="game">
      <Hud map={map} state={state} view={mapView} power={power} menu={
            <GameMenu nickname={view.players.find((x) => x.id === view.you)?.name} onRename={(n) => net?.setName(n)} onLeave={onLeave} onReport={report} reportHost={isHost}
              draw={canDraw && power ? { voted: !!state.drawVotes?.includes(power), onToggle: () => net?.draw(!state.drawVotes?.includes(power)) } : undefined} />
      } />
      <div className="board">
        <MapView map={map} view={mapView} state={state} visible={visible} selected={toolActive ? (ts.unit ?? null) : selected}
          orders={state.phase === 'move' ? (adminMode && info ? [...orders, ...othersOrders(info, state.units, power)] : orders) : []}
          onSelectUnit={selectUnit} targets={toolActive ? adminTargets : targets} pickableUnits={toolActive ? [] : pickable}
          ownTargets={ownTargets} onPickOwn={pickOwn} me={power ?? undefined}
          onPickTarget={(to) => (toolActive ? adminPickProvince(provOf(to)) : selectedUnit && setDrafts({ ...drafts, [selectedUnit.id]: { type: 'move', unit: selectedUnit.id, to } }))}
          onPickProvince={toolActive ? adminPickProvince : gameKey && ns.mode ? openNote : undefined}
          tooltip={tooltips} notes={ns.notes} activeNote={ns.active} onPinClick={openNote} focus={mapFocus.focus} {...summaryLayer.mapProps} />
        {summaryLayer.dialog}
        {!spectator && <ChatPanel chat={chat} power={power} others={map.powers.filter((p) => p !== power && (!leader || crewOf(view.players, p).length > 0))} looks={mapView.powers} crewed={crew.length > 1} leader={leader} led={view.led} />}
      </div>
      <aside className="sidebar">
        <div className="sidebar-scroll">
        <section className="card">
          {!state.winners.length && <p className="phase-hint">{leader ? t('leader.hint') : t(`phase.hint.${state.phase}`)}</p>}
          {!over && draw.votes.length > 0 && <p className="draw-status" role="status">{t('draw.status', { powers: draw.votes.map(pname).join(', '), n: draw.votes.length, total: draw.total })}</p>}
          {spectator && !over && <p className="hint">{t('spectator.note')}</p>}
          {!over && <DeadlineBox deadline={view.deadline} left={deadlineLeft} onSet={isHost ? (o) => net?.setDeadline(o) : undefined} />}
          {!power && !leader && <p className="hint">{t('game.observer')}</p>}
          {over && <div className="winner" role="status"><small>{state.drawn ? t('game.drawn') : t('game.winners')}</small>{state.winners.map(pname).join(', ')}</div>}
          <div className="row">
            {state.options?.fog && <span className="tag" title={t('game.fogTitle')}>{t('game.fogBadge')}</span>}
            {summary && !summaryUi.open && <button className="small" onClick={summaryUi.show}>{t('summary.open')}</button>}
            {over && (frames || view.replayReady) && <button className="primary" disabled={replayLoading} onClick={openReplay}>{replayLoading ? t('replay.loading') : t('replay.open')}</button>}
            {isHost && !leader && !over && <button className={`small${due ? ' due' : ''}`} onClick={() => net?.force({ turn: view.state.turn, phase: view.state.phase })}>{t('game.forceNow')}</button>}
            {isHost && !leader && <button className="small" aria-pressed={adminMode} onClick={() => admin.setOpen(!admin.open)}>{adminMode ? t('admin.close') : t('admin.open')}</button>}
          </div>
        </section>

        {/* В адмін-панелі свої вкладки, тож решта карток лежить під нею підряд */}
        {!leader && adminPanel}

        {adminMode && !leader ? <>{powersPage}{logPage}</> : <SideTabs tabs={tabs} active={activeTab} onTab={setTab} />}
        </div>
        {action && (
          <div className="sidebar-action">
            <button className="primary" onClick={action.run}><Seal />{action.text}</button>
            {done && state.phase === 'move' && <p className="hint" role="status">{t(view.led ? 'leader.submitted' : 'game.submitted')}</p>}
            {submitterLine}
          </div>
        )}
        {leader && <LeaderBar map={map} view={view} press={press} drafts={info?.press?.drafts} pname={pname} />}
      </aside>
      {pending && <CheckDialog map={map} units={state.units} warnings={pending.warnings} onSelect={(id) => { setSelected(id); setTab('orders') }} onSubmit={pending.run} onClose={close} />}
      {replayOpen && frames && <Replay map={map} view={mapView} base={state} frames={frames} onClose={() => setReplayOpen(false)} />}
    </div>
  )
}
