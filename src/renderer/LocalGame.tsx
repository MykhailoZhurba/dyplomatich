import { useEffect, useRef, useState } from 'react'
import { answerHelp, applyBotDiplomacy, applyPledges, botDecisions, botReactions, createBot, createRng, phraseFor, playerState, sanitizeBotMemory, syncDraw, updateBotMemory, type BotLevel, type BotMemory, type HelpRequest, type Pledge, type Reaction } from '../bot'
import type { HelpStatus } from '../shared/protocol'
import { allianceControls, betrayalPairs } from './allianceControls'
import { buildBugReport, saveBugReport } from './bugReport'
import { GameMenu } from './GameMenu'
import { HelpAsk } from './HelpAsk'
import type { GameMap, GameSetup, GameState, MoveResult, Order, PowerId, RetreatChoice, TurnSummary as Summary, Unit } from '../core'
import { acceptTreaty, announceTreaty, appendSummary, areFriends, cancelTreaty, checkTreaties, declineTreaty, proposeTreaty, recordViolations, type Clause, continuesSummary, drawTally, endInDraw, fogActive, fogged, recordFrame, summarizePhase, summaryVisibility, visibleProvinces, voteDraw, withdrawDraw, provOf, visibleTreaties, type ReplayFrame, acceptAlliance, buildSlots, formStatus, announceAlliance, applyFormPhase, breakAlliance, declineAlliance, proposeAlliance, applyMovePhase, applyPaintPhase, applyRetreatPhase, createGame, renameUnit, validateOrder } from '../core'
import { getLang, powerName, provinceName, t, tr, useLang } from './i18n'
import type { ChatMessage } from '../shared/protocol'
import { ChatWindow } from './Chat'
import { MapView } from './MapView'
import { NotesCard, useNotes } from './NotesPanel'
import { FormPanel } from './FormPanel'
import { OrderPanel } from './OrderPanel'
import { PowerIcon } from './PowerIcon'
import { RetreatPanel } from './RetreatPanel'
import { TreatyPanel } from './TreatyPanel'
import { useSummaryLayer, useSummaryUi } from './useTurnSummary'
import { Replay } from './replay/Replay'
import { CheckDialog, useSubmitGuard } from './CheckDialog'
import { emptyDraft, loadDraft, pruneDraft } from './draftStore'
import { runHotkey } from './hotkeys'
import { checkForm, checkOrders, type OrderWarning } from './orderCheck'
import { useDraftSync } from './useDraftSync'
import { useHotkeys } from './useHotkeys'
import { buildsFromDraft, moveOptions, ownNeighbors, pickOwnProvince, type BuildDraft, supportableUnits, withConvoys } from './orderDraft'
import type { MapView as View } from './mapData'
import { worthSaving, writeLocalSave, type LocalSave } from './localSave'
import { Coach } from './tutorial/Coach'
import { calmBotOrders, tutorialStart } from './tutorial/start'
import { useTutorial } from './tutorial/useTutorial'
import { addBetrayals, buildGameRecord, cleanCounts } from '../shared/stats'
import { addSoloStats, soloHolders } from './soloStats'
import { Hud } from './Hud'
import { ICON } from './icon'
import { Seal } from './Seal'
import { getSettings, useSettings } from './settings'
import { SideTabs, type SideTab, type SideTabId } from './SideTabs'
import { UnitList, UnitRows } from './UnitList'
import { useMapFocus } from './useMapFocus'
import { groupTreaties } from './treatyDraft'
import { ArrowLeft, ArrowLeftRight, ArrowRight, Flag, Handshake, ScrollText, Shield, Stamp } from 'lucide-react'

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
  /** Навчальна партія: стартова позиція навчання, панель тренера, спокійні боти; нічого не зберігається */
  tutorial?: boolean
  /** Режим перемоги й налаштування нової партії (для продовженої не потрібні: вони вже в стані) */
  setup?: GameSetup
  /** Вихід з партії в головне меню */
  onExit: () => void
}

const newSeed = (): number => Math.floor(Math.random() * 4294967296)
const newGameId = (): string => `${newSeed().toString(36)}${Date.now().toString(36)}`

const RECENT_ORDERS_MAX = 4

/** Локальна гра на одному ПК: або всі накази вводить одна людина, або (з `human`) вона грає проти ботів */
export function LocalGame({ map, mapId, customMap, view, human, botLevel = 'easy', tutorial = false, initial, setup, onExit }: Props) {
  useLang()
  const { tooltips } = useSettings()
  const [gameId] = useState(() => initial?.gameId ?? newGameId())
  const [game, setGame] = useState<GameState>(() => initial?.game ?? (tutorial ? tutorialStart(map) : createGame(map, setup?.victoryMode, setup?.options)))
  // Продовження партії: незздані накази цього ходу й фази повертаються зі сховища
  const [restored] = useState(() => {
    const g = initial?.game
    const saved = g && loadDraft(localStorage, { game: `local:${gameId}`, turn: g.turn, phase: g.phase, power: human ?? '*' })
    return g && saved ? pruneDraft(g, saved, human) : emptyDraft()
  })
  const [drafts, setDrafts] = useState<Record<string, Order>>(restored.orders)
  const [selected, setSelected] = useState<string | null>(null)
  // Закладка бічного аркуша: null = типова (накази, а після кінця гри держави). Кожна нова фаза повертає на типову
  const [tab, setTab] = useState<SideTabId | null>(null)
  useEffect(() => setTab(null), [game.turn, game.phase])
  const mapFocus = useMapFocus()
  const [ownNote, setOwnNote] = useState<{ unit: string; key: 'order.ownReplaced' | 'order.ownBlocked' } | null>(null)
  const [retreats, setRetreats] = useState<Record<string, string>>(restored.retreats)
  const [builds, setBuilds] = useState<BuildDraft>(restored.builds)
  const [disbands, setDisbands] = useState<string[]>(restored.disbands)
  const [log, setLog] = useState<string[]>(() => initial?.log ?? [])
  // Одиночна гра: фрази ботів ідуть в окреме вікно чату, а не в журнал
  const [chat, setChat] = useState<ChatMessage[]>(() => initial?.chat ?? [])
  const [chatOpen, setChatOpen] = useState(() => getSettings().chatOpen)
  const [chatUnread, setChatUnread] = useState(0)
  const [betrayals, setBetrayals] = useState<string[]>(restored.betray) // "a|b": розірвати союз у цей хід
  // Образи ботів «Ветеран»: змінюються синхронно під час розрахунку ходу, тож тримаємо їх у ref
  const botMemory = useRef<BotMemory>(sanitizeBotMemory(initial?.botMemory))
  const recentOrders = useRef<{ turn: number; orders: Order[] }[]>([]) // для звіту про помилку, не зберігається
  const [frames, setFrames] = useState<ReplayFrame[]>(() => initial?.frames ?? [])
  const [replayOpen, setReplayOpen] = useState(false)
  const ns = useNotes(() => initial?.notes ?? [])
  // Зради за партію й один запис у статистику на партію (лише одиночна гра, навчання не рахується)
  const [betrayalCount, setBetrayalCount] = useState(() => cleanCounts(initial?.betrayals, map.powers))
  const statsId = useRef(crypto.randomUUID())
  const statsDone = useRef(false)
  useEffect(() => {
    if (!human || tutorial || !game.winners.length || statsDone.current) return
    statsDone.current = true
    const name = (localStorage.getItem('player-name') ?? '').trim().slice(0, 32) || t('stats.anonymous')
    const rec = buildGameRecord({
      id: statsId.current, endedAt: Date.now(), mode: 'solo', mapId, mapTitle: customMap?.title, map, names: view.powers,
      state: game, frames, holders: soloHolders(map, game, human, name, botLevel), betrayals: betrayalCount
    })
    if (rec) addSoloStats(localStorage, rec)
  }, [game.winners.length])
  useEffect(() => setFrames((f) => recordFrame(f, game)), [game])
  // Підсумок ходу: після кожного розрахунку. Одиночна гра показує лише те, що бачила б людина, на одному ПК видно все.
  // Дошка й накази до розрахунку лишаються, щоб показати подію на карті (при продовженні ходу беруться від першої фази)
  const [sum, setSum] = useState<{ summary: Summary; base: GameState; orders: Order[] } | null>(null)
  const summaryUi = useSummaryUi()
  const showSummary = (before: GameState, after: GameState, result: MoveResult | undefined, given: Order[]) => {
    const events = summarizePhase(map, before, after, result, human ?? null, summaryVisibility(map, before, after, human ?? null))
    setSum((prev) => {
      const keep = prev !== null && continuesSummary(prev.summary, before.turn, before.phase) ? prev : null
      return { summary: appendSummary(prev?.summary ?? null, before.turn, before.phase, events), base: keep?.base ?? before, orders: keep?.orders ?? given }
    })
    if (getSettings().autoSummary) summaryUi.show()
  }
  const summaryLayer = useSummaryLayer(summaryUi, { map, view, summary: sum?.summary, base: sum?.base ? (human ? fogged(map, sum.base, human) : sum.base) : null, now: human ? fogged(map, game, human) : game, ownOrders: sum?.orders ?? [], you: human ?? null })
  // Автозбереження після кожної зміни, щоб партію можна було продовжити з меню
  useEffect(() => {
    // Навчання не зберігаємо, щоб не затерти справжню збережену партію
    if (tutorial || !worthSaving(game)) return
    writeLocalSave(localStorage, { v: 1, mode: human ? 'solo' : 'local', mapId, gameId, ...(customMap ? { customMap } : {}), ...(human ? { human, botLevel, botMemory: botMemory.current } : {}), game, log, chat, frames, ...(ns.notes.length ? { notes: ns.notes } : {}), betrayals: betrayalCount, savedAt: Date.now() })
  }, [game, log, chat, frames, ns.notes, human, botLevel, mapId, gameId, customMap, betrayalCount, tutorial])
  useDraftSync(!tutorial && worthSaving(game) ? { game: `local:${gameId}`, turn: game.turn, phase: game.phase, power: human ?? '*' } : null, { orders: drafts, betray: betrayals, retreats, builds, disbands })

  const solo = human !== undefined
  // Одиночна гра з туманом: людина бачить затуманений стан (локальна на одному ПК без туману)
  const seen = solo ? fogged(map, game, human) : game
  const visible = solo && fogActive(game) ? visibleProvinces(map, game, human) : undefined
  const unitMap = new Map(seen.units.map((u) => [u.id, u]))
  const note = (line: string) => setLog((l) => [line, ...l].slice(0, 30))
  const selectedUnit = selected ? unitMap.get(selected) : undefined
  const validOrders = Object.values(drafts).filter((o) => {
    const u = unitMap.get(o.unit)
    return u && (!solo || u.owner === human) && !validateOrder(map, u, o, unitMap, (a, b) => areFriends(game, a, b))
  })
  // Куди може піти вибраний юніт: підсвічується на карті, клік ставить Мув
  const showTargets = game.phase === 'move' && !game.winners.length && selectedUnit && ['hold', 'move'].includes(drafts[selectedUnit.id]?.type ?? 'hold')
  const targets = showTargets && selectedUnit ? moveOptions(map, selectedUnit, seen.units, drafts) : []
  const pickTarget = (to: string) => {
    if (selectedUnit) setDrafts({ ...drafts, [selectedUnit.id]: { type: 'move', unit: selectedUnit.id, to } })
  }
  // Свої сусідні юніти: мув туди не віддається, натомість Переміщення чи пояснення
  const friendsOf = (a: string, b: string) => areFriends(game, a, b)
  const ownTargets = showTargets && selectedUnit ? ownNeighbors(map, selectedUnit, seen.units) : []
  const pickOwn = (to: string) => {
    if (!selectedUnit) return
    const r = pickOwnProvince(map, selectedUnit, to, seen.units, drafts, friendsOf)
    if (!r) return
    if (r.order) setDrafts({ ...drafts, [selectedUnit.id]: r.order })
    setOwnNote({ unit: selectedUnit.id, key: r.notice })
  }
  // Режим вибору підтримуваного: сапмув обрано, але юніта ще не названо
  const draftOfSelected = selectedUnit ? drafts[selectedUnit.id] : undefined
  const pickable = game.phase === 'move' && selectedUnit && draftOfSelected?.type === 'supportMove' && !draftOfSelected.target
    ? supportableUnits(seen.units, selectedUnit, (a, b) => areFriends(game, a, b)).map((u) => u.id)
    : []
  const selectUnit = (id: string) => {
    if (selectedUnit && pickable.includes(id)) setDrafts({ ...drafts, [selectedUnit.id]: { type: 'supportMove', unit: selectedUnit.id, target: id } })
    else if (!solo || unitMap.get(id)?.owner === human) setSelected(id)
    else return
    setTab('orders')
  }
  // Список юнітів: клік завжди показує юніт на карті, а своїм чи тим, кого можна підтримати, ще й вибирає
  const canOrder = (u: Unit) => game.phase === 'move' && !game.winners.length && (!solo || u.owner === human)
  const pickFromList = (u: Unit) => {
    if (canOrder(u) || pickable.includes(u.id)) selectUnit(u.id)
    mapFocus.show(provOf(u.at))
  }
  const openNote = (province: string) => {
    ns.open(province)
    setTab('log')
  }
  // Накази Конвой для флотів на шляху армії додаються автоматично
  const orders = withConvoys(map, seen.units, validOrders)

  // Одиночна гра: прохання до ботів про допомогу. Зерно ходу спільне для відповіді й розрахунку, тож план бота той самий
  const moveSeed = useRef<number | null>(null)
  const planSeed = (): number => (moveSeed.current ??= newSeed())
  const [help, setHelp] = useState<{ status: HelpStatus; req: HelpRequest; pledge: Pledge | null }[]>([])
  const askHelp = (bot: PowerId, unit: string, to?: string) => {
    if (!solo || help.some((h) => h.req.unit === unit)) return
    const d = botDecisions(map, game, [human], botLevel, planSeed(), botMemory.current)
    const own = new Set(game.units.filter((u) => u.owner === bot).map((u) => u.id))
    const plan = { orders: d.orders.filter((o) => own.has(o.unit)), betray: d.betrayals.filter(([a]) => a === bot).map(([, b]) => b) }
    const req: HelpRequest = { from: human, unit, ...(to ? { to } : {}) }
    const taken = new Set(help.flatMap((h) => (h.status.bot === bot && h.pledge ? [h.pledge.order.unit] : [])))
    const { reply, order } = answerHelp({ map, power: bot, state: fogged(map, game, bot), seed: 0, ...(botMemory.current[bot] ? { memory: botMemory.current[bot] } : {}) }, req, plan, taken)
    setHelp([...help, { status: { unit, bot, reply, ...(to ? { to } : {}) }, req, pledge: order ? { req, order } : null }])
    say({ from: bot, to: human, trigger: reply === 'yes' ? 'helpYes' : reply === 'no' ? 'helpNo' : 'helpNotAlly', other: human })
  }

  const resolveMove = () => {
    // Пара [той, хто зраджує, кого зраджують]: у одиночній грі зраджує людина
    const pairs = betrayalPairs(human, betrayals.map((k) => k.split('|') as [string, string]).map(([a, b]): [string, string] => (solo && b === human ? [b, a] : [a, b])))
    const bots = solo ? botDecisions(map, game, [human], botLevel, planSeed(), botMemory.current) : null
    const allPairs = [...pairs, ...(bots?.betrayals ?? [])]
    const botOrders = tutorial && human && bots ? calmBotOrders(game, human, bots.orders) : (bots?.orders ?? [])
    const pledges = help.flatMap((h) => (h.pledge ? [h.pledge] : []))
    const all = applyPledges([...orders, ...botOrders], pledges)
    const { state, result } = applyMovePhase(map, game, all, allPairs)
    recentOrders.current = [...recentOrders.current, { turn: game.turn, orders: all }].slice(-RECENT_ORDERS_MAX)
    moveSeed.current = null
    if (solo) botMemory.current = updateBotMemory(botMemory.current, game, state, allPairs, (p) => p !== human && createBot(botLevel).remembers === true)
    setHelp([])
    const moved = Object.values(result.report).filter((r) => r.moved).length
    // У тумані кількість рухів видала б юніти, яких гравець не бачить
    note(visible ? t('log.turnFog', { turn: game.turn }) : t('log.turn', { turn: game.turn, moved, dislodged: result.dislodged.length }))
    setBetrayalCount((c) => addBetrayals(c, game, allPairs))
    showSummary(game, state, result, orders)
    setGame(botTurn(game, reportViolations(game, state, all, result), allPairs))
    setDrafts({})
    setSelected(null)
    setRetreats({})
    setBetrayals([])
  }
  const resolveRetreat = () => {
    const own: RetreatChoice[] = Object.entries(retreats).filter(([, to]) => to).map(([unit, to]) => ({ unit, to }))
    const choices = solo ? [...own, ...botDecisions(map, game, [human], botLevel, newSeed(), botMemory.current).choices] : own
    const next = reportViolations(game, applyRetreatPhase(map, game, choices))
    showSummary(game, next, undefined, [])
    setGame(next)
    note(t('log.retreatDone'))
  }
  const resolvePaint = () => {
    const next = reportViolations(game, applyPaintPhase(map, game))
    showSummary(game, next, undefined, [])
    setGame(next)
    note(t('log.paintDone'))
  }
  const resolveForm = () => {
    const list = buildsFromDraft(map, builds)
    const bots = solo ? botDecisions(map, game, [human], botLevel, newSeed(), botMemory.current) : null
    const next = reportViolations(game, applyFormPhase(map, game, { builds: [...list, ...(bots?.builds ?? [])], disbands: [...disbands, ...(bots?.disbands ?? [])] }))
    note(next.winners.length ? t(next.drawn ? 'log.draw' : 'log.victory', { winners: next.winners.map(pname).join(', ') }) : t('log.formDone'))
    showSummary(game, next, undefined, [])
    setGame(botTurn(game, next, []))
    setBuilds({})
    setDisbands([])
  }

  // Відповідь на дію в «Союзах»: журнал лежить на іншій закладці, тож показуємо її тут
  const [allyNote, setAllyNote] = useState<string | null>(null)
  useEffect(() => setAllyNote(null), [game.turn, game.phase])
  const act = (f: () => GameState, text: string) => {
    try {
      const next = f()
      setGame(botTurn(game, next, []))
      note(text)
      setAllyNote(text)
    } catch (e) {
      const message = t('log.error', { message: tr((e as Error).message) })
      note(message)
      setAllyNote(message)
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
    const talk = applyBotDiplomacy(map, next, bots, newSeed(), (p) => proposedTurn.current.get(p) !== next.turn, botMemory.current)
    for (const p of talk.proposed) proposedTurn.current.set(p, next.turn)
    for (const r of [...botReactions(map, prev, next, pairs, (p) => p !== human), ...talk.reactions]) say(r)
    return agreeDraw(talk.state)
  }
  /** Боти щоразу заново вирішують, чи погоджуються на нічию (позиція змінилась); голос людини лишається */
  const agreeDraw = (state: GameState): GameState => {
    if (!solo) return state
    const synced = syncDraw(map, state, map.powers, map.powers.filter((p) => p !== human))
    if (synced.drawn && !state.drawn) note(t('log.draw', { winners: synced.winners.map(pname).join(', ') }))
    return synced
  }
  const toggleDraw = () => {
    if (solo) setGame(agreeDraw(game.drawVotes?.includes(human) ? withdrawDraw(map, game, human) : voteDraw(map, game, human)))
    else {
      const next = endInDraw(map, game)
      setGame(next)
      note(t('log.draw', { winners: next.winners.map(pname).join(', ') }))
    }
  }
  const pcolor = (p: string) => view.powers[p]?.color ?? '#888'
  const icon = (p: string, size?: number) => <PowerIcon look={view.powers[p]} id={p} size={size} powers={view.powers} />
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
  const drawVotes = drawTally(map, game, map.powers)
  const friends = (x: string, y: string) => areFriends(game, x, y)
  const { pending, guard, close } = useSubmitGuard()
  // Локальна партія за всі держави: «без наказу» не попереджаємо, бо стояти хоче більшість юнітів
  const moveWarnings = (): OrderWarning[] =>
    myPowers.flatMap((p) => checkOrders(map, seen, p, drafts, friends)).filter((w) => solo || w.kind !== 'noOrder')
  const formWarnings = (): OrderWarning[] => myPowers.flatMap((p) => checkForm(map, game, p, builds, disbands))
  const submitPhase = () => {
    if (over) return
    if (game.phase === 'move') guard(moveWarnings(), resolveMove)
    else if (game.phase === 'retreat') resolveRetreat()
    else if (game.phase === 'paint') resolvePaint()
    else guard(formWarnings(), resolveForm)
  }
  const coachCtx = { map, state: game, power: human ?? '', drafts, selected, builds, log }
  const coach = useTutorial(coachCtx, tutorial)
  // Навчання: панель тренера займає пів аркуша, тож після вибору юніта прокручуємо до наказу
  const ordersRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (tutorial && selected) ordersRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [tutorial, selected])
  const mineUnits = solo ? game.units.filter((u) => u.owner === human) : game.units
  useHotkeys(!over && !replayOpen, (action) => {
    if (action.type === 'submit') {
      submitPhase()
      return true
    }
    if (game.phase !== 'move') return false
    const r = runHotkey(action, { map, units: seen.units, mine: mineUnits, drafts, selected, friends })
    if (!r) return false
    if (r.drafts) setDrafts(r.drafts)
    if (r.selected !== undefined) setSelected(r.selected)
    setTab('orders')
    return true
  })
  // Одиночна гра: людина бачить лише свої союзи й пропозиції (боти між собою таємні)
  const shownAlliances = solo ? playerState(game, human).alliances : game.alliances
  const shownProposals = solo ? game.proposals.filter((p) => p.from === human || p.to === human) : game.proposals
  // Накази для списку: чернетка, а для флотів на шляху армії ще й автоматичний конвой
  const given = { ...drafts, ...Object.fromEntries(orders.map((o) => [o.unit, o])) }
  const incoming = solo
    ? shownProposals.filter((p) => p.to === human).length + groupTreaties(human, visibleTreaties(game, human)).incoming.length
    : 0
  const ordersPage = (
    <>
      {!over && game.phase === 'move' && (
        <section className="card" ref={ordersRef}>
          {selectedUnit && <button type="button" className="small ghost unit-back" onClick={() => setSelected(null)}><ArrowLeft {...ICON} /> {t('units.back')}</button>}
          {selectedUnit
            ? <OrderPanel powerName={pname} map={map} units={seen.units} unit={selectedUnit} order={drafts[selectedUnit.id]} drafts={drafts} friends={friends}
                onRename={(name) => setGame(renameUnit(game, selectedUnit.owner, selectedUnit.id, name))}
                onChange={(o) => setDrafts({ ...drafts, [selectedUnit.id]: o })} />
            : (
              <>
                <p className="hint">{t('game.orderHintLocal')}</p>
                {solo && <UnitRows map={map} units={mineUnits} all={seen.units} orders={given} selected={selected} canOrder={canOrder} onPick={pickFromList} />}
              </>
            )}
          {selectedUnit && ownNote?.unit === selectedUnit.id && <p className="hint" role="status">{t(ownNote.key)}</p>}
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
                <legend>{icon(p, 16)} {t('game.formStatus', { power: pname(p), units: st.units, limit: st.limit })}</legend>
                <FormPanel map={map} state={game} power={p} disbands={disbands} builds={builds} onDisbands={setDisbands} onBuilds={setBuilds} emptyText={t('game.noChanges')} />
              </fieldset>
            )
          })}
        </section>
      )}
    </>
  )
  const powersPage = (
    <section className="card">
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
              <span className="num">{n} / {totalSc}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
  const diplomacyPage = (
    <section className="card">
      {allyNote && <p role="status">{allyNote}</p>}
      <div className="row">
        {!solo && <><select value={offer.from} onChange={(e) => setOffer({ ...offer, from: e.target.value })}>
          {powers.map((p) => <option key={p} value={p}>{pname(p)}</option>)}
        </select>
        <ArrowRight {...ICON} /></>}
        <select value={offer.to} onChange={(e) => setOffer({ ...offer, to: e.target.value })}>
          {powers.filter((p) => !solo || p !== human).map((p) => <option key={p} value={p}>{pname(p)}</option>)}
        </select>
        <button className="small" onClick={() => act(() => proposeAlliance(game, offer.from, offer.to), t('log.proposes', { from: pname(offer.from), to: pname(offer.to) }))}>{t('ally.propose')}</button>
      </div>
      {shownProposals.map((p) => (
        <div className="alliance" key={`${p.from}-${p.to}`}>
          <div className="who">{icon(p.from, 16)} {pname(p.from)} <ArrowRight {...ICON} /> {icon(p.to, 16)} {pname(p.to)} <span className="tag">{t('ally.proposal')}</span></div>
          {(!solo || p.to === human) && <div className="row">
            <button className="small" onClick={() => { act(() => acceptAlliance(game, p.to, p.from), t('log.allianceMade')); if (solo) say({ from: p.from, to: p.to, trigger: 'allyAccepted', other: p.to }) }}>{t('ally.accept')}</button>
            <button className="small danger" onClick={() => { act(() => declineAlliance(game, p.to, p.from), t('log.declined')); if (solo) say({ from: p.from, to: p.to, trigger: 'allyDeclined', other: p.to }) }}>{t('ally.decline')}</button>
          </div>}
        </div>
      ))}
      {shownAlliances.map((s) => (
        <div className="alliance" key={`${s.a}-${s.b}`}>
          <div className="who">{icon(s.a, 16)} {pname(s.a)} <ArrowLeftRight {...ICON} /> {icon(s.b, 16)} {pname(s.b)} <span className="tag">{s.announced ? t('ally.announced') : t('ally.secret')}</span></div>
          {allianceControls(human, s) && <div className="row">
            {!s.announced && <button className="small" onClick={() => act(() => announceAlliance(game, s.a, s.b), t('log.announced'))}>{t('ally.announce')}</button>}
            <button className="small danger" onClick={() => { act(() => breakAlliance(game, s.a, s.b), t('log.broken')); if (solo) say({ from: s.a === human ? s.b : s.a, to: human, trigger: 'allyBroken', other: human }) }}>{t('ally.breakNow')}</button>
            <label><input type="checkbox" checked={betrayals.includes(`${s.a}|${s.b}`)}
              onChange={(e) => setBetrayals(e.target.checked ? [...betrayals, `${s.a}|${s.b}`] : betrayals.filter((k) => k !== `${s.a}|${s.b}`))} />{t('ally.betrayThisTurn')}</label>
          </div>}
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
  )
  const logPage = (
    <>
      <NotesCard map={map} ns={ns} />

      <section className="card">
        <h2>{t('game.log')}</h2>
        {log.length ? <ul className="log" aria-live="polite">{log.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p className="empty">{t('game.logEmpty')}</p>}
      </section>
    </>
  )
  const tabs: SideTab[] = [
    ...(over ? [] : [{ id: 'orders' as const, label: t('game.orders'), icon: Stamp, content: ordersPage }]),
    { id: 'units', label: t('units.title'), icon: Shield, content: (
      <UnitList map={map} units={seen.units} powers={map.powers} me={human} fog={!!visible} orders={game.phase === 'move' ? given : undefined}
        selected={selected} canOrder={canOrder} onPick={pickFromList} pname={pname} icon={icon} />
    ) },
    { id: 'diplomacy', label: t('ally.title'), icon: Handshake, count: incoming, content: diplomacyPage },
    { id: 'powers', label: t('game.powers'), icon: Flag, content: powersPage },
    { id: 'log', label: t('game.log'), icon: ScrollText, content: logPage }
  ]
  const activeTab = tab && tabs.some((x) => x.id === tab) ? tab : over ? 'powers' : 'orders'
  return (
    <div className="game">
      <Hud map={map} state={game} view={view} power={human ?? null} menu={
          <GameMenu leaveConfirm={t('gameMenu.localLeaveConfirm')} onLeave={onExit}
            draw={over || (solo && game.eliminated.includes(human)) ? undefined : { voted: solo && !!game.drawVotes?.includes(human), local: !solo, onToggle: toggleDraw }}
            onReport={(description) => saveBugReport(buildBugReport({ mode: human ? 'solo' : 'local', mapId, description, state: game, log, replay: frames, orders: Object.values(drafts), ...(human ? { solo: { human, botLevel }, recentOrders: recentOrders.current } : {}) }))} />
      } />
      <div className="board">
        <MapView map={map} view={view} state={seen} visible={visible} orders={game.phase === 'move' ? orders : []} selected={selected} onSelectUnit={selectUnit} targets={targets} onPickTarget={pickTarget} ownTargets={ownTargets} onPickOwn={pickOwn} me={human} pickableUnits={pickable}
          onPickProvince={ns.mode ? openNote : undefined} tooltip={tooltips} notes={ns.notes} activeNote={ns.active} onPinClick={openNote} highlight={coach.highlight} focus={mapFocus.focus} {...summaryLayer.mapProps} />
        {summaryLayer.dialog}
        {solo && <ChatWindow open={chatOpen} setOpen={(o) => { setChatOpen(o); if (o) setChatUnread(0) }} messages={chat} looks={view.powers}
          unread={chatUnread} note={t('chat.botsOnly')} />}
      </div>
      <aside className={`sidebar${tutorial && coach.open ? ' has-coach' : ''}`}>
        {tutorial && <Coach ctx={coachCtx} tutorial={coach} onMenu={onExit} />}
        <div className="sidebar-scroll">
        <section className="card">
          {!game.winners.length && <p className="phase-hint">{t(`phase.hint.${game.phase}`)}</p>}
          {solo && !game.winners.length && drawVotes.votes.length > 0 && <p className="draw-status" role="status">{t('draw.status', { powers: drawVotes.votes.map(pname).join(', '), n: drawVotes.votes.length, total: drawVotes.total })}</p>}
          {over && <div className="winner" role="status"><small>{game.drawn ? t('game.drawn') : t('game.winners')}</small>{game.winners.map(pname).join(', ')}</div>}
          <div className="row">
          {game.options?.fog && <span className="tag" title={t('game.fogTitle')}>{t('game.fogBadge')}</span>}
          {sum && !summaryUi.open && <button className="small" onClick={summaryUi.show}>{t('summary.open')}</button>}
          {frames.length > 1 && !visible && <button className={over ? 'primary' : 'small'} onClick={() => setReplayOpen(true)}>{t('replay.open')}</button>}
          </div>
        </section>

        <SideTabs tabs={tabs} active={activeTab} onTab={setTab} />
        </div>
        {!over && (
          <div className="sidebar-action">
            {game.phase === 'move' && <button className="primary" onClick={submitPhase}><Seal />{t('game.resolve')}</button>}
            {game.phase === 'retreat' && <button className="primary" onClick={resolveRetreat}><Seal />{t('game.doRetreat')}</button>}
            {game.phase === 'paint' && <button className="primary" onClick={resolvePaint}><Seal />{t('game.doPaint')}</button>}
            {game.phase === 'form' && <button className="primary" onClick={submitPhase}><Seal />{t('game.doForm')}</button>}
          </div>
        )}
      </aside>
      {pending && <CheckDialog map={map} units={seen.units} warnings={pending.warnings} onSelect={(id) => { setSelected(id); setTab('orders') }} onSubmit={pending.run} onClose={close} />}
      {replayOpen && <Replay map={map} view={view} base={game} frames={frames} onClose={() => setReplayOpen(false)} />}
    </div>
  )
}
