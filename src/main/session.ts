import { randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import type { BotLevel } from '../bot'
import type { Build, GameMap, Order, PowerId, RetreatChoice } from '../core'
import type { HostInfo, Result } from '../shared/api'
import { DEFAULT_MAP_ID, isMapId, MAPS } from '../shared/maps'
import { decodeInvite, encodeInvite, isRelayUrl, type ChatMessage, type ClientMsg, type PlayerView } from '../shared/protocol'
import { GameClient } from './client'
import { GameHost } from './host'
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

/** Одна мережева сесія застосунку: або хост (сервер + свій клієнт), або лише клієнт */
export class NetSession {
  private host: GameHost | null = null
  private srv: Listening | null = null
  private release: (() => Promise<void>) | undefined
  private client: GameClient | null = null
  private relay: RelayLink | null = null

  constructor(
    private emit: Emit,
    private map?: GameMap,
    private open: (port: number) => Promise<PortResult> = openPort,
    private lookupIp: () => Promise<string | undefined> = fetchPublicIp
  ) {}

  private newClient(): GameClient {
    return new GameClient({
      onView: (v) => this.emit('net:view', v),
      onChat: (m) => this.emit('net:chat', m),
      onError: (_code, message) => this.emit('net:error', message),
      onClose: () => this.emit('net:view', null)
    })
  }

  async hostGame(o: { name: string; password?: string; port?: number; mapId?: string; relay?: string; lang?: 'uk' | 'en' }): Promise<Result<HostInfo>> {
    await this.leave()
    const password = o.password || randomBytes(4).toString('hex')
    const port = o.port ?? DEFAULT_PORT
    if (o.relay) return this.hostViaRelay(o.name, password, o.relay, isMapId(o.mapId) ? o.mapId : DEFAULT_MAP_ID, o.lang)
    try {
      const mapId = isMapId(o.mapId) ? o.mapId : DEFAULT_MAP_ID
      this.host = new GameHost({ map: this.map ?? MAPS[mapId]!.map, mapId, password, lang: o.lang })
      this.srv = await listen(this.host, port)
      const up = await this.open(this.srv.port)
      this.release = up.release
      const found = up.publicIp ?? (await this.lookupIp())
      const invite = encodeInvite({ host: found ?? lanIp(), port: this.srv.port, password })
      this.client = this.newClient()
      await this.client.connect({ host: '127.0.0.1', port: this.srv.port, password }, o.name)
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
  private async hostViaRelay(name: string, password: string, relayUrl: string, mapId: string, lang?: 'uk' | 'en'): Promise<Result<HostInfo>> {
    if (!isRelayUrl(relayUrl)) return { ok: false, error: 'Адреса реле має виглядати як wss://назва.workers.dev' }
    try {
      this.host = new GameHost({ map: this.map ?? MAPS[mapId]!.map, mapId, password, lang })
      const room = randomBytes(9).toString('base64url')
      this.relay = await connectRelay(this.host, relayUrl, room, randomBytes(24).toString('base64url'))
      const invite = { host: '', port: 0, password, relay: { url: relayUrl, room } }
      this.client = this.newClient()
      await this.client.connect(invite, name)
      return { ok: true, invite: encodeInvite(invite), upnp: false }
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
      this.client = this.newClient()
      await this.client.connect(invite, o.name)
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
  }
}
