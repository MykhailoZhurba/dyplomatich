import { randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { BOT_LEVELS, type BotLevel } from '../bot'
import { buildMap, isGameState, parseFrames, type ReplayFrame, type AdminEdit, type Build, type Clause, type GameMap, type MapDef, type Order, Phase, PowerId, RetreatChoice } from '../core'
import type { AdminInfo, HostDebug, HostInfo, NetMap, Result, SavedGameInfo } from '../shared/api'
import { isCustomMapId } from '../shared/customMap'
import { checkPlayable, checkTitle, MAP_LIMITS, parseMapBundle } from '../shared/mapCheck'
import { crewOf, type Role } from '../shared/roles'
import { findBanword } from '../shared/banwords'
import type { Paper, PaperBody, Verdict } from '../shared/press'
import type { GameRecord } from '../shared/stats'
import { DEFAULT_MAP_ID, isMapId, MAPS, type MapView } from '../shared/maps'
import { decodeInvite, encodeInvite, isRelayUrl, isRoomId, RECONNECTING, type ChatMessage, type ClientMsg, type Invite, type PlayerView } from '../shared/protocol'
import { GameClient } from './client'
import { GameHost, type HostSave } from './host'
import { customMapId } from './mapHash'
import type { MapLibrary } from './mapLibrary'
import { bundleFor, CORRUPT_MAP, CORRUPT_REPLAY, MAP_TIMEOUT_MS, MapAssembler, REPLAY_LATE, ReplayAssembler, type MapCache } from './mapSync'
import { connectRelay, type RelayLink } from './relayHost'
import { openPort, type PortResult } from './upnp'
import { listen, type Listening } from './wsHost'

const DEFAULT_PORT = 38250
/** Автозбереження не частіше за цей інтервал */
const SAVE_INTERVAL_MS = 1000

/** `net:replay`: кадри запису партії, null означає, що отримати запис не вдалося */
type Emit = (channel: 'net:view' | 'net:error' | 'net:chat' | 'net:map' | 'net:replay' | 'net:papers', payload: PlayerView | null | string | ChatMessage[] | NetMap | ReplayFrame[] | { papers: Paper[]; reset?: true; old?: true }) => void

/** Звідки сесія бере власні карти: бібліотека гравця й кеш карт, отриманих від хоста */
export interface SessionMaps {
  library?: MapLibrary
  cache?: MapCache
}

/** Карта гри, яку хостить ця сесія: рушійна карта, вигляд і (для власної) дані для збереження й передачі */
interface HostMap {
  map: GameMap
  view: MapView
  customMap?: { title: string; map: MapDef; view: MapView }
  mapBundle?: { id: string; gz: Buffer }
}

const MAP_LATE = 'Не вдалося завантажити карту від хоста'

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

const MAX_LABEL = 60
/** Файл збереження, який хост імпортує, не більший за це */
export const SAVE_MAX_BYTES = 20 * 1024 * 1024

/** Ідентифікатор слота: з нього будується ім'я файлу, тож інших символів не допускаємо */
export const isSaveId = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(x)
const newSaveId = (): string => randomBytes(8).toString('base64url')

/** Стабільний ключ партії для приватних міток гравця: хост має слот збереження, гравець кімнату реле чи адресу хоста */
export const hostGameKey = (saveId: string): string => `h:${saveId}`
export const inviteGameKey = (i: Invite): string => (i.relay ? `r:${i.relay.room}` : `d:${i.host}:${i.port}`)

/** Назва партії: обрізані пробіли, до 60 символів, без заборонених слів. Порожня назва означає «без назви» (undefined) */
function checkLabel(x: unknown): Result<{ label?: string }> {
  if (x === undefined || x === null) return { ok: true }
  if (typeof x !== 'string') return { ok: false, error: 'Некоректна назва' }
  const label = x.trim()
  if ([...label].length > MAX_LABEL) return { ok: false, error: 'Назва задовга' }
  if (label && findBanword(label)) return { ok: false, error: 'Така назва неприпустима' }
  return label ? { ok: true, label } : { ok: true }
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

const isStr = (x: unknown): x is string => typeof x === 'string'
const isSavedPlayer = (p: unknown): boolean => isObj(p) && isStr(p['token']) && isStr(p['name']) && isStr(p['id']) && (p['power'] === null || p['power'] === undefined || isStr(p['power']))
const isSavedBot = (b: unknown): boolean => Array.isArray(b) && isStr(b[0]) && (BOT_LEVELS as readonly unknown[]).includes(b[1])
const isSavedChat = (m: unknown): boolean => isObj(m) && Number.isInteger(m['id']) && typeof m['at'] === 'number' && isStr(m['from']) && isStr(m['to']) && isStr(m['text'])

/** Перевіряє форму збереження з диска чи з імпортованого файлу. Недійсне дає null. */
export function parseSavedGame(raw: unknown): SavedGame | null {
  if (!isObj(raw) || !isSaveId(raw['id']) || !isObj(raw['host'])) return null
  const host = raw['host']
  const customMap = parseSavedMap(host['mapId'], host['customMap'])
  if (host['v'] !== 1 || !customMap || !isGameState(host['state']) || typeof host['password'] !== 'string') return null
  const list = (x: unknown, ok: (e: unknown) => boolean) => Array.isArray(x) && x.every(ok)
  if (!list(host['players'], isSavedPlayer) || !list(host['bots'], isSavedBot) || !list(host['log'], isStr) || !list(host['chatLog'], isSavedChat) || !parseFrames(host['frames'])) return null
  if (typeof raw['savedAt'] !== 'number' || typeof raw['name'] !== 'string') return null
  const relay = raw['relay']
  if (relay !== undefined && !(isObj(relay) && isRelayUrl(relay['url']) && isRoomId(relay['room']) && typeof relay['key'] === 'string')) return null
  const port = raw['port']
  if (port !== undefined && !(typeof port === 'number' && Number.isInteger(port) && port >= 0 && port < 65536)) return null
  if (raw['hostToken'] !== undefined && typeof raw['hostToken'] !== 'string') return null
  const label = checkLabel(raw['label'])
  const game = raw as unknown as SavedGame
  const { deadline: rawDeadline, led, ...hostRest } = game.host
  const deadline = validDeadline(rawDeadline)
  // Зіпсована точка відкату гри не псує: просто відкотити до неї не можна
  const checkpoints = Array.isArray(hostRest.checkpoints) ? hostRest.checkpoints.filter((s) => isGameState(s)) : []
  return { ...game, host: { ...hostRest, checkpoints, ...(led === true ? { led: true as const } : {}), ...(deadline ? { deadline } : {}), ...(customMap.custom ? { customMap: customMap.custom } : {}) }, label: label.ok ? label.label : undefined }
}

/** Дедлайн зі збереження: зіпсований просто відкидаємо, гра від цього не псується */
function validDeadline(raw: unknown): HostSave['deadline'] | null {
  if (!isObj(raw) || typeof raw['at'] !== 'number' || !Number.isFinite(raw['at']) || typeof raw['auto'] !== 'boolean') return null
  const repeat = raw['repeatMs']
  if (repeat === undefined) return { at: raw['at'], auto: raw['auto'] }
  return typeof repeat === 'number' && Number.isFinite(repeat) && repeat > 0 ? { at: raw['at'], auto: raw['auto'], repeatMs: repeat } : null
}

/** Карта збереження: вбудований id (без `customMap`) або `c-` id з картою, що проходить перевірку й має той самий хеш. Інакше null */
function parseSavedMap(mapId: unknown, raw: unknown): { custom?: NonNullable<HostSave['customMap']> } | null {
  if (isMapId(mapId)) return raw === undefined ? {} : null
  if (!isCustomMapId(mapId) || !isObj(raw)) return null
  const parsed = parseMapBundle({ map: raw['map'], view: raw['view'] })
  const title = typeof raw['title'] === 'string' && raw['title'].length <= MAP_LIMITS.title ? checkTitle(raw['title']) : null
  if (!parsed.ok || !title?.ok) return null
  const { map, view } = parsed.bundle
  if (customMapId({ map, view }) !== mapId || checkPlayable(map, view).length > 0) return null
  return { custom: { title: title.title ?? map.id, map, view } }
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
  private pendingSave: GameHost | null = null
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  /** Хід і фаза останнього запису та його час: за ними вирішуємо, чи писати одразу */
  private savedKey = ''
  private savedAt = 0
  private urgentSave = false
  /** Партія й результат, що вже пішли в статистику */
  private endKey = ''
  /** Власна карта гри, яку хостимо (її не треба просити в мережі) */
  private hostCustom: { id: string; title: string; map: MapDef; view: MapView } | null = null
  /** Карта, яку вже віддали renderer, і карта, яку ще збираємо від хоста */
  private mapSent = ''
  private replayWait: { asm: ReplayAssembler; timer: ReturnType<typeof setTimeout> } | null = null
  private mapWait: { id: string; asm: MapAssembler; timer: ReturnType<typeof setTimeout> } | null = null

  constructor(
    private emit: Emit,
    private map?: GameMap,
    private open: (port: number) => Promise<PortResult> = openPort,
    private lookupIp: () => Promise<string | undefined> = fetchPublicIp,
    private store: SessionStore = memoryStore(),
    private maps: SessionMaps = {},
    /** Партію завершено: сюди йде запис для статистики (на диск пише main) */
    private onGameEnd?: (rec: GameRecord) => void
  ) {}

  private newClient(): GameClient {
    return new GameClient({
      onView: (v) => {
        this.emit('net:view', v)
        if (isCustomMapId(v.mapId)) this.ensureMap(v.mapId)
      },
      onMapPart: (p) => this.onMapPart(p),
      onReplayPart: (p) => this.onReplayPart(p),
      onChat: (m) => this.emit('net:chat', m),
      onPapers: (m) => this.emit('net:papers', m),
      onError: (_code, message) => this.emit('net:error', message),
      onReconnecting: () => this.emit('net:error', RECONNECTING),
      onClose: () => this.emit('net:view', null)
    })
  }

  /** Підключити свій клієнт за кодом, із токеном, якщо цей гравець уже бував у цій грі */
  private async connectClient(invite: Invite, code: string, name: string, token?: string, spectate = false): Promise<GameClient> {
    const client = this.newClient()
    client.spectate = spectate
    this.client = client
    client.token = token ?? this.store.token(code) ?? null
    await client.connect(invite, name)
    if (client.token) this.store.setToken(code, client.token)
    return client
  }

  /** Карта для хоста: зі збереження (його власна карта), з бібліотеки чи вбудована. null, якщо карти немає */
  private hostMap(mapId: string, save?: HostSave): HostMap | null {
    const lib = !save?.customMap && isCustomMapId(mapId) ? this.maps.library?.get(mapId) : null
    const custom = save?.customMap ?? (lib ? { title: lib.title, map: lib.map, view: lib.view } : null)
    if (custom) return { map: this.map ?? buildMap(custom.map), view: custom.view, customMap: custom, mapBundle: bundleFor(mapId, custom.map, custom.view) }
    const pack = MAPS[mapId]
    return pack ? { map: this.map ?? pack.map, view: pack.view } : null
  }

  private newHost(opts: { mapId: string; password: string; lang?: 'uk' | 'en'; led?: true }, hm: HostMap, save?: HostSave): GameHost {
    const onChange = (h: GameHost) => this.persist(h)
    this.hostCustom = hm.customMap ? { id: opts.mapId, ...hm.customMap } : null
    const { map, view, mapBundle } = hm
    return save ? GameHost.restore(save, { map, view, mapBundle, lang: opts.lang, onChange }) : new GameHost({ map, view, mapBundle, customMap: hm.customMap, ...opts, onChange })
  }

  /** Власна карта гри, що вже відкрилась: віддаємо renderer із хоста, кешу чи бібліотеки, інакше просимо в хоста шматками */
  private ensureMap(id: string): void {
    if (this.mapSent === id || this.mapWait?.id === id) return
    const own = this.hostCustom?.id === id ? this.hostCustom : null
    const local = own ?? this.maps.cache?.get(id) ?? this.maps.library?.get(id)
    if (local) return this.deliverMap(id, local.map, local.view, 'title' in local ? local.title : undefined)
    const timer = setTimeout(() => this.mapFailed(MAP_LATE), MAP_TIMEOUT_MS)
    this.mapWait = { id, asm: new MapAssembler(id), timer }
    this.client?.getMap()
  }

  private deliverMap(id: string, map: MapDef, view: MapView, title?: string): void {
    this.mapSent = id
    this.emit('net:map', { id, title: title ?? map.id, map, view })
  }

  private onMapPart(part: unknown): void {
    const w = this.mapWait
    if (!w) return
    try {
      const b = w.asm.add(part)
      if (!b) return
      clearTimeout(w.timer)
      this.mapWait = null
      this.maps.cache?.put(w.id, b)
      this.deliverMap(w.id, b.map, b.view)
    } catch {
      this.mapFailed(CORRUPT_MAP)
    }
  }

  /** Просимо в хоста запис партії (renderer натиснув «Переглянути запис»); результат іде в `net:replay` */
  getReplay(): void {
    if (this.replayWait || !this.client) return
    const timer = setTimeout(() => this.replayFailed(REPLAY_LATE), MAP_TIMEOUT_MS)
    this.replayWait = { asm: new ReplayAssembler(), timer }
    this.client.getReplay()
  }

  private onReplayPart(part: unknown): void {
    const w = this.replayWait
    if (!w) return
    try {
      const frames = w.asm.add(part)
      if (!frames) return
      clearTimeout(w.timer)
      this.replayWait = null
      this.emit('net:replay', frames)
    } catch {
      this.replayFailed(CORRUPT_REPLAY)
    }
  }

  /** Запис не отримано: гру не закриваємо, лише повідомляємо й знімаємо «Завантаження…» */
  private replayFailed(message: string): void {
    if (this.replayWait) clearTimeout(this.replayWait.timer)
    this.replayWait = null
    this.emit('net:error', message)
    this.emit('net:replay', null)
  }

  /** Карту не отримано чи вона зіпсована: показуємо помилку й виходимо з гри, вона не відкривається */
  private mapFailed(message: string): void {
    this.emit('net:error', message)
    this.emit('net:view', null)
    void this.leave()
  }

  /**
   * Автозбереження: лише розпочата гра, щоб порожнє лобі не затирало попередню партію.
   * Не частіше за раз на секунду (збереження велике, а onChange приходить і на кожне повідомлення чату);
   * одразу пишемо, якщо змінилися хід чи фаза або це правка адміна. Решту дописує таймер.
   */
  private persist(h: GameHost): void {
    if (!h.started || !this.saveMeta || h !== this.host) return
    this.recordEnd(h, this.saveMeta.id)
    const key = `${h.state.turn}:${h.state.phase}`
    const urgent = this.urgentSave || key !== this.savedKey || Date.now() - this.savedAt >= SAVE_INTERVAL_MS
    this.urgentSave = false
    if (urgent) return this.writeSave(h)
    this.pendingSave = h
    this.saveTimer ??= setTimeout(() => this.flushSave(), Math.max(0, SAVE_INTERVAL_MS - (Date.now() - this.savedAt)))
  }

  /** Кінець партії потрапляє в статистику один раз на результат; повторне відкриття тієї самої завершеної гри запис не міняє (його перевіряє сховище) */
  private recordEnd(h: GameHost, id: string): void {
    if (!this.onGameEnd || !h.state.winners.length) return
    const key = `${id}:${h.state.turn}:${h.state.winners.join()}`
    if (key === this.endKey) return
    this.endKey = key
    const rec = h.gameRecord(id, Date.now())
    if (rec) this.onGameEnd(rec)
  }

  private writeSave(h: GameHost): void {
    this.cancelSaveTimer()
    if (!this.saveMeta) return
    this.savedKey = `${h.state.turn}:${h.state.phase}`
    this.savedAt = Date.now()
    this.store.saveGame({ ...this.saveMeta, hostToken: this.client?.token ?? this.saveMeta.hostToken, host: h.snapshot(), savedAt: this.savedAt })
  }

  /** Дописати відкладене збереження (таймер, вихід із гри) */
  private flushSave(): void {
    const h = this.pendingSave
    this.cancelSaveTimer()
    if (h && h === this.host) this.writeSave(h)
  }

  private cancelSaveTimer(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = null
    this.pendingSave = null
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
        ...(g.host.customMap ? { customMap: { title: g.host.customMap.title, powers: g.host.customMap.view.powers } } : {}),
        turn: g.host.state.turn,
        phase: g.host.state.phase,
        savedAt: g.savedAt,
        over: g.host.state.winners.length > 0,
        relay: !!g.relay,
        ...(g.host.led ? { led: true as const } : {}),
        seats: [
          ...[...new Set(g.host.players.flatMap((p) => (p.power ? [p.power] : [])))].map((power) => ({ power, player: crewOf(g.host.players, power).map((p) => p.name).join(', ') })),
          ...g.host.bots.map(([power, bot]) => ({ power, bot }))
        ]
      }))
  }

  /** Продовжити збережену партію: той самий код запрошення (реле й пароль), гравці повертаються за токенами */
  async resumeGame(o: { name: string; id: string }): Promise<Result<HostInfo>> {
    const g = isSaveId(o.id) ? this.store.loadGame(o.id) : null
    if (!g) return { ok: false, error: 'Збереження не знайдено' }
    const hm = this.hostMap(g.host.mapId, g.host)
    if (hm && !isGameState(g.host.state, hm.map)) return { ok: false, error: 'Збереження пошкоджено' }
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

  async hostGame(o: { name: string; password?: string; port?: number; mapId?: string; relay?: string; lang?: 'uk' | 'en'; label?: string; led?: boolean }, resume?: SavedGame): Promise<Result<HostInfo>> {
    await this.leave()
    const password = o.password || randomBytes(4).toString('hex')
    const port = o.port ?? DEFAULT_PORT
    const mapId = isMapId(o.mapId) || isCustomMapId(o.mapId) ? o.mapId : DEFAULT_MAP_ID
    const hm = this.hostMap(mapId, resume?.host)
    if (!hm) return { ok: false, error: 'Карту не знайдено в бібліотеці' }
    const checked = checkLabel(o.label)
    if (!checked.ok) return checked
    const slot = { id: resume?.id ?? newSaveId(), label: resume ? resume.label : checked.label }
    const led = (resume ? resume.host.led : o.led) ? (true as const) : undefined
    if (o.relay) return this.hostViaRelay(o.name, password, o.relay, mapId, hm, slot, o.lang, resume, led)
    try {
      this.host = this.newHost({ mapId, password, lang: o.lang, led }, hm, resume?.host)
      this.srv = await listen(this.host, port)
      this.saveMeta = { ...slot, name: o.name, port: this.srv.port, lang: o.lang, hostToken: resume?.hostToken }
      const up = await this.open(this.srv.port)
      this.release = up.release
      const found = up.publicIp ?? (await this.lookupIp())
      const invite = encodeInvite({ host: found ?? lanIp(), port: this.srv.port, password })
      const own = await this.connectClient({ host: '127.0.0.1', port: this.srv.port, password }, invite, o.name, resume?.hostToken)
      if (led && own.token) this.host.lead(own.token)
      this.persist(this.host)
      return {
        ok: true,
        invite,
        gameKey: hostGameKey(slot.id),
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
  private async hostViaRelay(name: string, password: string, relayUrl: string, mapId: string, hm: HostMap, slot: { id: string; label?: string }, lang?: 'uk' | 'en', resume?: SavedGame, led?: true): Promise<Result<HostInfo>> {
    if (!isRelayUrl(relayUrl)) return { ok: false, error: 'Адреса реле має виглядати як wss://назва.workers.dev' }
    try {
      this.host = this.newHost({ mapId, password, lang, led }, hm, resume?.host)
      // Та сама кімната й ключ, що й до збереження: код запрошення не змінюється
      const room = resume?.relay?.room ?? randomBytes(9).toString('base64url')
      const key = resume?.relay?.key ?? randomBytes(24).toString('base64url')
      this.relay = await connectRelay(this.host, relayUrl, room, key)
      this.saveMeta = { ...slot, name, lang, relay: { url: relayUrl, room, key }, hostToken: resume?.hostToken }
      const invite = { host: '', port: 0, password, relay: { url: relayUrl, room } }
      const code = encodeInvite(invite)
      const own = await this.connectClient(invite, code, name, resume?.hostToken)
      if (led && own.token) this.host.lead(own.token)
      this.persist(this.host)
      return { ok: true, invite: code, gameKey: hostGameKey(slot.id), upnp: false }
    } catch (e) {
      await this.leave()
      return { ok: false, error: `Не вдалося створити гру: ${(e as Error).message}` }
    }
  }

  async join(o: { invite: string; name: string; spectate?: boolean }): Promise<Result<{ gameKey: string }>> {
    await this.leave()
    const invite = decodeInvite(o.invite)
    if (!invite) return { ok: false, error: 'Некоректний код запрошення. Він починається з DYP1- або DYP2-.' }
    try {
      await this.connectClient(invite, o.invite.trim(), o.name, undefined, o.spectate === true)
      return { ok: true, gameKey: inviteGameKey(invite) }
    } catch (e) {
      this.client?.close()
      this.client = null
      return { ok: false, error: (e as Error).message }
    }
  }

  claim(power: PowerId, role?: Role): void {
    this.client?.claim(power, role)
  }
  /** Голос за нічию (`true`) чи його відкликання */
  draw(vote: boolean): void {
    this.client?.draw(vote)
  }
  /** Лише хост: розпочати гру з налаштуваннями партії (перевіряє хост; помилку показуємо як інші) */
  start(setup?: unknown): void {
    try {
      this.host?.start(setup)
    } catch (e) {
      this.emit('net:error', (e as Error).message)
    }
  }
  /** Лише хост: порахувати поточну фазу, не чекаючи інших. `at`: фаза, яку бачив хост; якщо вона вже минула, нічого не робимо */
  force(at?: { turn: number; phase: Phase }): void {
    const s = this.host?.state
    if (at && s && (s.turn !== at.turn || s.phase !== at.phase)) return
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
  /** Лише хост: посадити людину на роль у державі чи зняти з неї (`power` null) */
  setSeat(player: string, power: PowerId | null, role?: Role): Result {
    return this.hostCall((h) => h.setSeat(player, power, role))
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

  treaty(action: Extract<ClientMsg, { t: 'treaty' }>['action'], other: PowerId, o?: { clauses?: Clause[]; id?: number }): void {
    this.client?.treaty(action, other, o)
  }

  help(bot: PowerId, unit: string, to?: string): void {
    this.client?.help(bot, unit, to)
  }

  chat(to: string, text: string): void {
    this.client?.chat(to, text)
  }
  /** Газета своєї держави; null забирає її */
  paper(o: PaperBody | null): void {
    this.client?.paper(o)
  }
  /** Лише хост (ведучий): оцінка газети держави; null знімає оцінку */
  reviewPaper(power: PowerId, verdict: Verdict | null): Result {
    return this.hostCall((h) => h.reviewPaper(power, verdict))
  }
  setStability(power: PowerId, value: number, reason?: string): Result {
    return this.hostCall((h) => h.setStability(power, value, reason))
  }
  setDecay(n: number): Result {
    return this.hostCall((h) => h.setDecay(n))
  }
  /** Лише хост: усі приватні розмови для адмін-панелі */
  adminChats(): ChatMessage[] {
    return this.host?.adminChats() ?? []
  }

  /** Лише хост: накази всіх, повні союзи й точки відкату */
  adminInfo(): AdminInfo | null {
    return this.host?.adminOrders(true) ?? null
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

  /** Лише хост: дедлайн поточної фази (`at` null скидає) */
  setDeadline(at: number | null, auto: boolean, repeat: boolean): Result {
    return this.hostCall((h) => h.setDeadline(at, auto, repeat))
  }

  private hostCall(fn: (h: GameHost) => void): Result {
    if (!this.host) return { ok: false, error: 'Це може лише хост гри' }
    try {
      this.urgentSave = true
      fn(this.host)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
  }

  async leave(): Promise<void> {
    this.flushSave()
    this.savedKey = ''
    this.savedAt = 0
    this.urgentSave = false
    if (this.mapWait) clearTimeout(this.mapWait.timer)
    this.mapWait = null
    if (this.replayWait) clearTimeout(this.replayWait.timer)
    this.replayWait = null
    this.mapSent = ''
    this.hostCustom = null
    this.host?.stop()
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
