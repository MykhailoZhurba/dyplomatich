import type { BotLevel, HelpReply } from '../bot'
import { isCustomMapId } from './customMap'
import { cleanText, PAPER_TEXT_MAX, PAPER_TITLE_MAX, PAPERS_CAP, parseVerdict, type Paper, type PaperBody } from './press'
import { isPhoto } from './pressPhotos'
import { isRole, type Role } from './roles'
import { MAX_CLAUSES, MAX_UNIT_NAME, type AdminEdit, type Build, type Clause, type GameState, type Order, type PowerId, type ReplayFrame, type RetreatChoice, type TurnSummary } from '../core'

/** Версія протоколу. Нові можливості позначаються прапорцями в join, щоб новий клієнт міг грати зі старим хостом */
export const PROTOCOL_VERSION = 2
/** Власну карту хост віддає шматками gzip: розмір шматка до кодування в base64 і найбільше шматків */
export const MAP_PART_BYTES = 32 * 1024
export const MAX_MAP_PARTS = 64
const MAP_PART_CHARS = Math.ceil(MAP_PART_BYTES / 3) * 4
/** Текст про обрив зв'язку: показує main, а інтерфейс ховає, щойно гра повернулася */
export const RECONNECTING = 'Зв’язок із грою втрачено, перепідключаюся…'
export const MAX_ORDERS = 200
export const MAX_MESSAGE_BYTES = 64 * 1024
export const MAX_CHAT_TEXT = 500
/** Отримувач загального чату */
export const CHAT_ALL = 'all'
/** Відправник службових повідомлень хоста (напр. про порушення таємного договору): їх бачить лише адресат */
export const CHAT_SYSTEM = 'host'

export type ClientMsg =
  | { t: 'join'; v: number; name: string; password: string; token?: string; /** клієнт уміє отримати власну карту (getMap / mapPart) */ maps?: true; /** клієнт уміє отримати запис партії на вимогу (getReplay / replayPart) */ replay?: true; /** приєднатися глядачем: без держави, зі затримкою в один хід */ spectate?: true; /** клієнт знає гру з ведучим */ led?: true }
  /** `role`: місце в державі, без нього глава держави (так просять старі клієнти) */
  | { t: 'claim'; power: PowerId; role?: Role }
  /** Голос за нічию (`true`) чи його відкликання; діє в будь-якій фазі, поки гра йде */
  | { t: 'draw'; vote: boolean }
  /** `betray`: з ким розірвати союз одночасно з виконанням цих наказів (таємно до розрахунку) */
  | { t: 'orders'; orders: Order[]; betray?: PowerId[] }
  | { t: 'retreats'; choices: RetreatChoice[] }
  | { t: 'form'; builds: Build[]; disbands: string[] }
  | { t: 'rename'; unit: string; name: string }
  /** Змінити власний нікнейм (видно всім у списку гравців) */
  | { t: 'setName'; name: string }
  | { t: 'ally'; action: 'propose' | 'accept' | 'decline' | 'break' | 'announce'; other: PowerId }
  /** Договір з пунктами. `propose`: `other` і `clauses`; решта дій: `id` договору, `other` це друга сторона */
  | { t: 'treaty'; action: 'propose' | 'accept' | 'decline' | 'cancel' | 'announce'; other: PowerId; clauses?: Clause[]; id?: number }
  /** `to`: 'all' (загальний чат) або держава (приватне повідомлення; власна держава це внутрішня рада) */
  | { t: 'chat'; to: string; text: string }
  /** Прохання до бота `bot` підтримати атаку юніта `unit` на провінцію `to` або (без `to`) його оборону */
  | { t: 'help'; bot: PowerId; unit: string; to?: string }
  /** Газета своєї держави (гра з ведучим, фаза ХІД); `withdraw` забирає її */
  | ({ t: 'paper' } & PaperBody)
  | { t: 'paper'; withdraw: true }
  /** Попросити в хоста власну карту гри (відповідь: шматки `mapPart`) */
  | { t: 'getMap' }
  /** Попросити запис партії (лише після кінця гри; відповідь: шматки `replayPart`) */
  | { t: 'getReplay' }

/** Повідомлення чату: відправника, час і id ставить хост */
export interface ChatMessage {
  id: number
  from: PowerId
  to: string
  /** Час хоста, мс від епохи */
  at: number
  text: string
  /** Хто з людей держави написав; лише коли державою керують кілька людей */
  by?: { id: string; name: string; role: Role }
  /** Написав ведучий (`from` тоді `CHAT_SYSTEM`); у службових повідомлень хоста поля немає */
  leader?: true
}

export type ErrorCode = 'bad_message' | 'bad_password' | 'bad_version' | 'not_joined' | 'wrong_phase' | 'not_allowed' | 'full'

export interface PlayerInfo {
  id: string
  name: string
  power: PowerId | null
  /** Роль у державі; старий хост її не надсилає, тоді це глава держави */
  role?: Role
  connected: boolean
  /** Глядач: без держави, бачить гру із затримкою */
  spectator?: true
  /** Ведучий гри */
  leader?: true
}

/** Що бачить гравець: чужих наказів і чужих таємних союзів тут немає */
export interface PlayerView {
  you: string
  /** Id карти (src/shared/maps.ts): гравці беруть геометрію зі свого застосунку */
  mapId: string
  yourPower: PowerId | null
  /** Ви глядач: стан затримано на хід, наказів і чату немає */
  spectator?: true
  /** Гра з ведучим: фази рахує він */
  led?: true
  /** Гра з ведучим: стабільність держав із людьми й чернетка власної газети (без оцінки) */
  press?: { decay: number; stability: Record<PowerId, number>; mine?: PaperBody & { author: string } }
  players: PlayerInfo[]
  started: boolean
  /** Держави, за які грає бот */
  bots: { power: PowerId; level: BotLevel }[]
  state: GameState
  /** Держави, які вже здали накази поточної фази (самі накази не передаються) */
  submitted: PowerId[]
  /** Хто з вашої держави останнім здав накази поточної фази (id гравця) */
  submittedBy?: string
  myOrders: Order[]
  /** З ким ви вирішили розірвати союз у цей хід */
  myBetray: PowerId[]
  myRetreats: RetreatChoice[]
  myForm: { builds: Build[]; disbands: string[] } | null
  /** Ваші прохання до ботів у цій фазі та їхні відповіді */
  myHelp?: HelpStatus[]
  log: string[]
  /** Підсумок останнього розрахунку для вашої держави (чужі накази й причини невдач не розкриваються); `id` росте з кожним розрахунком */
  lastSummary?: TurnSummary & { id: number }
  /** Запис усієї партії: лише для старих клієнтів (0.4.0), після кінця гри */
  replay?: ReplayFrame[]
  /** Гра скінчилась, запис можна попросити в хоста (`getReplay`) */
  replayReady?: true
  /** Дедлайн поточної фази (мс від епохи за годинником хоста); старі клієнти поле ігнорують */
  deadline?: { at: number; auto: boolean }
  /** Годинник хоста в мить відправки (мс від епохи): клієнт рахує поправку до свого годинника для відліку й свіжості чату */
  hostNow?: number
}

/** Прохання до бота про допомогу й відповідь на нього */
export interface HelpStatus {
  unit: string
  bot: PowerId
  to?: string
  reply: HelpReply
}

export type HostMsg =
  | { t: 'welcome'; playerId: string; token: string }
  | { t: 'view'; view: PlayerView }
  /** Нові повідомлення чату (або історія при вході), лише ті, що гравцю дозволено бачити */
  | { t: 'chat'; messages: ChatMessage[] }
  | { t: 'error'; code: ErrorCode; message: string }
  /** Надруковані газети (не входять у `view`, щоб кадр лишався коротким); `reset` стирає наявні в клієнта, `old` це продовження історії */
  | { t: 'papers'; papers: Paper[]; reset?: true; old?: true }
  /** Шматок `i` з `n` стиснутої (gzip) карти `id`; `data` це base64 */
  | { t: 'mapPart'; id: string; i: number; n: number; data: string }
  /** Шматок `i` з `n` стиснутого (gzip) запису партії: JSON масиву кадрів; `data` це base64 */
  | { t: 'replayPart'; i: number; n: number; data: string }

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isStr = (x: unknown, max = 64): x is string => typeof x === 'string' && x.length > 0 && x.length <= max

function parseOrder(o: unknown): Order | null {
  if (!isObj(o) || !isStr(o['unit'])) return null
  const unit = o['unit']
  switch (o['type']) {
    case 'hold':
      return { type: 'hold', unit }
    case 'move':
      return isStr(o['to']) ? { type: 'move', unit, to: o['to'], ...(o['convoy'] === true ? { convoy: true } : {}) } : null
    case 'relocate':
      return isStr(o['to']) ? { type: 'relocate', unit, to: o['to'] } : null
    case 'supportMove':
      return isStr(o['target']) ? { type: 'supportMove', unit, target: o['target'] } : null
    case 'supportHold':
      return isStr(o['target']) ? { type: 'supportHold', unit, target: o['target'] } : null
    case 'convoy':
      return isStr(o['army']) && isStr(o['to']) ? { type: 'convoy', unit, army: o['army'], to: o['to'] } : null
    default:
      return null
  }
}

function parseClause(c: unknown): Clause | null {
  if (!isObj(c)) return null
  if (c['t'] === 'nonAggression') return Number.isInteger(c['until']) && (c['until'] as number) > 0 && (c['until'] as number) < 1_000_000 ? { t: 'nonAggression', until: c['until'] as number } : null
  if (c['t'] === 'claim') return isStr(c['province']) && isStr(c['by']) ? { t: 'claim', province: c['province'], by: c['by'] } : null
  return null
}

function parseList<T>(xs: unknown, one: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(xs) || xs.length > MAX_ORDERS) return null
  const out: T[] = []
  for (const x of xs) {
    const p = one(x)
    if (!p) return null
    out.push(p)
  }
  return out
}

/** Перевіряє форму повідомлення від клієнта. Усе, що не підходить, відкидається. */
export function parseClientMsg(raw: unknown): ClientMsg | null {
  if (!isObj(raw)) return null
  switch (raw['t']) {
    case 'join':
      if (typeof raw['v'] !== 'number' || !isStr(raw['name'], 32) || typeof raw['password'] !== 'string' || raw['password'].length > 128) return null
      if (!raw['name'].trim()) return null
      if (raw['token'] !== undefined && !isStr(raw['token'], 128)) return null
      return { t: 'join', v: raw['v'], name: raw['name'].trim(), password: raw['password'], ...(raw['token'] ? { token: raw['token'] as string } : {}), ...(raw['maps'] === true ? { maps: true as const } : {}), ...(raw['replay'] === true ? { replay: true as const } : {}), ...(raw['spectate'] === true ? { spectate: true as const } : {}), ...(raw['led'] === true ? { led: true as const } : {}) }
    case 'claim':
      if (raw['role'] !== undefined && !isRole(raw['role'])) return null
      return isStr(raw['power']) ? { t: 'claim', power: raw['power'], ...(raw['role'] !== undefined ? { role: raw['role'] } : {}) } : null
    case 'draw':
      return typeof raw['vote'] === 'boolean' ? { t: 'draw', vote: raw['vote'] } : null
    case 'orders': {
      const orders = parseList(raw['orders'], parseOrder)
      const betray = raw['betray'] === undefined ? [] : parseList<string>(raw['betray'], (x) => (isStr(x) ? x : null))
      return orders && betray ? { t: 'orders', orders, ...(betray.length ? { betray } : {}) } : null
    }
    case 'retreats': {
      const choices = parseList(raw['choices'], (c) => (isObj(c) && isStr(c['unit']) && isStr(c['to']) ? { unit: c['unit'], to: c['to'] } : null))
      return choices ? { t: 'retreats', choices } : null
    }
    case 'form': {
      const builds = parseList<Build>(raw['builds'], (b) => {
        if (!isObj(b) || !isStr(b['owner']) || !isStr(b['at'])) return null
        return b['type'] === 'army' || b['type'] === 'fleet' ? { owner: b['owner'], at: b['at'], type: b['type'] } : null
      })
      const disbands = parseList(raw['disbands'], (d) => (isStr(d) ? d : null))
      return builds && disbands ? { t: 'form', builds, disbands } : null
    }
    case 'rename':
      // Порожнє ім'я дозволено: воно скидає типове
      return isStr(raw['unit']) && typeof raw['name'] === 'string' && raw['name'].length <= MAX_UNIT_NAME ? { t: 'rename', unit: raw['unit'], name: raw['name'] } : null
    case 'setName': {
      const name = typeof raw['name'] === 'string' ? raw['name'].trim() : ''
      return name.length > 0 && name.length <= 32 ? { t: 'setName', name } : null
    }
    case 'ally': {
      const a = raw['action']
      if (!isStr(raw['other']) || !(a === 'propose' || a === 'accept' || a === 'decline' || a === 'break' || a === 'announce')) return null
      return { t: 'ally', action: a, other: raw['other'] }
    }
    case 'treaty': {
      const a = raw['action']
      if (!isStr(raw['other']) || !(a === 'propose' || a === 'accept' || a === 'decline' || a === 'cancel' || a === 'announce')) return null
      if (a === 'propose') {
        const clauses = Array.isArray(raw['clauses']) && raw['clauses'].length >= 1 && raw['clauses'].length <= MAX_CLAUSES ? parseList(raw['clauses'], parseClause) : null
        return clauses ? { t: 'treaty', action: a, other: raw['other'], clauses } : null
      }
      const id = raw['id']
      return typeof id === 'number' && Number.isInteger(id) && id > 0 && id < 1_000_000 ? { t: 'treaty', action: a, other: raw['other'], id } : null
    }
    case 'chat': {
      const text = typeof raw['text'] === 'string' ? raw['text'].trim() : ''
      return isStr(raw['to']) && text.length > 0 && text.length <= MAX_CHAT_TEXT ? { t: 'chat', to: raw['to'], text } : null
    }
    case 'help': {
      if (!isStr(raw['bot']) || !isStr(raw['unit']) || !(raw['to'] === undefined || isStr(raw['to']))) return null
      return { t: 'help', bot: raw['bot'], unit: raw['unit'], ...(raw['to'] !== undefined ? { to: raw['to'] as string } : {}) }
    }
    case 'paper': {
      if (raw['withdraw'] === true) return { t: 'paper', withdraw: true }
      const title = cleanText(raw['title'], PAPER_TITLE_MAX)
      const text = cleanText(raw['text'], PAPER_TEXT_MAX, true)
      const photo = raw['photo']
      if (!title || !text || (photo !== undefined && !isPhoto(photo))) return null
      return { t: 'paper', title, text, ...(photo !== undefined ? { photo } : {}) }
    }
    case 'getMap':
      return { t: 'getMap' }
    case 'getReplay':
      return { t: 'getReplay' }
    default:
      return null
  }
}

/** Перевіряє шматок карти від хоста: id власної карти, межі `i < n <= 64`, base64 не довший за шматок */
export function parseMapPart(raw: unknown): Extract<HostMsg, { t: 'mapPart' }> | null {
  if (!isObj(raw) || raw['t'] !== 'mapPart') return null
  const { id, i, n, data } = raw
  if (!isCustomMapId(id) || !Number.isInteger(i) || !Number.isInteger(n)) return null
  const [ix, nx] = [i as number, n as number]
  if (nx < 1 || nx > MAX_MAP_PARTS || ix < 0 || ix >= nx) return null
  if (typeof data !== 'string' || data.length === 0 || data.length > MAP_PART_CHARS || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) return null
  return { t: 'mapPart', id, i: ix, n: nx, data }
}

/** Перевіряє шматок запису партії від хоста: межі `i < n <= 64`, base64 не довший за шматок */
export function parseReplayPart(raw: unknown): Extract<HostMsg, { t: 'replayPart' }> | null {
  if (!isObj(raw) || raw['t'] !== 'replayPart') return null
  const { i, n, data } = raw
  if (!Number.isInteger(i) || !Number.isInteger(n)) return null
  const [ix, nx] = [i as number, n as number]
  if (nx < 1 || nx > MAX_MAP_PARTS || ix < 0 || ix >= nx) return null
  if (typeof data !== 'string' || data.length === 0 || data.length > MAP_PART_CHARS || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) return null
  return { t: 'replayPart', i: ix, n: nx, data }
}

/** Перевіряє форму газет від хоста */
export function parsePapers(raw: unknown): Extract<HostMsg, { t: 'papers' }> | null {
  if (!isObj(raw) || raw['t'] !== 'papers' || !Array.isArray(raw['papers']) || raw['papers'].length > PAPERS_CAP) return null
  const ok = raw['papers'].every(
    (p: unknown) =>
      isObj(p) && Number.isInteger(p['turn']) && isStr(p['power']) && typeof p['title'] === 'string' && typeof p['text'] === 'string' &&
      typeof p['author'] === 'string' && (p['photo'] === undefined || typeof p['photo'] === 'string') && (p['verdict'] === undefined || parseVerdict(p['verdict']) !== null)
  )
  return ok ? { t: 'papers', papers: raw['papers'] as Paper[], ...(raw['reset'] === true ? { reset: true as const } : {}), ...(raw['old'] === true ? { old: true as const } : {}) } : null
}

/** Правка адміна від renderer: перевіряємо лише форму, зміст перевіряє рушій */
export function parseAdminEdit(raw: unknown): AdminEdit | null {
  if (!isObj(raw)) return null
  const type = raw['type']
  switch (raw['t']) {
    case 'move':
      return isStr(raw['unit']) && isStr(raw['to']) ? { t: 'move', unit: raw['unit'], to: raw['to'] } : null
    case 'add':
      return isStr(raw['owner']) && isStr(raw['at']) && (type === 'army' || type === 'fleet') ? { t: 'add', owner: raw['owner'], type, at: raw['at'] } : null
    case 'remove':
      return isStr(raw['unit']) ? { t: 'remove', unit: raw['unit'] } : null
    case 'owner': {
      const owner = raw['owner']
      return isStr(raw['province']) && (owner === null || isStr(owner)) ? { t: 'owner', province: raw['province'], owner } : null
    }
    default:
      return null
  }
}

/** Розбір тексту з вебсокета: ліміт розміру, JSON, перевірка форми */
export function parseClientText(text: string): ClientMsg | null {
  if (text.length > MAX_MESSAGE_BYTES) return null
  try {
    return parseClientMsg(JSON.parse(text))
  } catch {
    return null
  }
}

export interface Invite {
  host: string
  port: number
  password: string
  /** Реле: адреса вебсокет-сервера й кімната. Тоді host і port ігноруються. */
  relay?: { url: string; room: string }
}

const PREFIX = 'DYP1-'
const PREFIX_RELAY = 'DYP2-'

/** Код запрошення: те, що хост надсилає гравцям. Прямий (DYP1) містить адресу й порт, через реле (DYP2) адресу реле й кімнату. */
export function encodeInvite(i: Invite): string {
  if (i.relay) return PREFIX_RELAY + Buffer.from(JSON.stringify([i.relay.url, i.relay.room, i.password])).toString('base64url')
  return PREFIX + Buffer.from(JSON.stringify([i.host, i.port, i.password])).toString('base64url')
}

export function decodeInvite(code: string): Invite | null {
  const text = code.trim()
  try {
    if (text.startsWith(PREFIX_RELAY)) {
      const [url, room, password] = JSON.parse(Buffer.from(text.slice(PREFIX_RELAY.length), 'base64url').toString('utf8')) as unknown[]
      if (!isRelayUrl(url) || !isRoomId(room) || typeof password !== 'string') return null
      return { host: '', port: 0, password, relay: { url, room } }
    }
    if (!text.startsWith(PREFIX)) return null
    const [host, port, password] = JSON.parse(Buffer.from(text.slice(PREFIX.length), 'base64url').toString('utf8')) as unknown[]
    if (!isStr(host, 255) || typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535 || typeof password !== 'string') return null
    return { host, port, password }
  } catch {
    return null
  }
}

/** Адреса реле: wss:// (ws:// лише для локальної перевірки), без шляху й параметрів */
export function isRelayUrl(x: unknown): x is string {
  if (typeof x !== 'string' || x.length > 200) return false
  try {
    const u = new URL(x)
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1'
    return (u.protocol === 'wss:' || (u.protocol === 'ws:' && local)) && u.pathname === '/' && !u.search && !u.hash && !u.username
  } catch {
    return false
  }
}

export const isRoomId = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(x)
