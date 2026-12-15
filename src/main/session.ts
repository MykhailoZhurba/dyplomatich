import { randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import type { BotLevel } from '../bot'
import type { AdminEdit, Build, GameMap, Order, Phase, PowerId, RetreatChoice } from '../core'
import type { AdminInfo, HostDebug, HostInfo, Result, SavedGameInfo } from '../shared/api'
import { findBanword } from '../shared/banwords'
import { DEFAULT_MAP_ID, isMapId, MAPS } from '../shared/maps'
import { decodeInvite, encodeInvite, isRelayUrl, isRoomId, type ChatMessage, type ClientMsg, type Invite, type PlayerView } from '../shared/protocol'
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
  /** Ім'я слота на диску, див. isSaveId */
  id: string
  /** Назва партії, яку дав хост */
  label?: string
  host: HostSave
  /** Нікнейм і токен самого хоста як гравця */
  name: string
  hostToken?: string
  relay?: { url: string; room: string; key: string }
  port?: number
  lang?: 'uk' | 'en'
  savedAt: number
}

export const MAX_LABEL = 60
/** Файл збереження, який хост імпортує, не більший за це */
export const SAVE_MAX_BYTES = 20 * 1024 * 1024

/** Ідентифікатор слота: з нього будується ім'я файлу, тож інших символів не допускаємо */
export const isSaveId = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(x)
const newSaveId = (): string => randomBytes(8).toString('base64url')

/** Назва партії: обрізані пробіли, до 60 символів, без заборонених слів. Порожня назва означає «без назви» (undefined) */
export function checkLabel(x: unknown): Result<{ label?: string }> {
  if (x === undefined || x === null) return { ok: true }
  if (typeof x !== 'string') return { ok: false, error: 'Некоректна назва' }
  const label = x.trim()
  if ([...label].length > MAX_LABEL) return { ok: false, error: 'Назва задовга' }
  if (label && findBanword(label)) return { ok: false, error: 'Така назва неприпустима' }
  return label ? { ok: true, label } : { ok: true }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** Перевіряє форму збереження з диска чи з імпортованого файлу. Недійсне дає null. */
export function parseSavedGame(raw: unknown): SavedGame | null {
  if (!isObj(raw) || !isSaveId(raw['id']) || !isObj(raw['host'])) return null
  const host = raw['host']
  if (host['v'] !== 1 || !isMapId(host['mapId']) || !isObj(host['state']) || typeof host['password'] !== 'string') return null
  if (!Array.isArray(host['players']) || !host['players'].every((p) => isObj(p) && typeof p['token'] === 'string' && typeof p['name'] === 'string' && typeof p['id'] === 'string')) return null
  if (typeof raw['savedAt'] !== 'number' || typeof raw['name'] !== 'string') return null
  const relay = raw['relay']
  if (relay !== undefined && !(isObj(relay) && isRelayUrl(relay['url']) && isRoomId(relay['room']) && typeof relay['key'] === 'string')) return null
  const port = raw['port']
  if (port !== undefined && !(typeof port === 'number' && Number.isInteger(port) && port >= 0 && port < 65536)) return null
  if (raw['hostToken'] !== undefined && typeof raw['hostToken'] !== 'string') return null
  const label = checkLabel(raw['label'])
  const game = raw as unknown as SavedGame
  return { ...game, label: label.ok ? label.label : undefined }
}

/** Де сесія тримає збережені партії (по слоту на гру) та токени гравця (код запрошення → токен) */
export interface SessionStore {
  listGames(): SavedGame[]
  loadGame(id: string): SavedGame | null
  saveGame(g: SavedGame): void
  deleteGame(id: string): void
  token(invite: string): string | undefined
  setToken(invite: string, token: string): void
}

/** Сховище в пам'яті: для тестів і коли диск недоступний */
export function memoryStore(): SessionStore {
  const games = new Map<string, SavedGame>()
  const tokens = new Map<string, string>()
  return {
    listGames: () => [...games.values()],
    loadGame: (id) => games.get(id) ?? null,
    saveGame: (g) => void games.set(g.id, g),
    deleteGame: (id) => void games.delete(id),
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

  /** Що показати в лобі про збережені партії, від новішої */
  savedGames(): SavedGameInfo[] {
    return this.store
      .listGames()
      .sort((a, b) => b.savedAt - a.savedAt)
      .map((g) => ({
        id: g.id,
        label: g.label,
        mapId: g.host.mapId,
        turn: g.host.state.turn,
        phase: g.host.state.phase,
        savedAt: g.savedAt,
        over: g.host.state.winners.length > 0,
        relay: !!g.relay,
        seats: [
          ...g.host.players.flatMap((p) => (p.power ? [{ power: p.power, player: p.name }] : [])),
          ...g.host.bots.map(([power, bot]) => ({ power, bot }))
        ]
      }))
  }

  /** Продовжити збережену партію: той самий код запрошення (реле й пароль), гравці повертаються за токенами */
  async resumeGame(o: { name: string; id: string }): Promise<Result<HostInfo>> {
    const g = isSaveId(o.id) ? this.store.loadGame(o.id) : null
    if (!g) return { ok: false, error: 'Збереження не знайдено' }
    return this.hostGame({ name: o.name, password: g.host.password, port: g.port, mapId: g.host.mapId, relay: g.relay?.url, lang: g.lang }, g)
  }

  /** Видалити збереження. Партію, що йде зараз, не чіпаємо: автозбереження створило б слот знову */
  deleteSave(id: string): Result {
    if (!isSaveId(id) || !this.store.loadGame(id)) return { ok: false, error: 'Збереження не знайдено' }
    if (this.saveMeta?.id === id) return { ok: false, error: 'Ця гра зараз іде' }
    this.store.deleteGame(id)
    return { ok: true }
  }

  /** Назва партії (порожня прибирає її). Для гри, що йде, змінюється й те, що пише автозбереження */
  renameSave(id: string, label: unknown): Result {
    const g = isSaveId(id) ? this.store.loadGame(id) : null
    if (!g) return { ok: false, error: 'Збереження не знайдено' }
    const c = checkLabel(label)
    if (!c.ok) return c
    this.store.saveGame({ ...g, label: c.label })
    if (this.saveMeta?.id === id) this.saveMeta = { ...this.saveMeta, label: c.label }
    return { ok: true }
  }

  /** Текст файлу збереження для експорту (з паролем і токенами, тож лише для хоста) */
  exportSave(id: string): string | null {
    const g = isSaveId(id) ? this.store.loadGame(id) : null
    return g ? JSON.stringify(g) : null
  }

  /** Додати збереження з файлу під новим id, щоб воно не затерло наявне */
  importSave(text: string): Result<{ id: string }> {
    if (Buffer.byteLength(text) > SAVE_MAX_BYTES) return { ok: false, error: 'Файл завеликий (понад 20 МБ)' }
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      return { ok: false, error: 'Файл не схожий на збереження Diplomatych' }
    }
    const g = isObj(raw) ? parseSavedGame({ ...raw, id: newSaveId() }) : null
    if (!g) return { ok: false, error: 'Файл не схожий на збереження Diplomatych' }
    this.store.saveGame(g)
    return { ok: true, id: g.id }
  }

  async hostGame(o: { name: string; password?: string; port?: number; mapId?: string; relay?: string; lang?: 'uk' | 'en'; label?: string }, resume?: SavedGame): Promise<Result<HostInfo>> {
    await this.leave()
    const password = o.password || randomBytes(4).toString('hex')
    const port = o.port ?? DEFAULT_PORT
    const mapId = isMapId(o.mapId) ? o.mapId : DEFAULT_MAP_ID
    const checked = checkLabel(o.label)
    if (!checked.ok) return checked
    const slot = { id: resume?.id ?? newSaveId(), label: resume ? resume.label : checked.label }
    if (o.relay) return this.hostViaRelay(o.name, password, o.relay, mapId, slot, o.lang, resume)
    try {
      this.host = this.newHost({ mapId, password, lang: o.lang }, resume?.host)
      this.srv = await listen(this.host, port)
      this.saveMeta = { ...slot, name: o.name, port: this.srv.port, lang: o.lang, hostToken: resume?.hostToken }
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
  private async hostViaRelay(name: string, password: string, relayUrl: string, mapId: string, slot: { id: string; label?: string }, lang?: 'uk' | 'en', resume?: SavedGame): Promise<Result<HostInfo>> {
    if (!isRelayUrl(relayUrl)) return { ok: false, error: 'Адреса реле має виглядати як wss://назва.workers.dev' }
    try {
      this.host = this.newHost({ mapId, password, lang }, resume?.host)
      // Та сама кімната й ключ, що й до збереження: код запрошення не змінюється
      const room = resume?.relay?.room ?? randomBytes(9).toString('base64url')
      const key = resume?.relay?.key ?? randomBytes(24).toString('base64url')
      this.relay = await connectRelay(this.host, relayUrl, room, key)
      this.saveMeta = { ...slot, name, lang, relay: { url: relayUrl, room, key }, hostToken: resume?.hostToken }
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

  /** Лише хост: знімок для звіту про помилку */
  debugSnapshot(): HostDebug | null {
    return this.host?.debugSnapshot() ?? null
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
