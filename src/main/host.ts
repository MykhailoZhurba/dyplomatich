import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createBot, createRng, phraseFor, type BotLevel, type Lang, type Trigger } from '../bot'
import type { Build, GameMap, GameState, MoveResult, Order, PowerId, RetreatChoice, VictoryMode } from '../core'
import {
  acceptAlliance, announceAlliance, areAllied, applyFormPhase, applyMovePhase, applyPaintPhase, applyRetreatPhase, breakAlliance,
  buildSlots, createGame, declineAlliance, formStatus, proposeAlliance, renameUnit, visibleAlliances
} from '../core'
import { MAPS } from '../shared/maps'
import { CHAT_ALL, PROTOCOL_VERSION, parseClientMsg, type ChatMessage, type ClientMsg, type ErrorCode, type HostMsg, type PlayerView } from '../shared/protocol'

/** Канал до одного гравця. Вебсокет у проді, заглушка в тестах. */
export interface Conn {
  send(msg: HostMsg): void
  close?(): void
  /** Адреса клієнта, для обмеження підбору пароля */
  ip?: string
}

const MAX_FAILS = 10
const FAIL_WINDOW_MS = 60_000
const CHAT_LOG_CAP = 500
const CHAT_BURST = 5
const CHAT_WINDOW_MS = 5000
/** Скільки повідомлень бот пише в чат за один розрахунок, щоб не засмічувати розмову */
const BOT_TALK_CAP = 3

interface Player {
  id: string
  name: string
  token: string
  power: PowerId | null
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
  password: string
  victoryMode?: VictoryMode
  maxPlayers?: number
  /** Мова основних фраз ботів у чаті (мова інтерфейсу хоста) */
  lang?: Lang
  rng?: () => number
  /** Годинник хоста (для часу повідомлень і захисту від флуду), у тестах підміняється */
  now?: () => number
}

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
  private sub: Submissions = { orders: new Map(), betray: new Map(), retreats: new Map(), form: new Map() }
  private log: string[] = []
  private chatLog: ChatMessage[] = []
  private chatSeq = 0
  private chatTimes = new Map<string, number[]>()
  /** Держави, за які грає бот: накази він здає сам, щойно фаза цього потребує */
  private bots = new Map<PowerId, BotLevel>()
  private botTalk = new Map<PowerId, number>()
  /** Хід, у якому бот уже пропонував союз: не частіше одного разу за хід */
  private proposedTurn = new Map<PowerId, number>()
  lastResult: MoveResult | null = null

  constructor(private opts: HostOptions) {
    this.state = createGame(opts.map, opts.victoryMode ?? 'majority')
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
    if (!same(msg.password, this.opts.password)) {
      if (conn.ip) this.fails.set(conn.ip, [...(this.fails.get(conn.ip) ?? []), this.now()])
      return this.fail(conn, 'bad_password', 'Неправильний пароль гри')
    }
    let p = msg.token ? [...this.players.values()].find((x) => same(x.token, msg.token as string)) : undefined
    if (p) {
      p.conn?.close?.()
      if (p.conn) this.byConn.delete(p.conn)
    } else {
      if (this.players.size >= (this.opts.maxPlayers ?? 16)) return this.fail(conn, 'full', 'Гра заповнена')
      p = { id: `p${this.players.size + 1}`, name: msg.name, token: randomBytes(24).toString('base64url'), power: null, conn: null }
      this.players.set(p.id, p)
    }
    p.conn = conn
    this.byConn.set(conn, p.id)
    conn.send({ t: 'welcome', playerId: p.id, token: p.token })
    this.broadcast()
    this.sendHistory(p)
  }

  // ---------- чат ----------

  private now(): number {
    return (this.opts.now ?? Date.now)()
  }

  /** Чи може гравець з цією державою бачити повідомлення: загальні всі, приватні лише відправник і отримувач */
  private canSee(power: PowerId | null, m: ChatMessage): boolean {
    return m.to === CHAT_ALL || (power !== null && (m.from === power || m.to === power))
  }

  private chat(p: Player, msg: Extract<ClientMsg, { t: 'chat' }>): void {
    const conn = p.conn
    if (!conn) return
    if (!p.power) return this.fail(conn, 'not_allowed', 'Писати в чат можна після вибору держави')
    if (msg.to !== CHAT_ALL && (msg.to === p.power || !this.opts.map.powers.includes(msg.to))) return this.fail(conn, 'not_allowed', 'Такого отримувача немає')
    const now = this.now()
    const recent = (this.chatTimes.get(p.id) ?? []).filter((t) => now - t < CHAT_WINDOW_MS)
    if (recent.length >= CHAT_BURST) {
      this.chatTimes.set(p.id, recent)
      return this.fail(conn, 'not_allowed', 'Забагато повідомлень, зачекайте кілька секунд')
    }
    this.chatTimes.set(p.id, [...recent, now])
    const m: ChatMessage = { id: ++this.chatSeq, from: p.power, to: msg.to, at: now, text: msg.text }
    this.deliver(m)
  }

  private deliver(m: ChatMessage): void {
    this.chatLog = [...this.chatLog, m].slice(-CHAT_LOG_CAP)
    for (const x of this.players.values()) if (this.canSee(x.power, m)) x.conn?.send({ t: 'chat', messages: [m] })
  }

  private sendHistory(p: Player): void {
    const messages = this.chatLog.filter((m) => this.canSee(p.power, m))
    if (messages.length) p.conn?.send({ t: 'chat', messages })
  }

  /** Усі приватні розмови, для адмін-панелі хоста. Гравці цього не бачать. */
  adminChats(): ChatMessage[] {
    return this.chatLog.filter((m) => m.to !== CHAT_ALL)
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
    switch (msg.t) {
      case 'claim': {
        if (this.started) throw new Error('Гру вже розпочато')
        if (!this.opts.map.powers.includes(msg.power)) throw new Error('Такої держави немає')
        if ([...this.players.values()].some((x) => x.id !== p.id && x.power === msg.power) || this.bots.has(msg.power)) throw new Error('Державу вже зайнято')
        p.power = msg.power
        return
      }
      case 'orders': {
        const power = this.needPower(p, 'move')
        const own = new Set(s.units.filter((u) => u.owner === power).map((u) => u.id))
        this.sub.orders.set(power, msg.orders.filter((o) => own.has(o.unit)))
        this.sub.betray.set(power, [...new Set(msg.betray ?? [])].filter((o) => o !== power))
        return
      }
      case 'retreats': {
        const power = this.needPower(p, 'retreat')
        const own = new Set(s.retreats.filter((r) => r.unit.owner === power).map((r) => r.unit.id))
        this.sub.retreats.set(power, msg.choices.filter((c) => own.has(c.unit)))
        return
      }
      case 'form': {
        const power = this.needPower(p, 'form')
        const own = new Set(s.units.filter((u) => u.owner === power).map((u) => u.id))
        this.sub.form.set(power, {
          builds: msg.builds.filter((b) => b.owner === power),
          disbands: msg.disbands.filter((id) => own.has(id))
        })
        return
      }
      case 'rename': {
        if (!this.started) throw new Error('Гру ще не розпочато')
        if (!p.power) throw new Error('У вас немає держави')
        this.state = renameUnit(s, p.power, msg.unit, msg.name)
        return
      }
      case 'ally': {
        if (!this.started) throw new Error('Гру ще не розпочато')
        if (!p.power) throw new Error('У вас немає держави')
        const me = p.power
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
    }
  }

  private needPower(p: Player, phase: GameState['phase']): PowerId {
    if (!this.started) throw new Error('Гру ще не розпочато')
    if (!p.power) throw new Error('У вас немає держави')
    if (this.state.phase !== phase) throw new Error(`Зараз фаза ${this.state.phase}`)
    if (this.state.winners.length) throw new Error('Гру завершено')
    return p.power
  }

  // ---------- керування хостом (лише локально, не через мережу) ----------

  start(): void {
    this.started = true
    this.note('Гру розпочато')
    this.afterChange()
  }

  /** Накази всіх, для адмін-панелі хоста. Гравці цього не бачать. */
  adminOrders(): { orders: [PowerId, Order[]][]; betray: [PowerId, PowerId[]][]; retreats: [PowerId, RetreatChoice[]][]; form: [PowerId, { builds: Build[]; disbands: string[] }][] } {
    return { orders: [...this.sub.orders], betray: [...this.sub.betray], retreats: [...this.sub.retreats], form: [...this.sub.form] }
  }

  /** Порахувати поточну фазу з тим, що здано, не чекаючи інших */
  forceResolve(): void {
    this.resolveCurrent()
    this.afterChange()
  }

  /** Підміна стану адміном (правка результату). Накази гравців скидаються. */
  setState(state: GameState): void {
    this.state = state
    this.sub = { orders: new Map(), betray: new Map(), retreats: new Map(), form: new Map() }
    this.afterChange()
  }

  // ---------- рушій фаз ----------

  /** Хто має здати щось у поточній фазі (тільки державі з гравцем чекаємо) */
  private required(): PowerId[] {
    const s = this.state
    const claimed = [
      ...[...this.players.values()].flatMap((p) => (p.power && !s.eliminated.includes(p.power) ? [p.power] : [])),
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
    this.botTalk.clear()
    let betrayals: [PowerId, PowerId][] = []
    if (s.phase === 'move') {
      const orders = [...this.sub.orders.values()].flat()
      betrayals = [...this.sub.betray].flatMap(([from, others]) =>
        others.filter((to) => areAllied(s, from, to)).map((to): [PowerId, PowerId] => [from, to])
      )
      // у журнал потрапляють лише оголошені союзи, таємні зради не викриваються
      for (const [a, b] of betrayals) {
        if (s.alliances.some((x) => x.announced && ((x.a === a && x.b === b) || (x.a === b && x.b === a)))) this.note(`Союз ${a} і ${b} розірвано`)
      }
      const { state, result } = applyMovePhase(map, s, orders, betrayals)
      this.lastResult = result
      this.note(`Хід ${s.turn}: рухнулось ${Object.values(result.report).filter((r) => r.moved).length}, вибито ${result.dislodged.length}`)
      this.state = state
    } else if (s.phase === 'retreat') {
      this.state = applyRetreatPhase(map, s, [...this.sub.retreats.values()].flat(), rng)
      this.note('Відступ виконано')
    } else if (s.phase === 'paint') {
      this.state = applyPaintPhase(map, s)
      this.note('Пофарбування виконано')
    } else {
      const forms = [...this.sub.form.values()]
      this.state = applyFormPhase(map, s, { builds: forms.flatMap((f) => f.builds), disbands: forms.flatMap((f) => f.disbands) }, rng)
      this.note(this.state.winners.length ? `Перемога: ${this.state.winners.join(', ')}` : 'ФОРМ виконано')
    }
    this.botsReactToResult(s, betrayals)
    this.sub = { orders: new Map(), betray: new Map(), retreats: new Map(), form: new Map() }
  }

  /** Після будь-якої зміни: якщо всі здали, рахуємо; фази без вводу (ПОФАРБУВАННЯ) проходимо самі */
  private afterChange(): void {
    if (this.started) {
      for (let i = 0; i < 12 && !this.state.winners.length; i++) {
        this.botsAct()
        const need = this.required()
        const done = this.submittedPowers()
        const ready = this.state.phase === 'paint' || need.every((pw) => done.includes(pw))
        // у фазі ХІД без жодної держави з гравцем ніхто не здасть накази, тож чекаємо на force
        const waiting = this.state.phase === 'move' && need.length === 0
        if (!ready || waiting) break
        this.resolveCurrent()
      }
    }
    this.broadcast()
  }

  // ---------- боти ----------

  /** Хост віддає державу боту (вручну). Людина, що її тримала, лишається без держави */
  setBot(power: PowerId, level: BotLevel = 'easy'): void {
    if (!this.opts.map.powers.includes(power)) throw new Error('Такої держави немає')
    createBot(level)
    for (const p of this.players.values()) if (p.power === power) p.power = null
    this.bots = new Map(this.bots).set(power, level)
    this.note(`За ${power} грає бот`)
    this.afterChange()
  }

  /** Бот полишає державу. До старту вона знову вільна, у грі лишається без гравця */
  removeBot(power: PowerId): void {
    this.bots = new Map([...this.bots].filter(([bp]) => bp !== power))
    this.afterChange()
  }

  /** Стан так, як його бачить держава: без чужих таємних союзів і пропозицій */
  private stateFor(power: PowerId | null): GameState {
    const s = this.state
    return {
      ...s,
      alliances: visibleAlliances(s, power ?? 'nobody'),
      proposals: s.proposals.filter((pr) => pr.from === power || pr.to === power)
    }
  }

  private nextSeed(): number {
    return Math.floor((this.opts.rng ?? Math.random)() * 4294967296)
  }

  private powerLabel(power: PowerId): string {
    const look = MAPS[this.opts.mapId ?? '']?.view.powers[power]
    return (this.opts.lang === 'en' ? look?.nameEn : undefined) ?? look?.name ?? power
  }

  /** Бот пише в чат готову фразу-реакцію: приватно людині чи всім. Боту боту не пишемо */
  private say(from: PowerId, to: PowerId | typeof CHAT_ALL, trigger: Trigger, other?: PowerId): void {
    if (to !== CHAT_ALL && ![...this.players.values()].some((p) => p.power === to)) return
    const n = this.botTalk.get(from) ?? 0
    if (n >= BOT_TALK_CAP) return
    this.botTalk.set(from, n + 1)
    const text = phraseFor(trigger, from, this.opts.lang ?? 'uk', createRng(this.nextSeed()), other ? this.powerLabel(other) : '')
    this.deliver({ id: ++this.chatSeq, from, to, at: this.now(), text })
  }

  /** Боти відповідають на пропозиції союзу й самі пропонують сусідам (не частіше одного разу за хід) */
  private botsDiplomacy(): void {
    if (!this.started || this.state.winners.length) return
    for (const [power, level] of this.bots) {
      if (this.state.eliminated.includes(power)) continue
      const actions = createBot(level).diplomacy({ map: this.opts.map, power, state: this.stateFor(power), seed: this.nextSeed() })
      for (const a of actions) {
        try {
          if (a.action === 'accept') {
            this.state = acceptAlliance(this.state, power, a.other)
            this.say(power, a.other, 'allyAccepted', a.other)
          } else if (a.action === 'decline') {
            this.state = declineAlliance(this.state, power, a.other)
            this.say(power, a.other, 'allyDeclined', a.other)
          } else if (this.proposedTurn.get(power) !== this.state.turn) {
            this.state = proposeAlliance(this.state, power, a.other)
            this.proposedTurn.set(power, this.state.turn)
          }
        } catch {
          // пропозиція вже втратила сенс (союз є, держава вибула): бот просто пропускає її
        }
      }
    }
  }

  /** Людина відповіла на пропозицію бота або розірвала союз із ним */
  private botReactsToAlly(me: PowerId, other: PowerId, action: Extract<ClientMsg, { t: 'ally' }>['action']): void {
    if (!this.bots.has(other)) return
    if (action === 'accept') this.say(other, me, 'allyAccepted', me)
    else if (action === 'decline') this.say(other, me, 'allyDeclined', me)
    else if (action === 'break') this.say(other, me, 'allyBroken', me)
  }

  /** Після розрахунку боти реагують: зрада, вибитий юніт, втрачені й захоплені центри, вибування, кінець гри */
  private botsReactToResult(prev: GameState, betrayals: [PowerId, PowerId][]): void {
    const next = this.state
    for (const [from, to] of betrayals) if (this.bots.has(to)) this.say(to, from, 'betrayed', from)
    for (const r of next.retreats) if (this.bots.has(r.unit.owner)) this.say(r.unit.owner, CHAT_ALL, 'unitDislodged')
    for (const [id, now] of Object.entries(next.owners)) {
      const before = prev.owners[id]
      if (before === now || !this.opts.map.provinces[id]?.supplyCenter) continue
      if (before && now && this.bots.has(before)) this.say(before, now, 'centreLost', now)
      if (before && now && this.bots.has(now)) this.say(now, before, 'centreTaken', before)
    }
    for (const p of next.eliminated) if (!prev.eliminated.includes(p) && this.bots.has(p)) this.say(p, CHAT_ALL, 'eliminated')
    if (next.winners.length && !prev.winners.length) for (const p of this.bots.keys()) this.say(p, CHAT_ALL, next.winners.includes(p) ? 'win' : 'lose')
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
      const out = createBot(level).decide({ map: this.opts.map, power, state: this.stateFor(power), seed })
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

  viewFor(p: Player): PlayerView {
    const power = p.power
    const phaseMap = this.sub
    const myForm = power ? (phaseMap.form.get(power) ?? null) : null
    return {
      you: p.id,
      mapId: this.opts.mapId ?? 'demo',
      yourPower: power,
      players: [...this.players.values()].map((x) => ({ id: x.id, name: x.name, power: x.power, connected: x.conn !== null })),
      started: this.started,
      bots: [...this.bots].map(([bp, level]) => ({ power: bp, level })),
      state: this.stateFor(power),
      submitted: this.submittedPowers(),
      myOrders: power ? (phaseMap.orders.get(power) ?? []) : [],
      myBetray: power ? (phaseMap.betray.get(power) ?? []) : [],
      myRetreats: power ? (phaseMap.retreats.get(power) ?? []) : [],
      myForm,
      log: this.log.slice(-30)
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
