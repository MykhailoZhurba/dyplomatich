import { randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import type { BotLevel } from '../bot'
import type { AdminEdit, Build, GameMap, Order, Phase, PowerId, RetreatChoice } from '../core'
import type { AdminInfo, HostInfo, Result, SavedGameInfo } from '../shared/api'
import { DEFAULT_MAP_ID, isMapId, MAPS } from '../shared/maps'
import { decodeInvite, encodeInvite, isRelayUrl, type ChatMessage, type ClientMsg, type Invite, type PlayerView } from '../shared/protocol'
import { GameClient } from './client'
import { GameHost, type HostSave } from './host'
import { connectRelay, type RelayLink } from './relayHost'
import { openPort, type PortResult } from './upnp'
import { listen, type Listening } from './wsHost'

export const DEFAULT_PORT = 38250

type Emit = (channel: 'net:view' | 'net:error' | 'net:chat', payload: PlayerView | null | string | ChatMessage[]) => void

interface Iface {
  family: string | number
  internal: boolean
  address: string
}

const VPN_NAME = /vpn|radmin|nord|wireguard|tap|tun|zerotier|hamachi|virtual|vmware|vbox|hyper-v|vethernet|wsl|docker|loopback/i

/** Ранг адреси: домашні мережі 192.168.x найкращі, далі 10.x, далі 172.16–31.x; інше (VPN, 26.x тощо) не береться */
const rank = (a: string): number => {
  if (a.startsWith('192.168.')) return 0
  if (a.startsWith('10.')) return 1
  const m = /^172\.(\d+)\./.exec(a)
  return m && Number(m[1]) >= 16 && Number(m[1]) <= 31 ? 2 : 9
}

/** Адреса цього ПК у локальній мережі: пропускає VPN-адаптери й нелокальні діапазони */
export function pickLanIp(ifaces: Record<string, Iface[] | undefined>): string {
  const all = Object.entries(ifaces).flatMap(([name, list]) =>
    (list ?? []).filter((i) => (i.family === 'IPv4' || i.family === 4) && !i.internal).map((i) => ({ name, address: i.address }))
  )
  const best = all
    .filter((x) => !VPN_NAME.test(x.name))
    .sort((a, b) => rank(a.address) - rank(b.address))
    .find((x) => rank(x.address) < 9)
  return best?.address ?? all.find((x) => rank(x.address) < 9)?.address ?? '127.0.0.1'
}

const lanIp = (): string => pickLanIp(networkInterfaces())

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/

/** Публічна адреса через зовнішній сервіс (нічого про гру чи гравця не передаємо). Недоступний сервіс дає undefined. */
export async function fetchPublicIp(url = 'https://api.ipify.org'): Promise<string | undefined> {
  try {
    const text = (await (await fetch(url, { signal: AbortSignal.timeout(3000) })).text()).trim()
    return IPV4.test(text) ? text : undefined
  } catch {
    return undefined
  }
}

/** Партія хоста на диску: стан гри й те, що треба, щоб гравці повернулися за тим самим кодом */
export interface SavedGame {
  host: HostSave
  /** Нікнейм і токен самого хоста як гравця */
  name: string
  hostToken?: string
  relay?: { url: string; room: string; key: string }
  port?: number
  lang?: 'uk' | 'en'
  savedAt: number
}

/** Де сесія тримає збережену партію та токени гравця (код запрошення → токен) */
export interface SessionStore {
  loadGame(): SavedGame | null
  saveGame(g: SavedGame): void
  token(invite: string): string | undefined
  setToken(invite: string, token: string): void
}

/** Сховище в пам'яті: для тестів і коли диск недоступний */
export function memoryStore(): SessionStore {
  let game: SavedGame | null = null
  const tokens = new Map<string, string>()
  return {
    loadGame: () => game,
    saveGame: (g) => { game = g },
    token: (code) => tokens.get(code),
    setToken: (code, token) => void tokens.set(code, token)
  }
}

/** Одна мережева сесія застосунку: або хост (сервер + свій клієнт), або лише клієнт */
export class NetSession {
  private host: GameHost | null = null
  private srv: Listening | null = null
  private release: (() => Promise<void>) | undefined
  private client: GameClient | null = null
  private relay: RelayLink | null = null
  /** Що дописати до збереження: як хост підключений і хто він як гравець */
  private saveMeta: Omit<SavedGame, 'host' | 'savedAt'> | null = null

  constructor(
    private emit: Emit,
    private map?: GameMap,
    private open: (port: number) => Promise<PortResult> = openPort,
    private lookupIp: () => Promise<string | undefined> = fetchPublicIp,
    private store: SessionStore = memoryStore()
  ) {}

  private newClient(): GameClient {
    return new GameClient({
      onView: (v) => this.emit('net:view', v),
      onChat: (m) => this.emit('net:chat', m),
      onError: (_code, message) => this.emit('net:error', message),
      onReconnecting: () => this.emit('net:error', 'Зв’язок із грою втрачено, перепідключаюся…'),
      onClose: () => this.emit('net:view', null)
    })
  }

  /** Підключити свій клієнт за кодом, із токеном, якщо цей гравець уже бував у цій грі */
  private async connectClient(invite: Invite, code: string, name: string, token?: string): Promise<GameClient> {
    const client = this.newClient()
    this.client = client
    client.token = token ?? this.store.token(code) ?? null
    await client.connect(invite, name)
    if (client.token) this.store.setToken(code, client.token)
    return client
  }

  private newHost(opts: { mapId: string; password: string; lang?: 'uk' | 'en' }, save?: HostSave): GameHost {
    const onChange = (h: GameHost) => this.persist(h)
    const map = this.map ?? MAPS[opts.mapId]!.map
    return save ? GameHost.restore(save, { map, lang: opts.lang, onChange }) : new GameHost({ map, ...opts, onChange })
  }

  /** Автозбереження: лише розпочата гра, щоб порожнє лобі не затирало попередню партію */
  private persist(h: GameHost): void {
    if (!h.started || !this.saveMeta || h !== this.host) return
    this.store.saveGame({ ...this.saveMeta, hostToken: this.client?.token ?? this.saveMeta.hostToken, host: h.snapshot(), savedAt: Date.now() })
  }

  /** Що показати в лобі про збережену партію */
  savedGame(): SavedGameInfo | null {
    const g = this.store.loadGame()
    if (!g || g.host.v !== 1 || !isMapId(g.host.mapId)) return null
    return { mapId: g.host.mapId, turn: g.host.state.turn, savedAt: g.savedAt, over: g.host.state.winners.length > 0 }
  }

  /** Продовжити збережену партію: той самий код запрошення (реле й пароль), гравці повертаються за токенами */
  async resumeGame(o: { name: string }): Promise<Result<HostInfo>> {
    const g = this.store.loadGame()
    if (!g || g.host.v !== 1 || !isMapId(g.host.mapId)) return { ok: false, error: 'Збереженої гри немає' }
    return this.hostGame({ name: o.name, password: g.host.password, port: g.port, mapId: g.host.mapId, relay: g.relay?.url, lang: g.lang }, g)
  }

  async hostGame(o: { name: string; password?: string; port?: number; mapId?: string; relay?: string; lang?: 'uk' | 'en' }, resume?: SavedGame): Promise<Result<HostInfo>> {
    await this.leave()
    const password = o.password || randomBytes(4).toString('hex')
    const port = o.port ?? DEFAULT_PORT
    const mapId = isMapId(o.mapId) ? o.mapId : DEFAULT_MAP_ID
    if (o.relay) return this.hostViaRelay(o.name, password, o.relay, mapId, o.lang, resume)
    try {
      this.host = this.newHost({ mapId, password, lang: o.lang }, resume?.host)
      this.srv = await listen(this.host, port)
      this.saveMeta = { name: o.name, port: this.srv.port, lang: o.lang, hostToken: resume?.hostToken }
      const up = await this.open(this.srv.port)
      this.release = up.release
      const found = up.publicIp ?? (await this.lookupIp())
      const invite = encodeInvite({ host: found ?? lanIp(), port: this.srv.port, password })
      await this.connectClient({ host: '127.0.0.1', port: this.srv.port, password }, invite, o.name, resume?.hostToken)
      this.persist(this.host)
      return {
        ok: true,
        invite,
        upnp: up.ok,
        advice: up.ok
          ? undefined
          : found
            ? `Порт не відкрито автоматично. У коді вказано вашу публічну адресу ${found}, тож відкрийте на роутері проброс порту TCP ${this.srv.port} на цей ПК і дозвольте програму в брандмауері Windows.`
            : `${up.advice ?? ''} Публічну адресу визначити не вдалося, тож код працює лише в локальній мережі (${lanIp()}).`.trim()
      }
    } catch (e) {
      await this.leave()
      return { ok: false, error: `Не вдалося створити гру: ${(e as Error).message}` }
    }
  }

  /** Гра через реле: ні UPnP, ні проброс портів не потрібні, хост і гравці лише підключаються назовні */
  private async hostViaRelay(name: string, password: string, relayUrl: string, mapId: string, lang?: 'uk' | 'en', resume?: SavedGame): Promise<Result<HostInfo>> {
    if (!isRelayUrl(relayUrl)) return { ok: false, error: 'Адреса реле має виглядати як wss://назва.workers.dev' }
    try {
      this.host = this.newHost({ mapId, password, lang }, resume?.host)
      // Та сама кімната й ключ, що й до збереження: код запрошення не змінюється
      const room = resume?.relay?.room ?? randomBytes(9).toString('base64url')
      const key = resume?.relay?.key ?? randomBytes(24).toString('base64url')
      this.relay = await connectRelay(this.host, relayUrl, room, key)
      this.saveMeta = { name, lang, relay: { url: relayUrl, room, key }, hostToken: resume?.hostToken }
      const invite = { host: '', port: 0, password, relay: { url: relayUrl, room } }
      const code = encodeInvite(invite)
      await this.connectClient(invite, code, name, resume?.hostToken)
      this.persist(this.host)
      return { ok: true, invite: code, upnp: false }
    } catch (e) {
      await this.leave()
      return { ok: false, error: `Не вдалося створити гру: ${(e as Error).message}` }
    }
  }

  async join(o: { invite: string; name: string }): Promise<Result> {
    await this.leave()
    const invite = decodeInvite(o.invite)
    if (!invite) return { ok: false, error: 'Некоректний код запрошення. Він починається з DYP1- або DYP2-.' }
    try {
      await this.connectClient(invite, o.invite.trim(), o.name)
      return { ok: true }
    } catch (e) {
      this.client?.close()
      this.client = null
      return { ok: false, error: (e as Error).message }
    }
  }

  claim(power: PowerId): void {
    this.client?.claim(power)
  }
  /** Лише хост: розпочати гру */
  start(): void {
    this.host?.start()
  }
  /** Лише хост: порахувати поточну фазу, не чекаючи інших */
  force(): void {
    this.host?.forceResolve()
  }
  /** Лише хост: віддати державу боту. Помилку (напр. рівень ще не готовий) показуємо як будь-яку іншу */
  addBot(power: PowerId, level: BotLevel): void {
    try {
      this.host?.setBot(power, level)
    } catch (e) {
      this.emit('net:error', (e as Error).message)
    }
  }
  removeBot(power: PowerId): void {
    this.host?.removeBot(power)
  }
  orders(orders: Order[], betray: PowerId[]): void {
    this.client?.submitOrders(orders, betray)
  }
  retreats(choices: RetreatChoice[]): void {
    this.client?.submitRetreats(choices)
  }
  form(builds: Build[], disbands: string[]): void {
    this.client?.submitForm(builds, disbands)
  }
  setName(name: string): void {
    this.client?.setName(name)
  }
  rename(unit: string, name: string): void {
    this.client?.rename(unit, name)
  }
  ally(action: Extract<ClientMsg, { t: 'ally' }>['action'], other: PowerId): void {
    this.client?.ally(action, other)
  }

  help(bot: PowerId, unit: string, to?: string): void {
    this.client?.help(bot, unit, to)
  }

  chat(to: string, text: string): void {
    this.client?.chat(to, text)
  }
  /** Лише хост: усі приватні розмови для адмін-панелі */
  adminChats(): ChatMessage[] {
    return this.host?.adminChats() ?? []
  }

  /** Лише хост: накази всіх, повні союзи й точки відкату */
  adminInfo(): AdminInfo | null {
    return this.host?.adminOrders() ?? null
  }

  /** Лише хост: правка стану. Помилку правила повертаємо як результат, а не кидаємо */
  adminEdit(edit: AdminEdit): Result {
    return this.hostCall((h) => h.adminEdit(edit))
  }

  /** Лише хост: відкат до початку фази */
  rollback(turn: number, phase: Phase): Result {
    return this.hostCall((h) => h.rollback(turn, phase))
  }

  private hostCall(fn: (h: GameHost) => void): Result {
    if (!this.host) return { ok: false, error: 'Це може лише хост гри' }
    try {
      fn(this.host)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
  }

  async leave(): Promise<void> {
    this.client?.close()
    this.client = null
    await this.relay?.close()
    this.relay = null
    await this.release?.().catch(() => undefined)
    this.release = undefined
    await this.srv?.close()
    this.srv = null
    this.host = null
    this.saveMeta = null
  }
}
