import WebSocket from 'ws'
import type { Build, Clause, Order, PowerId, RetreatChoice } from '../core'
import type { Paper, PaperBody } from '../shared/press'
import type { Role } from '../shared/roles'
import { PROTOCOL_VERSION, RECONNECTING, parseMapPart, parsePapers, parseReplayPart, type ClientMsg, type ChatMessage, type HostMsg, type Invite, type PlayerView } from '../shared/protocol'
import { heartbeat } from './heartbeat'

export interface ClientEvents {
  onView?: (v: PlayerView) => void
  onChat?: (messages: ChatMessage[]) => void
  /** Надруковані газети (гра з ведучим) */
  onPapers?: (m: { papers: Paper[]; reset?: true; old?: true }) => void
  /** Шматок власної карти від хоста (форму вже перевірено) */
  onMapPart?: (part: Extract<HostMsg, { t: 'mapPart' }>) => void
  /** Шматок запису партії від хоста (форму вже перевірено) */
  onReplayPart?: (part: Extract<HostMsg, { t: 'replayPart' }>) => void
  onError?: (code: string, message: string) => void
  /** Зв'язок обірвався, клієнт пробує підключитися знову */
  onReconnecting?: () => void
  /** Гру покинуто: закрито вручну або всі спроби перепідключитися не вдалися */
  onClose?: () => void
}

/** Паузи між спробами перепідключення: разом близько двох хвилин, щоб хост через реле встиг повернутися */
const RECONNECT_MS = [1000, 2000, 5000, 10_000, 15_000, 30_000, 30_000]

/** Клієнт гри: підключається до хоста за кодом запрошення, надсилає накази, отримує вигляд гри */
export class GameClient {
  view: PlayerView | null = null
  token: string | null = null
  /** Приєднуватися глядачем (і при кожному перепідключенні) */
  spectate = false
  private ws: WebSocket | null = null
  private closed = false
  private retry: ReturnType<typeof setTimeout> | undefined

  constructor(private events: ClientEvents = {}, private reconnectMs: number[] = RECONNECT_MS) {}

  /**
   * Підключення. Помилка мережі перетворюється на зрозуміле повідомлення з порадою.
   * Після вдалого входу обрив не закриває гру: клієнт сам підключається знову зі своїм токеном.
   */
  connect(invite: Invite, name: string, timeoutMs = 8000): Promise<void> {
    this.closed = false
    return this.open(invite, name, timeoutMs, () => this.reconnect(invite, name, timeoutMs, 0))
  }

  private reconnect(invite: Invite, name: string, timeoutMs: number, attempt: number): void {
    if (this.closed) return
    const pause = this.reconnectMs[attempt]
    if (pause === undefined) {
      this.closed = true
      return this.events.onClose?.()
    }
    this.events.onReconnecting?.()
    this.retry = setTimeout(() => {
      this.open(invite, name, timeoutMs, () => this.reconnect(invite, name, timeoutMs, 0))
        .catch(() => this.reconnect(invite, name, timeoutMs, attempt + 1))
    }, pause)
  }

  /** Одне з'єднання. `onLost` викликається, якщо вже приєднане з'єднання обірвалося саме */
  private open(invite: Invite, name: string, timeoutMs: number, onLost: () => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(invite.relay ? `${invite.relay.url.replace(/\/$/, '')}/room/${invite.relay.room}` : `ws://${invite.host}:${invite.port}`, { handshakeTimeout: timeoutMs })
      this.ws = ws
      let joined = false
      const fail = (e: Error) => reject(new Error(connectAdvice(e, invite)))
      ws.once('error', (e) => {
        if (!joined) fail(e)
      })
      ws.on('open', () => heartbeat(ws))
      ws.on('open', () => this.send({ t: 'join', v: PROTOCOL_VERSION, maps: true, replay: true, led: true, name, password: invite.password, ...(this.token ? { token: this.token } : {}), ...(this.spectate ? { spectate: true } : {}) }))
      ws.on('message', (data) => {
        const msg = parseHostText(data.toString())
        if (!msg) return
        if (msg.t === 'welcome') {
          this.token = msg.token
          joined = true
          resolve()
        } else if (msg.t === 'view') {
          this.view = msg.view
          this.events.onView?.(msg.view)
        } else if (msg.t === 'chat') {
          this.events.onChat?.(msg.messages)
        } else if (msg.t === 'papers') {
          this.events.onPapers?.({ papers: msg.papers, ...(msg.reset ? { reset: true as const } : {}), ...(msg.old ? { old: true as const } : {}) })
        } else if (msg.t === 'mapPart') {
          this.events.onMapPart?.(msg)
        } else if (msg.t === 'replayPart') {
          this.events.onReplayPart?.(msg)
        } else {
          if (!joined) reject(new Error(msg.message))
          this.events.onError?.(msg.code, msg.message)
        }
      })
      ws.on('close', (code) => {
        if (!joined) return reject(new Error(code === 4001 ? 'Хост зараз не в мережі. Нехай запустить гру й спробуйте ще раз.' : code === 4002 ? 'У грі забагато підключень.' : 'З’єднання закрито до приєднання до гри.'))
        if (ws !== this.ws) return
        if (this.closed) return this.events.onClose?.()
        onLost()
      })
    })
  }

  private send(m: ClientMsg): void {
    // Поки триває перепідключення, сокет закритий або ще з'єднується: такий send кинув би виняток у main-процесі
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m))
    else this.events.onError?.('offline', RECONNECTING)
  }

  /** Попросити в хоста власну карту гри: відповідь іде шматками в `onMapPart` */
  getMap(): void {
    this.send({ t: 'getMap' })
  }
  /** Попросити в хоста запис партії (лише після кінця гри): відповідь іде шматками в `onReplayPart` */
  getReplay(): void {
    this.send({ t: 'getReplay' })
  }
  claim(power: PowerId, role?: Role): void {
    this.send({ t: 'claim', power, ...(role ? { role } : {}) })
  }
  /** Голос за нічию чи його відкликання */
  draw(vote: boolean): void {
    this.send({ t: 'draw', vote })
  }
  submitOrders(orders: Order[], betray: PowerId[] = []): void {
    this.send({ t: 'orders', orders, ...(betray.length ? { betray } : {}) })
  }
  submitRetreats(choices: RetreatChoice[]): void {
    this.send({ t: 'retreats', choices })
  }
  submitForm(builds: Build[], disbands: string[]): void {
    this.send({ t: 'form', builds, disbands })
  }
  setName(name: string): void {
    this.send({ t: 'setName', name })
  }
  rename(unit: string, name: string): void {
    this.send({ t: 'rename', unit, name })
  }
  ally(action: Extract<ClientMsg, { t: 'ally' }>['action'], other: PowerId): void {
    this.send({ t: 'ally', action, other })
  }

  treaty(action: Extract<ClientMsg, { t: 'treaty' }>['action'], other: PowerId, o: { clauses?: Clause[]; id?: number } = {}): void {
    this.send({ t: 'treaty', action, other, ...(o.clauses ? { clauses: o.clauses } : {}), ...(o.id !== undefined ? { id: o.id } : {}) })
  }

  help(bot: PowerId, unit: string, to?: string): void {
    this.send({ t: 'help', bot, unit, ...(to ? { to } : {}) })
  }
  chat(to: string, text: string): void {
    this.send({ t: 'chat', to, text })
  }
  /** Газета своєї держави; null забирає її */
  paper(o: PaperBody | null): void {
    this.send(o ? { t: 'paper', ...o } : { t: 'paper', withdraw: true })
  }
  /** Покинути гру: більше не перепідключатися */
  close(): void {
    this.closed = true
    clearTimeout(this.retry)
    this.ws?.close()
  }
}

/** Розбір кадру від хоста. Сміття (зламаний JSON чи невідомий тип) ігнорується, а не валить процес. */
export function parseHostText(text: string): HostMsg | null {
  let m: unknown
  try {
    m = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof m !== 'object' || m === null) return null
  const t = (m as { t?: unknown }).t
  if (t === 'mapPart') return parseMapPart(m)
  if (t === 'replayPart') return parseReplayPart(m)
  if (t === 'papers') return parsePapers(m)
  return t === 'welcome' || t === 'view' || t === 'chat' || t === 'error' ? (m as HostMsg) : null
}

/** Людське пояснення помилки підключення з порадою, що робити */
export function connectAdvice(e: Error, invite: Invite): string {
  if (invite.relay) return `Не вдалося з’єднатися з реле ${invite.relay.url}: ${e.message}. Перевірте інтернет і код запрошення.`
  const code = (e as NodeJS.ErrnoException).code
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || /timed? ?out|Opening handshake/i.test(e.message)) {
    return `Не вдалося з'єднатися з ${invite.host}:${invite.port}. Найчастіше хост не відкрив порт ${invite.port} на роутері. Хосту потрібно налаштувати проброс порту (port forwarding) TCP ${invite.port} на свій ПК і перевірити брандмауер Windows.`
  }
  if (code === 'ENOTFOUND') return `Адресу ${invite.host} не знайдено. Перевірте код запрошення.`
  return `Помилка з'єднання: ${e.message}`
}
