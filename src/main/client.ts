import WebSocket from 'ws'
import type { Build, Order, PowerId, RetreatChoice } from '../core'
import { PROTOCOL_VERSION, type ClientMsg, type ChatMessage, type HostMsg, type Invite, type PlayerView } from '../shared/protocol'

export interface ClientEvents {
  onView?: (v: PlayerView) => void
  onChat?: (messages: ChatMessage[]) => void
  onError?: (code: string, message: string) => void
  onClose?: () => void
}

/** Клієнт гри: підключається до хоста за кодом запрошення, надсилає накази, отримує вигляд гри */
export class GameClient {
  view: PlayerView | null = null
  token: string | null = null
  private ws: WebSocket | null = null

  constructor(private events: ClientEvents = {}) {}

  /** Підключення. Помилка мережі перетворюється на зрозуміле повідомлення з порадою. */
  connect(invite: Invite, name: string, timeoutMs = 8000): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(invite.relay ? `${invite.relay.url.replace(/\/$/, '')}/room/${invite.relay.room}` : `ws://${invite.host}:${invite.port}`, { handshakeTimeout: timeoutMs })
      this.ws = ws
      let joined = false
      const fail = (e: Error) => reject(new Error(connectAdvice(e, invite)))
      ws.once('error', (e) => {
        if (!joined) fail(e)
      })
      ws.on('open', () => this.send({ t: 'join', v: PROTOCOL_VERSION, name, password: invite.password, ...(this.token ? { token: this.token } : {}) }))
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
        } else {
          if (!joined) reject(new Error(msg.message))
          this.events.onError?.(msg.code, msg.message)
        }
      })
      ws.on('close', (code) => {
        if (!joined) reject(new Error(code === 4001 ? 'Хост зараз не в мережі. Нехай запустить гру й спробуйте ще раз.' : code === 4002 ? 'У грі забагато підключень.' : 'З’єднання закрито до приєднання до гри.'))
        this.events.onClose?.()
      })
    })
  }

  private send(m: ClientMsg): void {
    this.ws?.send(JSON.stringify(m))
  }

  claim(power: PowerId): void {
    this.send({ t: 'claim', power })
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

  help(bot: PowerId, unit: string, to?: string): void {
    this.send({ t: 'help', bot, unit, ...(to ? { to } : {}) })
  }
  chat(to: string, text: string): void {
    this.send({ t: 'chat', to, text })
  }
  close(): void {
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
