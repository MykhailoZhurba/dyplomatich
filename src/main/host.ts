import { randomBytes, timingSafeEqual } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import {
  answerHelp, applyBotDiplomacy, applyPledges, botReactions, createBot, createRng, phraseFor, playerState, sanitizeBotMemory, syncDraw, updateBotMemory,
  type BotLevel, type BotMemory, type HelpReply, type HelpRequest, type Lang, type Pledge, type Trigger
} from '../bot'
import type { AdminEdit, Build, GameMap, GameSetup, GameState, MapDef, MoveResult, Phase, Order, PowerId, ReplayFrame, RetreatChoice, TurnSummary, VictoryMode } from '../core'
import {
  acceptAlliance, announceAlliance, areAllied, applyFormPhase, applyMovePhase, applyPaintPhase, applyRetreatPhase, breakAlliance,
  appendSummary, applyAdminEdit, buildSlots, checkTreaties, createGame, declineAlliance, fogActive, formStatus, parseGameSetup, phaseRank, proposeAlliance, recordCheckpoint, recordFrame, recordViolations, renameUnit, summarizePhase, summaryVisibility,
  voteDraw, withdrawDraw
} from '../core'
import type { AdminInfo, HostDebug } from '../shared/api'
import { addBetrayals, buildGameRecord, cleanCounts, type GameRecord, type Holder } from '../shared/stats'
import { MAPS, type MapView } from '../shared/maps'
import { cleanText, newPress, publish, reviewPaper, rollbackPress, sanitizePress, setDecay, setStability, submitPaper, withdrawPaper, type PressState, type Verdict } from '../shared/press'
import { can, crewOf, isRole, powersWith, roleFree, roleOf, type Right, type Role } from '../shared/roles'
import { DeadlineClock, deadlineLine, type DeadlineSave, type Timers } from './deadline'
import { MAX_SPECTATORS, spectatorState } from './hostSpectate'
import { humanPowers, paperMessages, pressView } from './pressHost'
import { applyTreatyMsg, violationReports } from './treatyHost'
import { CHAT_ALL, CHAT_SYSTEM, MAP_PART_BYTES, PROTOCOL_VERSION, parseClientMsg, type ChatMessage, type ClientMsg, type ErrorCode, type HelpStatus, type HostMsg, type PlayerView } from '../shared/protocol'

/** Канал до одного гравця. Вебсокет у проді, заглушка в тестах. */
export interface Conn {
  send(msg: HostMsg): void
  close?(): void
  /** Адреса клієнта, для обмеження підбору пароля */
  ip?: string
}

/** Людей у грі без глядачів: у державі може бути кілька ролей і скільки завгодно жителів. Разом із глядачами вміщуються в реле (`MAX_GUESTS`) */
const MAX_PLAYERS = 48
const MAX_FAILS = 10
const FAIL_WINDOW_MS = 60_000
const CHAT_LOG_CAP = 500
const CHAT_BURST = 5
const CHAT_WINDOW_MS = 5000
/** Усі інші повідомлення гравця: щонайбільше стільки за MSG_WINDOW_MS, щоб клієнт із помилкою не завалив хоста */
const MSG_BURST = 30
const MSG_WINDOW_MS = 5000
/** Скільки повідомлень бот пише в чат за один розрахунок, щоб не засмічувати розмову */
const BOT_TALK_CAP = 3
/** Власну карту гравець може просити в хоста не частіше за це */
const MAP_REQUEST_MS = 10_000
/** Запис партії теж не частіше за це */
const REPLAY_REQUEST_MS = 10_000
/** Історія чату йде пачками, щоб кадр через реле лишався коротшим за ліміт */
export const CHAT_HISTORY_BATCH = 50
/** Причина зміни стабільності в журналі не довша за це */
const REASON_MAX = 100

interface Player {
  id: string
  name: string
  token: string
  power: PowerId | null
  /** Роль у державі, див. `roleOf` */
  role?: Role
  /** Глядач: без держави, бачить гру із затримкою в один хід, нічого не здає й не пише */
  spectator?: true
  /** Ведучий: без держави, бачить усе */
  leader?: true
  conn: Conn | null
}

interface Submissions {
  orders: Map<PowerId, Order[]>
  betray: Map<PowerId, PowerId[]>
  retreats: Map<PowerId, RetreatChoice[]>
  form: Map<PowerId, { builds: Build[]; disbands: string[] }>
}

export interface HostOptions {
  map: GameMap
  mapId?: string
  /** Вигляд карти (кольори й назви держав): у вбудованих карт береться з `MAPS` */
  view?: MapView
  /** Власна карта: gzip канонічного JSON { map, view } для гравців, у яких її немає */
  mapBundle?: { id: string; gz: Buffer }
  /** Власна карта для збереження партії */
  customMap?: { title: string; map: MapDef; view: MapView }
  password: string
  victoryMode?: VictoryMode
  /** Гра з ведучим: фази (крім ПОФАРБУВАННЯ) рахує лише він, є газети й стабільність */
  led?: true
  maxPlayers?: number
  /** Мова основних фраз ботів у чаті (мова інтерфейсу хоста) */
  lang?: Lang
  rng?: () => number
  /** Годинник хоста (для часу повідомлень і захисту від флуду), у тестах підміняється */
  now?: () => number
  /** Таймери дедлайну фази, у тестах підміняються */
  timers?: Timers
  /** Після кожної зміни стану чи чату: тут сесія робить автозбереження */
  onChange?: (host: GameHost) => void
}

/** Збережена партія. Накази поточної фази не зберігаються: гравці здадуть їх знову */
export interface HostSave {
  v: 1
  mapId: string
  /** Власна карта партії (для `c-` id): збереження самодостатнє */
  customMap?: { title: string; map: MapDef; view: MapView }
  password: string
  started: boolean
  state: GameState
  frames: ReplayFrame[]
  log: string[]
  chatLog: ChatMessage[]
  players: { id: string; name: string; token: string; power: PowerId | null; role?: Role; spectator?: true; leader?: true }[]
  /** Гра з ведучим */
  led?: true
  press?: PressState
  bots: [PowerId, BotLevel][]
  /** Пам'ять ботів «Ветеран» (образи); у старих збереженнях немає */
  botMemory?: BotMemory
  /** Точки відкату адміна; у старих збереженнях немає */
  checkpoints?: GameState[]
  /** Скільки зрад зробила кожна держава (для статистики); у старих збереженнях немає */
  betrayals?: Record<PowerId, number>
  /** Дедлайн поточної фази; у старих збереженнях немає */
  deadline?: DeadlineSave
}

const NO_RIGHT = 'Ваша роль цього не дозволяє'

const phaseKeyOf = (s: GameState): string => `${s.turn}:${s.phase}`

const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/**
 * Авторитетний хост гри: тримає стан, приймає накази, ховає їх від інших, сам рахує фази.
 * Не залежить від Electron і мережі, тож його легко тестувати.
 */
export class GameHost {
  state: GameState
  started = false
  private players = new Map<string, Player>()
  private byConn = new Map<Conn, string>()
  private fails = new Map<string, number[]>()
  /** Хто з людей держави здав накази поточної фази останнім */
  private subBy = new Map<PowerId, string>()
  private sub: Submissions = { orders: new Map(), betray: new Map(), retreats: new Map(), form: new Map() }
  private log: string[] = []
  private chatLog: ChatMessage[] = []
  private chatSeq = 0
  private chatTimes = new Map<string, number[]>()
  private msgTimes = new Map<string, number[]>()
  /** Коли з'єднання востаннє просило карту */
  private mapAsked = new WeakMap<Conn, number>()
  private replayAsked = new WeakMap<Conn, number>()
  /** З'єднання, що вміють брати запис партії на вимогу; решта (0.4.0) отримує його в `view` */
  private replayAware = new WeakSet<Conn>()
  /** gzip запису партії: зберігається, доки `frames` не замінено */
  private replayGz: { frames: ReplayFrame[]; gz: Buffer } | null = null
  /** Держави, за які грає бот: накази він здає сам, щойно фаза цього потребує */
  private bots = new Map<PowerId, BotLevel>()
  /** Образи ботів, що пам'ятають («Ветеран»): оновлюються після кожного ходу, зберігаються разом із партією */
  private botMemory: BotMemory = {}
  private botTalk = new Map<PowerId, number>()
  /** Хід, у якому бот уже пропонував союз: не частіше одного разу за хід */
  private proposedTurn = new Map<PowerId, number>()
  /** Прохання людей до ботів у поточній фазі ХІД. Обіцяний наказ підставляється лише під час розрахунку */
  private help: { req: HelpRequest; bot: PowerId; reply: HelpReply; order: Order | null }[] = []
  /** Запис партії: карта на початку кожної фази. Гравцям іде лише після кінця гри */
  frames: ReplayFrame[] = []
  /** Повні стани на початок кожної фази: звідси адмін відкочує гру */
  private checkpoints: GameState[] = []
  /** Зради за партію: пара «хто зраджує» рахується під час розрахунку ходу. Відкат адміна їх не повертає */
  private betrayalCount: Record<PowerId, number> = {}
  /** Дедлайн поточної фази (час, автоматичний розрахунок, повтор щофази) */
  private deadline: DeadlineClock
  /** Останні розрахунки фаз (до трьох за хід) для підсумку ходу: не зберігаються, після відновлення гри підсумку немає */
  private resolved: { before: GameState; after: GameState; result?: MoveResult }[] = []
  private resolvedSeq = 0
  /** Підсумок для кожної держави, лічений один раз на розрахунок */
  private summaryCache = new Map<PowerId, TurnSummary | null>()
  /** Газети й стабільність: лише в грі з ведучим */
  private press: PressState | null
  /** Чи була гра завершена після останньої зміни: тоді глядачам уже віддано газети */
  private wasOver = false

  constructor(private opts: HostOptions) {
    this.state = createGame(opts.map, opts.victoryMode ?? 'majority')
    this.press = opts.led ? newPress(opts.map.powers) : null
    this.deadline = new DeadlineClock({ now: () => this.now(), onExpire: () => this.expireDeadline(), timers: opts.timers })
  }

  /** Знімок для автозбереження */
  snapshot(): HostSave {
    return {
      v: 1,
      mapId: this.opts.mapId ?? 'demo',
      ...(this.opts.customMap ? { customMap: this.opts.customMap } : {}),
      password: this.opts.password,
      started: this.started,
      state: this.state,
      frames: this.frames,
      log: this.log,
      chatLog: this.chatLog,
      players: [...this.players.values()].map(({ id, name, token, power, role, spectator, leader }) => ({ id, name, token, power, ...(role ? { role } : {}), ...(spectator ? { spectator } : {}), ...(leader ? { leader } : {}) })),
      ...(this.press ? { led: true as const, press: this.press } : {}),
      bots: [...this.bots],
      botMemory: this.botMemory,
      checkpoints: this.checkpoints,
      betrayals: this.betrayalCount,
      ...(this.deadline.save() ? { deadline: this.deadline.save() as DeadlineSave } : {})
    }
  }

  /** Відновлює партію зі збереження. Усі гравці спершу офлайн і повертаються за своїми токенами */
  static restore(save: HostSave, opts: Omit<HostOptions, 'password' | 'mapId' | 'customMap'>): GameHost {
    const led = save.led === true ? (true as const) : undefined
    const host = new GameHost({ ...opts, led, password: save.password, mapId: save.mapId, customMap: save.customMap })
    if (led) host.press = sanitizePress(save.press, opts.map.powers)
    host.started = save.started
    host.state = save.state
    host.frames = save.frames
    host.log = [...save.log, 'Гру відновлено зі збереження']
    host.chatLog = save.chatLog
    host.chatSeq = save.chatLog.reduce((m, c) => Math.max(m, c.id), 0)
    host.players = new Map(save.players.map(({ role, leader, ...p }) => [p.id, { ...p, ...(isRole(role) ? { role } : {}), ...(led && leader === true ? { leader } : {}), conn: null }]))
    host.bots = new Map(save.bots)
    host.botMemory = sanitizeBotMemory(save.botMemory)
    host.checkpoints = save.checkpoints ?? []
    host.betrayalCount = cleanCounts(save.betrayals, opts.map.powers)
    host.deadline.restore(phaseKeyOf(save.state), save.started ? save.deadline : undefined)
    return host
  }

  /** Запис завершеної партії для статистики: хто тримав яку державу (людина за нікнеймом, бот за рівнем) і що вийшло. null, доки гру не виграно */
  gameRecord(id: string, endedAt: number): GameRecord | null {
    const { map, view } = this.opts
    const people = [...this.players.values()]
    const holders = Object.fromEntries(
      map.powers.map((pw): [PowerId, Holder] => {
        // Державою можуть керувати кілька людей: у статистику йде старша роль
        const human = crewOf(people, pw)[0]
        const bot = this.bots.get(pw)
        return [pw, human ? { kind: 'human', name: human.name } : bot ? { kind: 'bot', level: bot } : { kind: 'none' }]
      })
    )
    return buildGameRecord({
      id, endedAt, mode: 'net', mapId: this.opts.mapId ?? 'demo', mapTitle: this.opts.customMap?.title, map, names: view?.powers,
      state: this.state, frames: this.frames, holders, betrayals: this.betrayalCount
    })
  }

  // ---------- мережа ----------

  /** Нове повідомлення від клієнта (вже розібране з JSON або сире) */
  handle(conn: Conn, raw: unknown): void {
    const msg = parseClientMsg(raw)
    if (!msg) return this.fail(conn, 'bad_message', 'Некоректне повідомлення')
    if (msg.t === 'join') return this.join(conn, msg)
    const player = this.playerOf(conn)
    if (!player) return this.fail(conn, 'not_joined', 'Спершу приєднайтесь до гри')
    if (msg.t === 'chat') return this.chat(player, msg)
    if (msg.t === 'getMap') return this.sendMap(conn)
    if (msg.t === 'getReplay') return this.sendReplay(conn)
    if (!this.allow(this.msgTimes, player.id, MSG_BURST, MSG_WINDOW_MS)) return this.fail(conn, 'not_allowed', 'Забагато дій, зачекайте кілька секунд')
    try {
      this.dispatch(player, msg)
    } catch (e) {
      return this.fail(conn, 'not_allowed', (e as Error).message)
    }
    this.afterChange()
  }

  disconnect(conn: Conn): void {
    const id = this.byConn.get(conn)
    this.byConn.delete(conn)
    const p = id ? this.players.get(id) : undefined
    if (p && p.conn === conn) {
      p.conn = null
      this.broadcast()
    }
  }

  private join(conn: Conn, msg: Extract<ClientMsg, { t: 'join' }>): void {
    if (this.byConn.has(conn)) return this.fail(conn, 'not_allowed', 'Ви вже приєднані')
    if (this.throttled(conn)) return this.fail(conn, 'bad_password', 'Забагато невдалих спроб, зачекайте хвилину')
    if (msg.v !== PROTOCOL_VERSION) return this.fail(conn, 'bad_version', 'Версії програми не збігаються, оновіть застосунок')
    if (this.opts.mapBundle && !msg.maps) return this.fail(conn, 'bad_version', 'Гра на власній карті: оновіть застосунок')
    if (this.opts.led && !msg.led) return this.fail(conn, 'bad_version', 'Гра з ведучим: оновіть застосунок')
    if (!same(msg.password, this.opts.password)) {
      if (conn.ip) this.fails.set(conn.ip, [...(this.fails.get(conn.ip) ?? []), this.now()])
      return this.fail(conn, 'bad_password', 'Неправильний пароль гри')
    }
    let p = msg.token ? [...this.players.values()].find((x) => same(x.token, msg.token as string)) : undefined
    const spectate = msg.spectate === true
    // Нового учасника (чи того, хто до старту передумав бути глядачем або гравцем) приймаємо, лише якщо є місце в його черзі
    if ((!p || (!this.started && !!p.spectator !== spectate)) && this.seatsFull(spectate)) return this.fail(conn, 'full', spectate ? 'Забагато глядачів' : 'Гра заповнена')
    if (p) {
      p.conn?.close?.()
      if (p.conn) this.byConn.delete(p.conn)
      if (!this.started && !!p.spectator !== spectate) {
        p.power = null
        delete p.role
        if (spectate) p.spectator = true
        else delete p.spectator
      }
    } else {
      p = { id: `p${this.players.size + 1}`, name: msg.name, token: randomBytes(24).toString('base64url'), power: null, ...(spectate ? { spectator: true as const } : {}), conn: null }
      this.players.set(p.id, p)
    }
    p.conn = conn
    if (msg.replay) this.replayAware.add(conn)
    this.byConn.set(conn, p.id)
    conn.send({ t: 'welcome', playerId: p.id, token: p.token })
    this.broadcast()
    this.sendHistory(p)
    this.sendPapers(p)
  }

  /** Чи вичерпано місця: гравців не більше `maxPlayers`, глядачів не більше `MAX_SPECTATORS` (окремий ліміт) */
  private seatsFull(spectator: boolean): boolean {
    const n = [...this.players.values()].filter((x) => !!x.spectator === spectator).length
    return n >= (spectator ? MAX_SPECTATORS : (this.opts.maxPlayers ?? MAX_PLAYERS))
  }

  /** Віддає власну карту шматками gzip. На вбудованій карті мовчить; частіше раз на 10 с не відповідає */
  private sendMap(conn: Conn): void {
    const bundle = this.opts.mapBundle
    if (!bundle) return
    const now = this.now()
    const last = this.mapAsked.get(conn)
    if (last !== undefined && now - last < MAP_REQUEST_MS) return this.fail(conn, 'not_allowed', 'Забагато дій, зачекайте кілька секунд')
    this.mapAsked.set(conn, now)
    const n = Math.max(1, Math.ceil(bundle.gz.length / MAP_PART_BYTES))
    for (let i = 0; i < n; i++) {
      conn.send({ t: 'mapPart', id: bundle.id, i, n, data: bundle.gz.subarray(i * MAP_PART_BYTES, (i + 1) * MAP_PART_BYTES).toString('base64') })
    }
  }

  /** Віддає запис партії шматками gzip, лише після кінця гри й не частіше раза на 10 с */
  private sendReplay(conn: Conn): void {
    if (!this.state.winners.length) return this.fail(conn, 'wrong_phase', 'Запис партії буде доступний після її завершення')
    const now = this.now()
    const last = this.replayAsked.get(conn)
    if (last !== undefined && now - last < REPLAY_REQUEST_MS) return this.fail(conn, 'not_allowed', 'Забагато дій, зачекайте кілька секунд')
    this.replayAsked.set(conn, now)
    if (this.replayGz?.frames !== this.frames) this.replayGz = { frames: this.frames, gz: gzipSync(JSON.stringify(this.frames)) }
    const { gz } = this.replayGz
    const n = Math.max(1, Math.ceil(gz.length / MAP_PART_BYTES))
    for (let i = 0; i < n; i++) conn.send({ t: 'replayPart', i, n, data: gz.subarray(i * MAP_PART_BYTES, (i + 1) * MAP_PART_BYTES).toString('base64') })
  }

  // ---------- чат ----------

  private now(): number {
    return (this.opts.now ?? Date.now)()
  }

  /**
   * Чи може гравець бачити повідомлення: загальні всі, приватні лише відправник і отримувач.
   * Ведучий (його адреса `CHAT_SYSTEM`) бачить своє листування, але не службові повідомлення хоста.
   */
  private canSee({ power, leader }: Player, m: ChatMessage): boolean {
    if (m.to === CHAT_ALL) return true
    if (leader) return m.leader === true || m.to === CHAT_SYSTEM
    return power !== null && (m.from === power || m.to === power)
  }

  private chat(p: Player, msg: Extract<ClientMsg, { t: 'chat' }>): void {
    const conn = p.conn
    if (!conn) return
    if (p.spectator) return this.fail(conn, 'not_allowed', 'Глядачі не можуть писати в чат')
    if (!p.power && !p.leader) return this.fail(conn, 'not_allowed', 'Писати в чат можна після вибору держави')
    const toLeader = msg.to === CHAT_SYSTEM && !!this.opts.led && !p.leader
    if (msg.to !== CHAT_ALL && !toLeader && !this.opts.map.powers.includes(msg.to)) return this.fail(conn, 'not_allowed', 'Такого отримувача немає')
    if (!this.allow(this.chatTimes, p.id, CHAT_BURST, CHAT_WINDOW_MS)) return this.fail(conn, 'not_allowed', 'Забагато повідомлень, зачекайте кілька секунд')
    const now = this.now()
    if (!p.power) return this.deliver({ id: ++this.chatSeq, from: CHAT_SYSTEM, to: msg.to, at: now, text: msg.text, leader: true })
    const shared = crewOf([...this.players.values()], p.power).length > 1
    const by = { id: p.id, name: p.name, role: roleOf(p) as Role }
    const m: ChatMessage = { id: ++this.chatSeq, from: p.power, to: msg.to, at: now, text: msg.text, ...(shared ? { by } : {}) }
    this.deliver(m)
  }

  /** Захист від флуду: не більше `burst` дій гравця за `windowMs` */
  private allow(times: Map<string, number[]>, id: string, burst: number, windowMs: number): boolean {
    const now = this.now()
    const recent = (times.get(id) ?? []).filter((t) => now - t < windowMs)
    const ok = recent.length < burst
    times.set(id, ok ? [...recent, now] : recent)
    return ok
  }

  private deliver(m: ChatMessage): void {
    this.chatLog = [...this.chatLog, m].slice(-CHAT_LOG_CAP)
    for (const x of this.players.values()) if (!x.spectator && this.canSee(x, m)) x.conn?.send({ t: 'chat', messages: [m] })
    this.opts.onChange?.(this)
  }

  private sendHistory(p: Player): void {
    if (p.spectator) return
    const messages = this.chatLog.filter((m) => this.canSee(p, m))
    for (let i = 0; i < messages.length; i += CHAT_HISTORY_BATCH) p.conn?.send({ t: 'chat', messages: messages.slice(i, i + CHAT_HISTORY_BATCH) })
  }

  /** Усі приватні розмови, для адмін-панелі хоста. Гравці цього не бачать. */
  adminChats(): ChatMessage[] {
    return this.chatLog.filter((m) => m.to !== CHAT_ALL && (m.from !== CHAT_SYSTEM || m.leader))
  }

  private throttled(conn: Conn): boolean {
    if (!conn.ip) return false
    const now = this.now()
    // Старі спроби забуваємо, щоб мапа адрес не росла без меж
    for (const [ip, times] of this.fails) if (times.every((t) => now - t >= FAIL_WINDOW_MS)) this.fails.delete(ip)
    const recent = (this.fails.get(conn.ip) ?? []).filter((t) => now - t < FAIL_WINDOW_MS)
    if (recent.length) this.fails.set(conn.ip, recent)
    return recent.length >= MAX_FAILS
  }

  /** Чи вже приєднаний цей канал (для таймауту в мережевому шарі) */
  hasJoined(conn: Conn): boolean {
    return this.byConn.has(conn)
  }

  private dispatch(p: Player, msg: Exclude<ClientMsg, { t: 'join' }>): void {
    const s = this.state
    if (p.spectator && msg.t !== 'setName') throw new Error('Глядач не може цього робити')
    switch (msg.t) {
      case 'draw': {
        if (!this.started) throw new Error('Гру ще не розпочато')
        const me = this.need(p, 'diplomacy')
        this.state = msg.vote ? voteDraw(this.opts.map, s, me) : withdrawDraw(this.opts.map, s, me)
        return
      }
      case 'claim': {
        if (p.leader) throw new Error('Ведучий не має держави')
        if (this.started) throw new Error('Гру вже розпочато')
        this.takeSeat(p, msg.power, msg.role ?? 'head')
        return
      }
      case 'orders': {
        // Президент і маршал здають той самий набір наказів: діє останній. Зраду вирішує той, хто веде дипломатію
        const power = this.needPower(p, 'move')
        if (!can(p, 'army') && !can(p, 'diplomacy')) throw new Error(NO_RIGHT)
        const own = new Set(s.units.filter((u) => u.owner === power).map((u) => u.id))
        if (can(p, 'army')) this.submitted(p, this.sub.orders, msg.orders.filter((o) => own.has(o.unit)))
        if (can(p, 'diplomacy')) this.sub.betray.set(power, [...new Set(msg.betray ?? [])].filter((o) => o !== power))
        return
      }
      case 'retreats': {
        const power = this.needPower(p, 'retreat', 'army')
        const own = new Set(s.retreats.filter((r) => r.unit.owner === power).map((r) => r.unit.id))
        this.submitted(p, this.sub.retreats, msg.choices.filter((c) => own.has(c.unit)))
        return
      }
      case 'form': {
        const power = this.needPower(p, 'form', 'army')
        const own = new Set(s.units.filter((u) => u.owner === power).map((u) => u.id))
        this.submitted(p, this.sub.form, {
          builds: msg.builds.filter((b) => b.owner === power),
          disbands: [...new Set(msg.disbands)].filter((id) => own.has(id))
        })
        return
      }
      case 'setName': {
        p.name = msg.name
        return
      }
      case 'rename': {
        if (!this.started) throw new Error('Гру ще не розпочато')
        this.state = renameUnit(s, this.need(p, 'army'), msg.unit, msg.name)
        return
      }
      case 'ally': {
        if (!this.started) throw new Error('Гру ще не розпочато')
        const me = this.need(p, 'diplomacy')
        const other = msg.other
        if (!this.opts.map.powers.includes(other)) throw new Error('Такої держави немає')
        if (msg.action === 'propose') this.state = proposeAlliance(s, me, other)
        else if (msg.action === 'accept') this.state = acceptAlliance(s, me, other)
        else if (msg.action === 'decline') this.state = declineAlliance(s, me, other)
        else if (msg.action === 'break') this.state = breakAlliance(s, me, other)
        else this.state = announceAlliance(s, me, other)
        this.botReactsToAlly(me, other, msg.action)
        return
      }
      case 'treaty': {
        if (!this.started) throw new Error('Гру ще не розпочато')
        this.state = applyTreatyMsg(this.opts.map, s, this.need(p, 'diplomacy'), msg)
        return
      }
      case 'help':
        return this.askBot(this.needPower(p, 'move', 'army'), msg)
      case 'paper': {
        if (!this.press) throw new Error('Газети є лише в грі з ведучим')
        const power = this.needPower(p, 'move', 'press')
        if (s.eliminated.includes(power)) throw new Error('Держава вибула')
        this.press = 'withdraw' in msg ? withdrawPaper(this.press, power) : submitPaper(this.press, { turn: s.turn, power, title: msg.title, text: msg.text, author: p.name, ...(msg.photo ? { photo: msg.photo } : {}) })
        return
      }
    }
  }

  /** Держава гравця, якщо його роль має це право */
  private need(p: Player, right?: Right): PowerId {
    if (!p.power) throw new Error('У вас немає держави')
    if (right && !can(p, right)) throw new Error(NO_RIGHT)
    return p.power
  }

  /** Запам'ятовує здане людиною: для держави діє останнє, хто б із її людей його не здав */
  private submitted<T>(p: Player, into: Map<PowerId, T>, value: T): void {
    const power = this.need(p, 'army')
    into.set(power, value)
    this.subBy.set(power, p.id)
  }

  /** Садить людину на роль у державі. Роль, крім жителя, має бути вільна, а державу не веде бот */
  private takeSeat(p: Player, power: PowerId, role: Role): void {
    if (!this.opts.map.powers.includes(power)) throw new Error('Такої держави немає')
    if (this.bots.has(power)) throw new Error('Державу вже зайнято')
    const crew = crewOf([...this.players.values()], power).filter((x) => x.id !== p.id)
    if (!roleFree(crew, role)) throw new Error('Цю роль у державі вже зайнято')
    p.power = power
    p.role = role
  }

  private needPower(p: Player, phase: GameState['phase'], right?: Right): PowerId {
    if (!this.started) throw new Error('Гру ще не розпочато')
    const power = this.need(p, right)
    if (this.state.phase !== phase) throw new Error(`Зараз фаза ${this.state.phase}`)
    if (this.state.winners.length) throw new Error('Гру завершено')
    return power
  }

  // ---------- керування хостом (лише локально, не через мережу) ----------

  /**
   * Розпочинає гру. `setup` (режим перемоги й налаштування партії) застосовується тут, бо лише тепер відомо,
   * хто зайняв держави: прибрати можна лише ті, що без гравця й бота. Стан створюється наново (до старту в ньому нема нічого, крім стартових юнітів).
   */
  start(setup?: unknown): void {
    if (this.started) return
    const people = [...this.players.values()]
    const led = powersWith(people, 'army')
    const leaderless = people.find((p) => p.power && !led.includes(p.power))?.power
    if (leaderless) throw new Error(`Державі ${leaderless} потрібен президент або маршал`)
    if (setup !== undefined) {
      const parsed = parseGameSetup(setup, this.opts.map.powers)
      if (!parsed.ok) throw new Error(parsed.error)
      const { removed = [] } = parsed.setup.options ?? {}
      if (removed.some((pw) => this.bots.has(pw) || [...this.players.values()].some((p) => p.power === pw))) throw new Error('Державу вже зайнято')
      this.state = createGame(this.opts.map, parsed.setup.victoryMode, parsed.setup.options)
      this.noteSetup(parsed.setup)
    }
    this.started = true
    this.note('Гру розпочато')
    this.afterChange()
  }

  /** Рядки журналу про налаштування, що відрізняються від типових */
  private noteSetup({ victoryMode, options }: GameSetup): void {
    if (victoryMode === 'last') this.note('Режим перемоги: останній живий')
    if (options?.fog) this.note('Туман війни увімкнено')
    if (options?.turnLimit) this.note(`Ліміт ходів: ${options.turnLimit}`)
    if (options?.removed?.length) this.note(`Прибрано з карти: ${options.removed.join(', ')}`)
    if (options?.startWeek) this.note(`Старт із тижня ${options.startWeek}`)
  }

  /** Призначає ведучим гравця з цим токеном (хост сам себе): держави в нього нема. Поза грою з ведучим нічого не робить */
  lead(token: string): void {
    const p = [...this.players.values()].find((x) => x.token === token)
    if (!this.opts.led || !p) return
    const fresh = !p.leader
    for (const x of this.players.values()) delete x.leader
    p.leader = true
    p.power = null
    delete p.role
    delete p.spectator
    this.broadcast()
    if (fresh) {
      this.sendHistory(p)
      this.sendPapers(p)
    }
    this.opts.onChange?.(this)
  }

  /** Оцінка ведучого для чернетки газети; null знімає її */
  reviewPaper(power: PowerId, verdict: Verdict | null): void {
    this.press = reviewPaper(this.needPress(), power, verdict)
    this.afterChange()
  }

  setStability(power: PowerId, value: number, reason?: string): void {
    const press = this.needPress()
    if (!this.opts.map.powers.includes(power)) throw new Error('Такої держави немає')
    this.press = setStability(press, power, value)
    const why = cleanText(reason?.trim().slice(0, REASON_MAX), REASON_MAX)
    this.note(`Ведучий змінив стабільність ${this.powerLabel(power)}: ${press.stability[power]} → ${value}${why ? ` (${why})` : ''}`)
    this.afterChange()
  }

  setDecay(n: number): void {
    this.press = setDecay(this.needPress(), n)
    this.note(`Стабільність щоходу зменшується на ${n}`)
    this.afterChange()
  }

  private needPress(): PressState {
    if (!this.press) throw new Error('Газети є лише в грі з ведучим')
    return this.press
  }

  /** Після розрахунку ХОДУ: газети виходять, стабільність держав із людьми міняється */
  private publishPapers(before: GameState): void {
    if (!this.press) return
    const count = this.press.drafts.length
    this.press = publish(this.press, before.turn, humanPowers([...this.players.values()], before.eliminated))
    if (!count) return
    const fresh = this.press.published.slice(-count)
    this.note(`Вийшли газети ходу ${before.turn}: ${fresh.map((x) => this.powerLabel(x.power)).join(', ')}`)
    for (const p of this.players.values()) {
      if (!p.spectator) for (const m of paperMessages(fresh, p, false)) p.conn?.send(m)
    }
  }

  /** Уся історія газет. Глядач, поки гра йде, не отримує нічого */
  private sendPapers(p: Player): void {
    if (!this.press || (p.spectator && this.started && !this.state.winners.length)) return
    for (const m of paperMessages(this.press.published, p, true)) p.conn?.send(m)
  }

  /** Накази всіх, повні союзи й точки відкату, для адмін-панелі хоста. Гравці цього не бачать. */
  adminOrders(withState = false): AdminInfo {
    const rollback = this.checkpoints
      .filter((c) => c.phase !== 'paint')
      .map((c) => ({ turn: c.turn, phase: c.phase }))
      .reverse()
    return {
      orders: [...this.sub.orders],
      betray: [...this.sub.betray],
      retreats: [...this.sub.retreats],
      form: [...this.sub.form],
      alliances: this.state.alliances,
      proposals: this.state.proposals,
      treaties: this.state.treaties ?? [],
      rollback,
      ...(this.press ? { press: { drafts: this.press.drafts } } : {}),
      // власний вигляд хоста затуманений, а адмін-панель бачить усе
      ...(withState && fogActive(this.state) ? { state: this.state } : {})
    }
  }

  /** Знімок для звіту про помилку: лише перелічені поля (без пароля, токенів і чату) */
  debugSnapshot(): HostDebug {
    return {
      mapId: this.opts.mapId ?? 'demo',
      started: this.started,
      state: this.state,
      frames: this.frames,
      log: this.log.slice(-50),
      orders: this.adminOrders(),
      players: [...this.players.values()].map((x) => ({ id: x.id, name: x.name, power: x.power, ...(x.role ? { role: x.role } : {}), connected: x.conn !== null })),
      bots: [...this.bots]
    }
  }

  /** Правка стану адміном: юніти й власники провінцій. Накази поточної фази скидаються. */
  adminEdit(edit: AdminEdit): void {
    if (!this.started) throw new Error('Гру ще не розпочато')
    if (this.state.winners.length) throw new Error('Гру завершено')
    const next = applyAdminEdit(this.opts.map, this.state, edit)
    // у тумані рядок не розкриває, де стоять юніти
    this.note(fogActive(this.state) ? 'Адмін змінив стан гри' : this.editLine(edit, this.state))
    this.state = next
    if (this.resetSubmissions()) this.note('Накази цієї фази скинуто, здайте їх знову')
    this.afterChange()
  }

  private editLine(edit: AdminEdit, prev: GameState): string {
    switch (edit.t) {
      case 'move': {
        const u = prev.units.find((x) => x.id === edit.unit)
        return `Адмін переставив юніт ${edit.unit} (${u?.owner}): ${u?.at} → ${edit.to}`
      }
      case 'add':
        return `Адмін додав ${edit.type === 'army' ? 'армію' : 'флот'} ${edit.owner} у ${edit.at}`
      case 'remove':
        return `Адмін прибрав юніт ${edit.unit}`
      case 'owner':
        return `Адмін змінив власника ${edit.province}: ${edit.owner ?? 'нейтральна'}`
    }
  }

  /** Відкат до початку фази: повний стан (юніти, власники, союзи) із контрольної точки */
  rollback(turn: number, phase: Phase): void {
    const cp = this.checkpoints.find((c) => c.turn === turn && c.phase === phase)
    if (!cp) throw new Error('Такої точки відкату немає')
    this.state = cp
    this.checkpoints = this.checkpoints.filter((c) => phaseRank(c) <= phaseRank(cp))
    this.forgetSummary()
    this.resetSubmissions()
    this.note(`Адмін відкотив гру до початку фази ${phase} ходу ${turn}`)
    if (this.press) {
      this.press = rollbackPress(this.press, turn, phase)
      for (const p of this.players.values()) this.sendPapers(p)
    }
    this.afterChange()
  }

  /** Забуває здані накази й прохання до ботів. Повертає, чи щось було здано */
  private resetSubmissions(): boolean {
    const had = this.sub.orders.size + this.sub.betray.size + this.sub.retreats.size + this.sub.form.size > 0
    this.sub = { orders: new Map(), betray: new Map(), retreats: new Map(), form: new Map() }
    this.subBy = new Map()
    this.help = []
    return had
  }

  /** Порахувати поточну фазу з тим, що здано, не чекаючи інших */
  forceResolve(): void {
    this.resolveCurrent()
    this.afterChange()
  }

  /**
   * Дедлайн поточної фази: `at` у мс від епохи або null, щоб прибрати.
   * `auto` порахує хід сам, коли час мине; `repeat` поставить той самий інтервал на кожній наступній фазі.
   */
  setDeadline(at: number | null, auto = false, repeat = false): void {
    if (!this.started) throw new Error('Гру ще не розпочато')
    if (this.state.winners.length) throw new Error('Гру завершено')
    if (at === null) {
      if (this.deadline.deadline) this.note('Хост скасував дедлайн фази')
      this.deadline.clear()
    } else {
      this.deadline.set(phaseKeyOf(this.state), at, auto, repeat)
      this.note(deadlineLine(at - this.now(), auto, repeat))
    }
    this.afterChange()
  }

  /** Дедлайн минув з увімкненим автоматичним розрахунком */
  private expireDeadline(): void {
    if (!this.started || this.state.winners.length) return
    this.note('Дедлайн фази минув, хід пораховано автоматично')
    this.forceResolve()
  }

  /** Гру закрито: зупиняємо таймери */
  stop(): void {
    this.deadline.stop()
  }

  /** Підміна стану адміном (правка результату). Накази гравців скидаються. */
  setState(state: GameState): void {
    this.state = state
    this.forgetSummary()
    this.resetSubmissions()
    this.afterChange()
  }

  // ---------- рушій фаз ----------

  /** Хто має здати щось у поточній фазі (чекаємо лише держави з гравцем чи ботом; якщо командувати нема кому, хост рахує хід сам) */
  private required(): PowerId[] {
    const s = this.state
    const claimed = [
      ...new Set([...this.players.values()].flatMap((p) => (p.power && !s.eliminated.includes(p.power) ? [p.power] : []))),
      ...[...this.bots.keys()].filter((pw) => !s.eliminated.includes(pw))
    ]
    if (s.winners.length) return []
    switch (s.phase) {
      case 'move':
        return claimed.filter((pw) => s.units.some((u) => u.owner === pw))
      case 'retreat':
        return claimed.filter((pw) => s.retreats.some((r) => r.unit.owner === pw))
      case 'form':
        return claimed.filter((pw) => {
          const st = formStatus(s, pw)
          return st.excess > 0 || (st.room > 0 && buildSlots(this.opts.map, s, pw).length > 0)
        })
      default:
        return []
    }
  }

  private submittedPowers(): PowerId[] {
    const m = { move: this.sub.orders, retreat: this.sub.retreats, form: this.sub.form }[this.state.phase as 'move' | 'retreat' | 'form']
    return m ? [...m.keys()] : []
  }

  private resolveCurrent(): void {
    const { map } = this.opts
    const s = this.state
    const rng = this.opts.rng
    if (s.winners.length) return
    // Фази, що минають самі (ПОФАРБУВАННЯ), теж мають бути в записі
    this.frames = recordFrame(this.frames, s)
    this.checkpoints = recordCheckpoint(this.checkpoints, s)
    this.botTalk.clear()
    let betrayals: [PowerId, PowerId][] = []
    let moved: { orders: Order[]; result: MoveResult } | undefined
    if (s.phase === 'move') {
      const pledges = this.help.flatMap(({ req, order }): Pledge[] => (order ? [{ req, order }] : []))
      const orders = applyPledges([...this.sub.orders.values()].flat(), pledges)
      betrayals = [...this.sub.betray].flatMap(([from, others]) =>
        others.filter((to) => areAllied(s, from, to)).map((to): [PowerId, PowerId] => [from, to])
      )
      this.betrayalCount = addBetrayals(this.betrayalCount, s, betrayals)
      // у журнал потрапляють лише оголошені союзи, таємні зради не викриваються
      for (const [a, b] of betrayals) {
        if (s.alliances.some((x) => x.announced && ((x.a === a && x.b === b) || (x.a === b && x.b === a)))) this.note(`Союз ${a} і ${b} розірвано`)
      }
      const { state, result } = applyMovePhase(map, s, orders, betrayals)
      this.note(fogActive(s) ? `Хід ${s.turn}: накази виконано` : `Хід ${s.turn}: рухнулось ${Object.values(result.report).filter((r) => r.moved).length}, вибито ${result.dislodged.length}`)
      this.state = state
      this.botMemory = updateBotMemory(this.botMemory, s, state, betrayals, (p) => this.remembers(p))
      moved = { orders, result }
      this.publishPapers(s)
    } else if (s.phase === 'retreat') {
      this.state = applyRetreatPhase(map, s, [...this.sub.retreats.values()].flat(), rng)
      this.note('Відступ виконано')
    } else if (s.phase === 'paint') {
      this.state = applyPaintPhase(map, s)
      this.note('Пофарбування виконано')
    } else {
      const forms = [...this.sub.form.values()]
      this.state = applyFormPhase(map, s, { builds: forms.flatMap((f) => f.builds), disbands: forms.flatMap((f) => f.disbands) }, rng)
      this.note(this.state.winners.length ? `${this.state.drawn ? 'Нічия' : 'Перемога'}: ${this.state.winners.join(', ')}` : 'ФОРМ виконано')
    }
    this.reportTreaties(s, moved)
    this.recordResolution(s, this.state, moved?.result)
    this.botsReactToResult(s, betrayals)
    this.resetSubmissions()
    this.syncDraw()
  }

  /** Держави з ботом чи людиною, що веде дипломатію: лише вони голосують за нічию */
  private holders(): PowerId[] {
    return [...new Set([...powersWith([...this.players.values()], 'diplomacy'), ...this.bots.keys()])]
  }

  /** Узгоджує голоси за нічию зі станом (вибулі, боти) і завершує гру, коли проголосували всі */
  private syncDraw(): void {
    if (!this.started || this.state.winners.length) return
    const before = this.state
    this.state = syncDraw(this.opts.map, before, this.holders(), [...this.bots.keys()])
    if (!this.state.drawn) return
    this.note('Нічия за згодою')
    this.resetSubmissions()
    this.botsReactToResult(before, [])
  }

  private recordResolution(before: GameState, after: GameState, result?: MoveResult): void {
    this.resolved = [...this.resolved, { before, after, ...(result ? { result } : {}) }].slice(-3)
    this.resolvedSeq++
    this.summaryCache = new Map()
  }

  private forgetSummary(): void {
    this.resolved = []
    this.summaryCache = new Map()
  }

  /**
   * Підсумок останнього розрахунку для держави: чужі накази й причини невдач не розкриваються (CLAUDE.md, 3).
   * Гравець без держави підсумку не отримує.
   */
  private summaryFor(power: PowerId | null): (TurnSummary & { id: number }) | undefined {
    if (!power || !this.resolved.length) return undefined
    if (!this.summaryCache.has(power)) {
      const summary = this.resolved.reduce<TurnSummary | null>(
        (acc, r) => appendSummary(acc, r.before.turn, r.before.phase, summarizePhase(this.opts.map, r.before, r.after, r.result, power, summaryVisibility(this.opts.map, r.before, r.after, power))),
        null
      )
      this.summaryCache.set(power, summary)
    }
    const summary = this.summaryCache.get(power)
    return summary ? { id: this.resolvedSeq, ...summary } : undefined
  }

  /** Порушення договорів за щойно пораховану фазу: в історію договору й у журнал (оголошений) чи лише сторонам (таємний) */
  private reportTreaties(before: GameState, moved?: { orders: Order[]; result: MoveResult }): void {
    if (!before.treaties?.length) return
    const found = checkTreaties(this.opts.map, before, this.state, moved?.orders, moved?.result)
    const { state, fresh } = recordViolations(this.state, found, before.turn)
    this.state = state
    const name = (id: string): string => {
      const pr = this.opts.map.provinces[id]
      return (this.opts.lang === 'en' ? pr?.nameEn : undefined) ?? pr?.name ?? id
    }
    for (const r of violationReports(state, fresh, (p) => this.powerLabel(p), name)) {
      if (r.public) this.note(r.text)
      else for (const to of r.parties) if ([...this.players.values()].some((x) => x.power === to)) this.deliver({ id: ++this.chatSeq, from: CHAT_SYSTEM, to, at: this.now(), text: r.text })
    }
  }

  /** Після будь-якої зміни: якщо всі здали, рахуємо; фази без вводу (ПОФАРБУВАННЯ) проходимо самі */
  private afterChange(): void {
    if (this.started) {
      this.syncDraw()
      for (let i = 0; i < 12 && !this.state.winners.length; i++) {
        this.botsAct()
        const need = this.required()
        const done = this.submittedPowers()
        // з ведучим самі минають лише фази без вводу, решту рахує він (forceResolve чи дедлайн)
        const ready = this.state.phase === 'paint' || (!this.opts.led && need.every((pw) => done.includes(pw)))
        // у фазі ХІД без жодної держави з гравцем ніхто не здасть накази, тож чекаємо на force
        const waiting = this.state.phase === 'move' && need.length === 0
        if (!ready || waiting) break
        this.resolveCurrent()
      }
      this.frames = recordFrame(this.frames, this.state)
      this.checkpoints = recordCheckpoint(this.checkpoints, this.state)
      this.deadline.sync(phaseKeyOf(this.state), this.state.winners.length > 0)
    }
    const over = this.state.winners.length > 0
    if (over && !this.wasOver) for (const p of this.players.values()) if (p.spectator) this.sendPapers(p)
    this.wasOver = over
    this.broadcast()
    this.opts.onChange?.(this)
  }

  // ---------- боти ----------

  /** Хост віддає державу боту (вручну). Людина, що її тримала, лишається без держави */
  setBot(power: PowerId, level: BotLevel = 'easy'): void {
    if (!this.opts.map.powers.includes(power)) throw new Error('Такої держави немає')
    createBot(level)
    for (const p of this.players.values()) {
      if (p.power !== power) continue
      p.power = null
      delete p.role
    }
    this.bots = new Map(this.bots).set(power, level)
    this.note(`За ${power} грає бот`)
    this.afterChange()
  }

  /**
   * Хост розсаджує людей: дає роль у державі або (`power` null) забирає її. Діє й під час гри,
   * щоб замінити того, хто пішов, чи прийняти того, хто зайшов після старту. Глядачів не чіпає.
   */
  setSeat(playerId: string, power: PowerId | null, role: Role = 'citizen'): void {
    const p = this.players.get(playerId)
    if (!p || p.spectator) throw new Error('Такого гравця немає')
    if (p.leader) throw new Error('Ведучий не має держави')
    const before = p.power
    if (power === null) {
      p.power = null
      delete p.role
    } else this.takeSeat(p, power, role)
    if (this.started) for (const pw of new Set([before, power])) if (pw) this.note(`Хост змінив склад держави ${pw}`)
    this.afterChange()
    if (p.power && p.power !== before) this.sendHistory(p)
    if (p.power !== before) this.sendPapers(p)
  }

  /** Бот полишає державу. До старту вона знову вільна, у грі лишається без гравця */
  removeBot(power: PowerId): void {
    this.bots = new Map([...this.bots].filter(([bp]) => bp !== power))
    this.afterChange()
  }

  /** Чи веде бот цієї держави пам'ять образ («Ветеран») */
  private remembers(power: PowerId): boolean {
    const level = this.bots.get(power)
    return level !== undefined && createBot(level).remembers === true
  }

  private memoryOf(power: PowerId): { memory?: BotMemory[PowerId] } {
    const memory = this.botMemory[power]
    return memory ? { memory } : {}
  }

  /** Стан так, як його бачить держава: без чужих таємних союзів і пропозицій, а з туманом війни ще й без чужих юнітів поза зором */
  private stateFor(power: PowerId | null): GameState {
    return this.blind(playerState(this.state, power, this.opts.map), power === null)
  }

  /** У тумані без держави (учасник без неї, глядач) юнітів не видно взагалі: `fogState(…, null)` у core лишається «бачить усе» */
  private blind(shown: GameState, nobody: boolean): GameState {
    return nobody && fogActive(this.state) ? { ...shown, units: [], retreats: [] } : shown
  }

  private nextSeed(): number {
    return Math.floor((this.opts.rng ?? Math.random)() * 4294967296)
  }

  private powerLabel(power: PowerId): string {
    const look = (this.opts.view ?? MAPS[this.opts.mapId ?? '']?.view)?.powers[power]
    return (this.opts.lang === 'en' ? look?.nameEn : undefined) ?? look?.name ?? power
  }

  /** Бот пише в чат готову фразу-реакцію: приватно людині чи всім. Боту боту не пишемо */
  private say(from: PowerId, to: PowerId | typeof CHAT_ALL, trigger: Trigger, other?: PowerId, uncapped = false): void {
    if (to !== CHAT_ALL && ![...this.players.values()].some((p) => p.power === to)) return
    const n = this.botTalk.get(from) ?? 0
    if (n >= BOT_TALK_CAP && !uncapped) return
    this.botTalk.set(from, n + 1)
    const text = phraseFor(trigger, from, this.opts.lang ?? 'uk', createRng(this.nextSeed()), other ? this.powerLabel(other) : '')
    this.deliver({ id: ++this.chatSeq, from, to, at: this.now(), text })
  }

  /** Боти відповідають на пропозиції союзу й самі пропонують сусідам (не частіше одного разу за хід) */
  private botsDiplomacy(): void {
    if (!this.started || this.state.winners.length) return
    const turn = this.state.turn
    const talk = applyBotDiplomacy(this.opts.map, this.state, this.bots, this.nextSeed(), (p) => this.proposedTurn.get(p) !== turn, this.botMemory)
    this.state = talk.state
    for (const p of talk.proposed) this.proposedTurn.set(p, turn)
    for (const r of talk.reactions) this.say(r.from, r.to, r.trigger, r.other)
  }

  /** Людина відповіла на пропозицію бота або розірвала союз із ним */
  private botReactsToAlly(me: PowerId, other: PowerId, action: Extract<ClientMsg, { t: 'ally' }>['action']): void {
    if (!this.bots.has(other)) return
    if (action === 'accept') this.say(other, me, 'allyAccepted', me)
    else if (action === 'decline') this.say(other, me, 'allyDeclined', me)
    else if (action === 'break') this.say(other, me, 'allyBroken', me)
  }

  /** Людина просить бота підтримати атаку чи оборону свого юніта. Одне прохання на юніт за фазу */
  private askBot(me: PowerId, msg: Extract<ClientMsg, { t: 'help' }>): void {
    const bot = msg.bot
    const level = this.bots.get(bot)
    if (!level || this.state.eliminated.includes(bot)) throw new Error('Просити допомоги можна лише в бота')
    if (!this.state.units.some((u) => u.id === msg.unit && u.owner === me)) throw new Error('Це не ваш юніт')
    if (this.help.some((h) => h.req.unit === msg.unit)) throw new Error('Для цього юніта вже просили допомоги')
    const req: HelpRequest = { from: me, unit: msg.unit, ...(msg.to ? { to: msg.to } : {}) }
    const plan = { orders: this.sub.orders.get(bot) ?? [], betray: this.sub.betray.get(bot) ?? [] }
    const taken = new Set(this.help.flatMap((h) => (h.bot === bot && h.order ? [h.order.unit] : [])))
    const input = { map: this.opts.map, power: bot, state: this.stateFor(bot), seed: this.nextSeed(), ...this.memoryOf(bot) }
    const { reply, order } = answerHelp(input, req, plan, taken)
    this.help = [...this.help, { req, bot, reply, order }]
    this.say(bot, me, reply === 'yes' ? 'helpYes' : reply === 'no' ? 'helpNo' : 'helpNotAlly', me, true)
  }

  /** Після розрахунку боти реагують: зрада, вибитий юніт, втрачені й захоплені центри, вибування, кінець гри */
  private botsReactToResult(prev: GameState, betrayals: [PowerId, PowerId][]): void {
    for (const r of botReactions(this.opts.map, prev, this.state, betrayals, (p) => this.bots.has(p))) this.say(r.from, r.to, r.trigger, r.other)
  }

  /** Боти здають накази тим самим шляхом, що й гравці: лише для своїх юнітів і лише в потрібній фазі */
  private botsAct(): void {
    this.botsDiplomacy()
    const { phase } = this.state
    if (this.state.winners.length || (phase !== 'move' && phase !== 'retreat' && phase !== 'form')) return
    const done = this.submittedPowers()
    const need = this.required()
    for (const [power, level] of this.bots) {
      if (done.includes(power) || !need.includes(power)) continue
      const seed = this.nextSeed()
      const out = createBot(level).decide({ map: this.opts.map, power, state: this.stateFor(power), seed, ...this.memoryOf(power) })
      if (out.phase === 'move') {
        const own = new Set(this.state.units.filter((u) => u.owner === power).map((u) => u.id))
        this.sub.orders.set(power, out.orders.filter((o) => own.has(o.unit)))
        this.sub.betray.set(power, out.betray.filter((o) => o !== power))
      } else if (out.phase === 'retreat') {
        this.sub.retreats.set(power, out.choices)
      } else if (out.phase === 'form') {
        this.sub.form.set(power, { builds: out.builds.filter((b) => b.owner === power), disbands: out.disbands })
      }
    }
  }

  // ---------- вигляд для гравців ----------

  private playerInfos(): PlayerView['players'] {
    return [...this.players.values()].map((x) => ({ id: x.id, name: x.name, power: x.power, ...(x.power ? { role: roleOf(x) as Role } : {}), connected: x.conn !== null, ...(x.spectator ? { spectator: true as const } : {}), ...(x.leader ? { leader: true as const } : {}) }))
  }

  /** Повідомлення про кінець гри: запис партії або, для старих клієнтів, одразу кадри */
  private endFields(p: Player): Pick<PlayerView, 'replay' | 'replayReady'> {
    if (!this.state.winners.length) return {}
    return p.conn && this.replayAware.has(p.conn) ? { replayReady: true } : { replay: this.frames }
  }

  /**
   * Глядач: стан із затримкою в один хід (`spectatorState`), без наказів, чату й журналу, поки гра йде.
   * До старту й після кінця гри бачить поточний публічний стан.
   */
  private spectatorView(p: Player): PlayerView {
    const delayed = this.started && !this.state.winners.length
    return {
      you: p.id,
      mapId: this.opts.mapId ?? 'demo',
      yourPower: null,
      spectator: true,
      ...(this.opts.led ? { led: true as const } : {}),
      ...(this.press && !delayed ? { press: pressView(this.press, this.pressPowers(), null) } : {}),
      players: this.playerInfos(),
      started: this.started,
      bots: [...this.bots].map(([bp, level]) => ({ power: bp, level })),
      state: delayed ? this.blind(spectatorState(this.opts.map, this.state, this.checkpoints), true) : this.stateFor(null),
      submitted: [],
      myOrders: [],
      myBetray: [],
      myRetreats: [],
      myForm: null,
      log: delayed ? [] : this.log.slice(-30),
      ...this.endFields(p)
    }
  }

  private pressPowers(): PowerId[] {
    return humanPowers([...this.players.values()], this.state.eliminated)
  }

  viewFor(p: Player): PlayerView {
    if (p.spectator) return this.spectatorView(p)
    const power = p.power
    const deadline = this.started ? this.deadline.deadline : null
    const phaseMap = this.sub
    const myForm = power ? (phaseMap.form.get(power) ?? null) : null
    const lastSummary = this.summaryFor(power)
    const submittedBy = power ? this.subBy.get(power) : undefined
    return {
      you: p.id,
      mapId: this.opts.mapId ?? 'demo',
      yourPower: power,
      ...(this.opts.led ? { led: true as const } : {}),
      ...(this.press ? { press: pressView(this.press, this.pressPowers(), power) } : {}),
      players: this.playerInfos(),
      started: this.started,
      bots: [...this.bots].map(([bp, level]) => ({ power: bp, level })),
      // ведучий бачить усе: без туману й з таємними союзами та договорами
      state: p.leader ? this.state : this.stateFor(power),
      submitted: this.submittedPowers(),
      ...(submittedBy ? { submittedBy } : {}),
      myOrders: power ? (phaseMap.orders.get(power) ?? []) : [],
      myBetray: power ? (phaseMap.betray.get(power) ?? []) : [],
      myRetreats: power ? (phaseMap.retreats.get(power) ?? []) : [],
      myForm,
      myHelp: power ? this.help.filter((h) => h.req.from === power).map((h): HelpStatus => ({ unit: h.req.unit, bot: h.bot, reply: h.reply, ...(h.req.to ? { to: h.req.to } : {}) })) : [],
      log: this.log.slice(-30),
      hostNow: this.now(),
      ...(deadline ? { deadline } : {}),
      ...(lastSummary ? { lastSummary } : {}),
      ...this.endFields(p)
    }
  }

  private broadcast(): void {
    for (const p of this.players.values()) p.conn?.send({ t: 'view', view: this.viewFor(p) })
  }

  private playerOf(conn: Conn): Player | undefined {
    const id = this.byConn.get(conn)
    return id ? this.players.get(id) : undefined
  }

  private fail(conn: Conn, code: ErrorCode, message: string): void {
    conn.send({ t: 'error', code, message })
  }

  private note(line: string): void {
    this.log.push(line)
  }
}
