import { useEffect, useRef, useState } from 'react'
import { answerHelp, applyBotDiplomacy, applyPledges, botDecisions, botReactions, createRng, phraseFor, playerState, type BotLevel, type HelpRequest, type Pledge, type Reaction } from '../bot'
import type { HelpStatus } from '../shared/protocol'
import { buildBugReport, saveBugReport } from './bugReport'
import { GameMenu } from './GameMenu'
import { HelpAsk } from './HelpAsk'
import type { GameMap, GameState, Order, PowerId, RetreatChoice } from '../core'
import { acceptTreaty, announceTreaty, areFriends, cancelTreaty, checkTreaties, declineTreaty, proposeTreaty, recordFrame, recordViolations, type Clause, type MoveResult, type ReplayFrame, acceptAlliance, buildSlots, formStatus, announceAlliance, applyFormPhase, breakAlliance, declineAlliance, proposeAlliance, applyMovePhase, applyPaintPhase, applyRetreatPhase, createGame, renameUnit, validateOrder } from '../core'
import { getLang, powerName, provinceName, t, tr, useLang } from './i18n'
import { weekLabel } from './i18n/calendar'
import type { ChatMessage } from '../shared/protocol'
import { ChatWindow } from './Chat'
import { MapView } from './MapView'
import { FormPanel } from './FormPanel'
import { OrderPanel } from './OrderPanel'
import { PowerIcon } from './PowerIcon'
import { RetreatPanel } from './RetreatPanel'
import { TreatyPanel } from './TreatyPanel'
import { Replay } from './replay/Replay'
import { buildsFromDraft, moveOptions, type BuildDraft, supportableUnits, withConvoys } from './orderDraft'
import type { MapView as View } from './mapData'
import { worthSaving, writeLocalSave, type LocalSave } from './localSave'

interface Props {
  map: GameMap
  /** Id карти: для автозбереження */
  mapId: string
  /** Власна карта: потрапляє в автозбереження, щоб партію можна було продовжити без бібліотеки */
  customMap?: LocalSave['customMap']
  /** Продовження збереженої партії */
  initial?: LocalSave
  view: View
  /** Одиночна гра: людина грає лише за цю державу, решту ведуть боти */
  human?: PowerId
  botLevel?: BotLevel
  /** Вихід з партії в головне меню */
  onExit: () => void
}

const newSeed = (): number => Math.floor(Math.random() * 4294967296)

/** Локальна гра на одному ПК: або всі накази вводить одна людина, або (з `human`) вона грає проти ботів */
export function LocalGame({ map, mapId, customMap, view, human, botLevel = 'easy', initial, onExit }: Props) {
  useLang()
  const [game, setGame] = useState<GameState>(() => initial?.game ?? createGame(map))
  const [drafts, setDrafts] = useState<Record<string, Order>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [retreats, setRetreats] = useState<Record<string, string>>({})
  const [builds, setBuilds] = useState<BuildDraft>({})
  const [disbands, setDisbands] = useState<string[]>([])
  const [log, setLog] = useState<string[]>(() => initial?.log ?? [])
  // Одиночна гра: фрази ботів ідуть в окреме вікно чату, а не в журнал
  const [chat, setChat] = useState<ChatMessage[]>(() => initial?.chat ?? [])
  const [chatOpen, setChatOpen] = useState(true)
  const [chatUnread, setChatUnread] = useState(0)
  const [betrayals, setBetrayals] = useState<string[]>([]) // "a|b": розірвати союз у цей хід
  const [frames, setFrames] = useState<ReplayFrame[]>(() => initial?.frames ?? [])
  const [replayOpen, setReplayOpen] = useState(false)
  useEffect(() => setFrames((f) => recordFrame(f, game)), [game])
  // Автозбереження після кожної зміни, щоб партію можна було продовжити з меню
  useEffect(() => {
    if (!worthSaving(game)) return
    writeLocalSave(localStorage, { v: 1, mode: human ? 'solo' : 'local', mapId, ...(customMap ? { customMap } : {}), ...(human ? { human, botLevel } : {}), game, log, chat, frames, savedAt: Date.now() })
  }, [game, log, chat, frames, human, botLevel, mapId, customMap])

  const unitMap = new Map(game.units.map((u) => [u.id, u]))
  const note = (line: string) => setLog((l) => [line, ...l].slice(0, 30))
  const selectedUnit = selected ? unitMap.get(selected) : undefined
  const solo = human !== undefined
  const validOrders = Object.values(drafts).filter((o) => {
    const u = unitMap.get(o.unit)
    return u && (!solo || u.owner === human) && !validateOrder(map, u, o, unitMap, (a, b) => areFriends(game, a, b))
  })
  // Куди може піти вибраний юніт: підсвічується на карті, клік ставить Мув
  const showTargets = game.phase === 'move' && !game.winners.length && selectedUnit && ['hold', 'move'].includes(drafts[selectedUnit.id]?.type ?? 'hold')
  const targets = showTargets && selectedUnit ? moveOptions(map, selectedUnit, game.units, drafts) : []
  const pickTarget = (to: string) => {
    if (selectedUnit) setDrafts({ ...drafts, [selectedUnit.id]: { type: 'move', unit: selectedUnit.id, to } })
  }
  // Режим вибору підтримуваного: сапмув обрано, але юніта ще не названо
  const draftOfSelected = selectedUnit ? drafts[selectedUnit.id] : undefined
  const pickable = game.phase === 'move' && selectedUnit && draftOfSelected?.type === 'supportMove' && !draftOfSelected.target
    ? supportableUnits(game.units, selectedUnit, (a, b) => areFriends(game, a, b)).map((u) => u.id)
    : []
  const selectUnit = (id: string) => {
    if (selectedUnit && pickable.includes(id)) setDrafts({ ...drafts, [selectedUnit.id]: { type: 'supportMove', unit: selectedUnit.id, target: id } })
    else if (!solo || unitMap.get(id)?.owner === human) setSelected(id)
  }
  // Накази Конвой для флотів на шляху армії додаються автоматично
  const orders = withConvoys(map, game.units, validOrders)

  // Одиночна гра: прохання до ботів про допомогу. Зерно ходу спільне для відповіді й розрахунку, тож план бота той самий
  const moveSeed = useRef<number | null>(null)
  const planSeed = (): number => (moveSeed.current ??= newSeed())
  const [help, setHelp] = useState<{ status: HelpStatus; req: HelpRequest; pledge: Pledge | null }[]>([])
  const askHelp = (bot: PowerId, unit: string, to?: string) => {
    if (!solo || help.some((h) => h.req.unit === unit)) return
    const d = botDecisions(map, game, [human], botLevel, planSeed())
    const own = new Set(game.units.filter((u) => u.owner === bot).map((u) => u.id))
    const plan = { orders: d.orders.filter((o) => own.has(o.unit)), betray: d.betrayals.filter(([a]) => a === bot).map(([, b]) => b) }
    const req: HelpRequest = { from: human, unit, ...(to ? { to } : {}) }
    const taken = new Set(help.flatMap((h) => (h.status.bot === bot && h.pledge ? [h.pledge.order.unit] : [])))
    const { reply, order } = answerHelp({ map, power: bot, state: game, seed: 0 }, req, plan, taken)
    setHelp([...help, { status: { unit, bot, reply, ...(to ? { to } : {}) }, req, pledge: order ? { req, order } : null }])
    say({ from: bot, to: human, trigger: reply === 'yes' ? 'helpYes' : reply === 'no' ? 'helpNo' : 'helpNotAlly', other: human })
  }

  const resolveMove = () => {
    // Пара [той, хто зраджує, кого зраджують]: у одиночній грі зраджує людина
    const pairs = betrayals.map((k) => k.split('|') as [string, string]).map(([a, b]): [string, string] => (solo && b === human ? [b, a] : [a, b]))
    const bots = solo ? botDecisions(map, game, [human], botLevel, planSeed()) : null
    const allPairs = [...pairs, ...(bots?.betrayals ?? [])]
    const pledges = help.flatMap((h) => (h.pledge ? [h.pledge] : []))
    const all = applyPledges([...orders, ...(bots?.orders ?? [])], pledges)
    const { state, result } = applyMovePhase(map, game, all, allPairs)
    moveSeed.current = null
    setHelp([])
    const moved = Object.values(result.report).filter((r) => r.moved).length
    note(t('log.turn', { turn: game.turn, moved, dislodged: result.dislodged.length }))
    setGame(botTurn(game, reportViolations(game, state, all, result), allPairs))
    setDrafts({})
    setSelected(null)
    setRetreats({})
    setBetrayals([])
  }
  const resolveRetreat = () => {
    const own: RetreatChoice[] = Object.entries(retreats).filter(([, to]) => to).map(([unit, to]) => ({ unit, to }))
    const choices = solo ? [...own, ...botDecisions(map, game, [human], botLevel, newSeed()).choices] : own
    setGame(reportViolations(game, applyRetreatPhase(map, game, choices)))
    note(t('log.retreatDone'))
  }
  const resolvePaint = () => {
    setGame(reportViolations(game, applyPaintPhase(map, game)))
    note(t('log.paintDone'))
  }
  const resolveForm = () => {
    const list = buildsFromDraft(map, builds)
    const bots = solo ? botDecisions(map, game, [human], botLevel, newSeed()) : null
    const next = reportViolations(game, applyFormPhase(map, game, { builds: [...list, ...(bots?.builds ?? [])], disbands: [...disbands, ...(bots?.disbands ?? [])] }))
    note(next.winners.length ? t('log.victory', { winners: next.winners.map(pname).join(', ') }) : t('log.formDone'))
    setGame(botTurn(game, next, []))
    setBuilds({})
    setDisbands([])
  }

  const act = (f: () => GameState, text: string) => {
    try {
      const next = f()
      setGame(botTurn(game, next, []))
      note(text)
    } catch (e) {
      note(t('log.error', { message: tr((e as Error).message) }))
    }
  }
  const pname = (p: string) => powerName(view.powers[p], p)
  /** Порушення договорів за щойно пораховану фазу: в історію договору й у журнал (таємні лише тим, хто в них є, в одиночній грі) */
  const reportViolations = (before: GameState, after: GameState, phaseOrders?: Order[], result?: MoveResult): GameState => {
    if (!before.treaties?.length) return after
    const { state, fresh } = recordViolations(after, checkTreaties(map, before, after, phaseOrders, result), before.turn)
    for (const v of fresh) {
      const x = state.treaties?.find((y) => y.id === v.treatyId)
      if (!x || (solo && !x.announced && x.a !== human && x.b !== human)) continue
      const clause = v.clause.t === 'nonAggression' ? t('treaty.short.nonAggression') : t('treaty.short.claim', { province: map.provinces[v.clause.province] ? provinceName(map.provinces[v.clause.province]!) : v.clause.province })
      note(t('log.treatyViolated', { power: pname(v.violator), other: pname(x.a === v.violator ? x.b : x.a), clause }))
    }
    return state
  }
  // Одиночна гра: боти пишуть фрази-реакції в журнал і відповідають на союзи
  const proposedTurn = useRef(new Map<PowerId, number>())
  const say = (r: Reaction) => {
    if (r.to !== 'all' && r.to !== human) return
    const text = phraseFor(r.trigger, r.from, getLang(), createRng(newSeed()), r.other ? pname(r.other) : '')
    setChat((c) => [...c, { id: (c.at(-1)?.id ?? 0) + 1, from: r.from, to: r.to, at: Date.now(), text }].slice(-200))
    if (!chatOpen) setChatUnread((n) => n + 1)
  }
  const botTurn = (prev: GameState, next: GameState, pairs: readonly (readonly [PowerId, PowerId])[]): GameState => {
    if (!solo) return next
    const bots = new Map(map.powers.filter((p) => p !== human && !next.eliminated.includes(p)).map((p) => [p, botLevel]))
    const talk = applyBotDiplomacy(map, next, bots, newSeed(), (p) => proposedTurn.current.get(p) !== next.turn)
    for (const p of talk.proposed) proposedTurn.current.set(p, next.turn)
    for (const r of [...botReactions(map, prev, next, pairs, (p) => p !== human), ...talk.reactions]) say(r)
    return talk.state
  }
  const pcolor = (p: string) => view.powers[p]?.color ?? '#888'
  const icon = (p: string, size?: number) => <PowerIcon look={view.powers[p]} id={p} size={size} />
  const [treatyActor, setTreatyActor] = useState<PowerId>(human ?? map.powers[0] ?? '')
  const [offer, setOffer] = useState<{ from: string; to: string }>(() => {
    const from = human ?? map.powers[0] ?? ''
    return { from, to: map.powers.find((p) => p !== from) ?? '' }
  })

  const powers: PowerId[] = map.powers.filter((p) => !game.eliminated.includes(p))
  // Одиночна гра: фази, де людині нема що вводити, проходять самі
  useEffect(() => {
    if (!solo || game.winners.length) return
    const st = formStatus(game, human)
    const needsForm = st.excess > 0 || (st.room > 0 && buildSlots(map, game, human).length > 0)
    if (game.phase === 'paint') resolvePaint()
    else if (game.phase === 'retreat' && !game.retreats.some((r) => r.unit.owner === human)) resolveRetreat()
    else if (game.phase === 'form' && !needsForm) resolveForm()
  }, [game])
  const myPowers = solo ? powers.filter((p) => p === human) : powers
  const totalSc = Object.values(map.provinces).filter((x) => x.supplyCenter).length
  const scOf = (p: string) => Object.values(map.provinces).filter((x) => x.supplyCenter && game.owners[x.id] === p).length
  const over = game.winners.length > 0
  // Одиночна гра: людина бачить лише свої союзи й пропозиції (боти між собою таємні)
  const shownAlliances = solo ? playerState(game, human).alliances : game.alliances
  const shownProposals = solo ? game.proposals.filter((p) => p.from === human || p.to === human) : game.proposals
  return (
    <div className="game">
      <div className="board">
        <MapView map={map} view={view} state={game} orders={game.phase === 'move' ? orders : []} selected={selected} onSelectUnit={selectUnit} targets={targets} onPickTarget={pickTarget} pickableUnits={pickable} />
        {solo && <ChatWindow open={chatOpen} setOpen={(o) => { setChatOpen(o); if (o) setChatUnread(0) }} messages={chat} looks={view.powers}
          unread={chatUnread} note={t('chat.botsOnly')} />}
      </div>
      <aside className="sidebar">
        <div className="sidebar-scroll">
        <section className="card">
          <div className="phase">
            <span className="turn">{t('phase.turn', { turn: game.turn })}</span>
            <span className="badge">{t(`phase.${game.phase}`)}</span>
          </div>
          <p className="week">{weekLabel(game.turn)}</p>
          {!game.winners.length && <p className="phase-hint">{t(`phase.hint.${game.phase}`)}</p>}
          {solo && <p className="you-play">{icon(human, 22)}{t('game.youPlay')} <b style={{ color: pcolor(human) }}>{pname(human)}</b>.</p>}
          {over && <div className="winner" role="status">🏆 {t('game.winners')} {game.winners.map(pname).join(', ')}</div>}
          <GameMenu leaveConfirm={t('gameMenu.localLeaveConfirm')} onLeave={onExit}
            onReport={(description) => saveBugReport(buildBugReport({ mode: human ? 'solo' : 'local', mapId, description, state: game, log, replay: frames, orders: Object.values(drafts) }))} />
          {frames.length > 1 && <button className={over ? 'primary' : 'small ghost'} onClick={() => setReplayOpen(true)}>{t('replay.open')}</button>}
        </section>

        <section className="card">
          <h2>{t('game.powers')}</h2>
          <div className="scores">
            {powers.map((p) => {
              const n = scOf(p)
              return (
                <div className={`score${solo && p === human ? ' mine' : ''}`} key={p}>
                  {icon(p)}
                  <span className="name">{pname(p)}
                    {solo && <small className="player">{p === human ? t('game.you') : t('bots.tag')}</small>}
                  </span>
                  <span className="bar" aria-hidden="true"><span style={{ width: `${(n / totalSc) * 100}%`, background: pcolor(p) }} /></span>
                  <span className="num">{n} / {totalSc} {t('game.sc')}</span>
                </div>
              )
            })}
          </div>
        </section>

        {!over && game.phase === 'move' && (
          <section className="card">
            <h2>{t('game.orders')}</h2>
            {selectedUnit
              ? <OrderPanel powerName={pname} map={map} units={game.units} unit={selectedUnit} order={drafts[selectedUnit.id]} drafts={drafts} friends={(a, b) => areFriends(game, a, b)}
                  onRename={(name) => setGame(renameUnit(game, selectedUnit.owner, selectedUnit.id, name))}
                  onChange={(o) => setDrafts({ ...drafts, [selectedUnit.id]: o })} />
              : <p>{t('game.orderHintLocal')}</p>}
            {solo && selectedUnit && (
              <HelpAsk key={selectedUnit.id} map={map} order={drafts[selectedUnit.id]} powerName={pname}
                bots={powers.filter((p) => p !== human)} asked={help.find((h) => h.req.unit === selectedUnit.id)?.status}
                onAsk={(bot, to) => askHelp(bot, selectedUnit.id, to)} />
            )}
          </section>
        )}
        {!over && game.phase === 'retreat' && (
          <section className="card">
            <h2>{t('game.retreat')}</h2>
            <RetreatPanel map={map} state={game} retreats={game.retreats.filter((r) => !solo || r.unit.owner === human)} choices={retreats} onChange={setRetreats} ownerName={pname} />
          </section>
        )}
        {!over && game.phase === 'paint' && (
          <section className="card">
            <h2>{t('game.paint')}</h2>
            <p>{t('game.paintHint')}</p>
          </section>
        )}
        {!over && game.phase === 'form' && (
          <section className="card">
            <h2>{t('game.form')}</h2>
            {myPowers.map((p) => {
              const st = formStatus(game, p)
              return (
                <fieldset key={p}>
                  <legend style={{ color: pcolor(p) }}>{t('game.formStatus', { power: pname(p), units: st.units, limit: st.limit })}</legend>
                  <FormPanel map={map} state={game} power={p} disbands={disbands} builds={builds} onDisbands={setDisbands} onBuilds={setBuilds} emptyText={t('game.noChanges')} />
                </fieldset>
              )
            })}
          </section>
        )}

        <section className="card">
          <h3>{t('ally.title')}</h3>
          <div className="row">
            {!solo && <><select value={offer.from} onChange={(e) => setOffer({ ...offer, from: e.target.value })}>
              {powers.map((p) => <option key={p} value={p}>{pname(p)}</option>)}
            </select>
            <span>→</span></>}
            <select value={offer.to} onChange={(e) => setOffer({ ...offer, to: e.target.value })}>
              {powers.filter((p) => !solo || p !== human).map((p) => <option key={p} value={p}>{pname(p)}</option>)}
            </select>
            <button className="small" onClick={() => act(() => proposeAlliance(game, offer.from, offer.to), t('log.proposes', { from: pname(offer.from), to: pname(offer.to) }))}>{t('ally.propose')}</button>
          </div>
          {shownProposals.map((p) => (
            <div className="alliance" key={`${p.from}-${p.to}`}>
              <div className="who">{icon(p.from, 16)} {pname(p.from)} → {icon(p.to, 16)} {pname(p.to)} <span className="tag">{t('ally.proposal')}</span></div>
              {(!solo || p.to === human) && <div className="row">
                <button className="small" onClick={() => { act(() => acceptAlliance(game, p.to, p.from), t('log.allianceMade')); if (solo) say({ from: p.from, to: p.to, trigger: 'allyAccepted', other: p.to }) }}>{t('ally.accept')}</button>
                <button className="small danger" onClick={() => { act(() => declineAlliance(game, p.to, p.from), t('log.declined')); if (solo) say({ from: p.from, to: p.to, trigger: 'allyDeclined', other: p.to }) }}>{t('ally.decline')}</button>
              </div>}
            </div>
          ))}
          {shownAlliances.map((s) => (
            <div className="alliance" key={`${s.a}-${s.b}`}>
              <div className="who">{icon(s.a, 16)} {pname(s.a)} ⇄ {icon(s.b, 16)} {pname(s.b)} <span className="tag">{s.announced ? t('ally.announced') : t('ally.secret')}</span></div>
              <div className="row">
                {!s.announced && <button className="small" onClick={() => act(() => announceAlliance(game, s.a, s.b), t('log.announced'))}>{t('ally.announce')}</button>}
                <button className="small danger" onClick={() => { act(() => breakAlliance(game, s.a, s.b), t('log.broken')); if (solo) say({ from: s.a === human ? s.b : s.a, to: human, trigger: 'allyBroken', other: human }) }}>{t('ally.breakNow')}</button>
                <label><input type="checkbox" checked={betrayals.includes(`${s.a}|${s.b}`)}
                  onChange={(e) => setBetrayals(e.target.checked ? [...betrayals, `${s.a}|${s.b}`] : betrayals.filter((k) => k !== `${s.a}|${s.b}`))} />{t('ally.betrayThisTurn')}</label>
              </div>
            </div>
          ))}
          {!shownProposals.length && !shownAlliances.length && <p className="empty">{t('ally.none')}</p>}
          <TreatyPanel map={map} state={game} power={solo ? human : powers.includes(treatyActor) ? treatyActor : (powers[0] ?? treatyActor)} others={powers} pname={pname} icon={icon}
            {...(solo ? {} : { actors: powers, onActor: setTreatyActor })}
            onPropose={(from, to, clauses: Clause[]) => act(() => proposeTreaty(map, game, from, to, clauses), t('log.treatyProposes', { from: pname(from), to: pname(to) }))}
            onAccept={(me, x) => act(() => acceptTreaty(game, me, x.id), t('log.treatyMade'))}
            onDecline={(me, x) => act(() => declineTreaty(game, me, x.id), t('log.treatyDeclined'))}
            onCancel={(me, x) => act(() => cancelTreaty(game, me, x.id), t('log.treatyCancelled'))}
            onAnnounce={(me, x) => act(() => announceTreaty(game, me, x.id), t('log.treatyAnnounced'))} />
        </section>

        <section className="card">
          <h2>{t('game.log')}</h2>
          {log.length ? <ul className="log" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p className="empty">{t('game.logEmpty')}</p>}
        </section>
        </div>
        {!over && (
          <div className="sidebar-action">
            {game.phase === 'move' && <button className="primary" onClick={resolveMove}>{t('game.resolve')}</button>}
            {game.phase === 'retreat' && <button className="primary" onClick={resolveRetreat}>{t('game.doRetreat')}</button>}
            {game.phase === 'paint' && <button className="primary" onClick={resolvePaint}>{t('game.doPaint')}</button>}
            {game.phase === 'form' && <button className="primary" onClick={resolveForm}>{t('game.doForm')}</button>}
          </div>
        )}
      </aside>
      {replayOpen && <Replay map={map} view={view} base={game} frames={frames} onClose={() => setReplayOpen(false)} />}
    </div>
  )
}
