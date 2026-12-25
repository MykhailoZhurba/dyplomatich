import type { AdminEdit, Alliance, AllianceProposal, Build, Clause, GameSetup, GameState, Order, Phase, PowerId, ReplayFrame, RetreatChoice, Treaty } from '../core'
import type { BotLevel } from '../bot'
import type { Paper, Verdict } from './press'
import type { ChatMessage, ClientMsg, PlayerView } from './protocol'
import type { MapDef } from '../core'
import type { MapIssue } from './mapCheck'
import type { MapView } from './maps'
import type { Role } from './roles'
import type { GameRecord } from './stats'

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string }

export interface HostInfo {
  /** Код запрошення, який хост надсилає друзям */
  invite: string
  /** Ключ партії для приватних міток гравця: той самий після «Продовжити» */
  gameKey?: string
  /** Чи вдалося відкрити порт через UPnP */
  upnp: boolean
  /** Порада хосту, якщо порт відкрити не вдалося */
  advice?: string
}

/** Збережена мережева партія хоста, як її показує лобі */
export interface SavedGameInfo {
  id: string
  /** Назва, яку дав хост */
  label?: string
  mapId: string
  turn: number
  phase: Phase
  /** Мс від епохи */
  savedAt: number
  over: boolean
  /** Гра йде через реле */
  relay: boolean
  /** Гра з ведучим */
  led?: true
  seats: { power: PowerId; player?: string; bot?: BotLevel }[]
  /** Лише для власної карти: її назва й держави з кольорами (карта лежить у самому збереженні) */
  customMap?: { title: string; powers: MapView['powers'] }
}

/** Власна карта гри, що прийшла від хоста (або з його бібліотеки): renderer кладе її в реєстр */
export interface NetMap {
  id: string
  title: string
  map: MapDef
  view: MapView
}

/** Усе, що бачить адмін хоста: накази всіх, повні союзи й точки відкату */
export interface AdminInfo {
  orders: [PowerId, Order[]][]
  betray: [PowerId, PowerId[]][]
  retreats: [PowerId, RetreatChoice[]][]
  form: [PowerId, { builds: Build[]; disbands: string[] }][]
  /** Повні, нефільтровані союзи й пропозиції (власний вигляд хоста ховає чужі таємні) */
  alliances: Alliance[]
  proposals: AllianceProposal[]
  /** Усі договори, зокрема таємні (у старих версіях поля немає) */
  treaties?: Treaty[]
  /** Точки відкату без ПОФАРБУВАННЯ, від новішої: початок кожної фази, зокрема поточної */
  rollback: { turn: number; phase: Phase }[]
  /** Повний стан, лише коли в партії туман війни: власний вигляд хоста затуманений, а адмін-панель бачить усе */
  state?: GameState
  /** Гра з ведучим: чернетки газет з оцінками */
  press?: { drafts: Paper[] }
}

/** Знімок хоста для звіту про помилку: лише дозволені поля, без пароля, токенів, ключа реле й чату */
export interface HostDebug {
  mapId: string
  started: boolean
  state: GameState
  frames: ReplayFrame[]
  log: string[]
  orders: AdminInfo
  players: { id: string; name: string; power: PowerId | null; role?: Role; connected: boolean }[]
  bots: [PowerId, BotLevel][]
}

/** Що renderer може просити в main (через preload). Усе, що торкається мережі, робить main. */
export interface NetApi {
  host(o: { name: string; password?: string; port?: number; mapId?: string; relay?: string; lang?: 'uk' | 'en'; label?: string; /** гра з ведучим: хост не грає, а рахує фази й оцінює газети */ led?: boolean }): Promise<Result<HostInfo>>
  /** `spectate`: приєднатися глядачем (без держави, стан із затримкою в один хід) */
  join(o: { invite: string; name: string; spectate?: boolean }): Promise<Result<{ gameKey?: string }>>
  /** Збережені партії хоста (автозбереження після кожної фази), від новішої */
  savedGames(): Promise<SavedGameInfo[]>
  /** Продовжити збережену партію з тим самим кодом запрошення */
  resume(o: { name: string; id: string }): Promise<Result<HostInfo>>
  deleteSave(id: string): Promise<Result>
  renameSave(id: string, label: string): Promise<Result>
  /** Зберегти партію у файл (діалог у main, файл не проходить через renderer) */
  exportSave(id: string): Promise<Result<{ saved: boolean }>>
  /** Додати партію з файлу (діалог у main). id відсутній, якщо діалог закрито */
  importSave(): Promise<Result<{ id?: string }>>
  claim(power: PowerId, role?: Role): void
  /** Лише хост: посадити людину на роль у державі чи зняти з неї (`power` null), зокрема під час гри */
  setSeat(player: string, power: PowerId | null, role?: Role): Promise<Result>
  /** Голос за нічию (`true`) чи його відкликання */
  draw(vote: boolean): void
  /** Лише хост: розпочати гру з режимом перемоги й налаштуваннями партії (їх перевіряє хост) */
  start(setup?: GameSetup): void
  /** Лише хост: порахувати поточну фазу. `at`: яку саме; якщо вона вже минула (дедлайн), виклик нічого не робить */
  force(at?: { turn: number; phase: Phase }): void
  /** Лише хост: дедлайн поточної фази. `at` у мс від епохи, null прибирає. `auto` рахує хід сам, `repeat` ставить той самий інтервал щофази */
  setDeadline(o: { at: number | null; auto?: boolean; repeat?: boolean }): Promise<Result>
  /** Лише хост: віддати державу боту, або забрати в нього (`removeBot`) */
  addBot(power: PowerId, level: BotLevel): void
  removeBot(power: PowerId): void
  orders(orders: Order[], betray: PowerId[]): void
  retreats(choices: RetreatChoice[]): void
  form(builds: Build[], disbands: string[]): void
  rename(unit: string, name: string): void
  setName(name: string): void
  ally(action: Extract<ClientMsg, { t: 'ally' }>['action'], other: PowerId): void
  /** Попросити бота підтримати атаку юніта на `to` або (без `to`) його оборону */
  /** Договір: `propose` з пунктами, решта дій за id договору (`other` це друга сторона) */
  treaty(action: Extract<ClientMsg, { t: 'treaty' }>['action'], other: PowerId, o?: { clauses?: Clause[]; id?: number }): void
  help(bot: PowerId, unit: string, to?: string): void
  chat(to: string, text: string): void
  /** Лише хост: усі приватні розмови (адмін-панель) */
  adminChats(): Promise<ChatMessage[]>
  /** Лише хост: накази всіх, повні союзи, точки відкату. null, якщо ви не хост */
  adminInfo(): Promise<AdminInfo | null>
  /** Лише хост: знімок для звіту про помилку. null, якщо ви не хост */
  debugSnapshot(): Promise<HostDebug | null>
  /** Лише хост: правка стану (юніти, власники провінцій) */
  adminEdit(edit: AdminEdit): Promise<Result>
  /** Лише хост: відкат до початку фази */
  rollback(turn: number, phase: Phase): Promise<Result>
  /** Газета своєї держави (гра з ведучим); null забирає її */
  paper(o: { title: string; text: string } | null): void
  /** Лише ведучий: оцінка газети держави; null знімає оцінку */
  reviewPaper(power: PowerId, verdict: Verdict | null): Promise<Result>
  /** Лише ведучий: стабільність держави 0..100; причина йде в журнал */
  setStability(power: PowerId, value: number, reason?: string): Promise<Result>
  /** Лише ведучий: на скільки стабільність зменшується щоходу */
  setDecay(n: number): Promise<Result>
  /** Надруковані газети: `reset` означає, що наявні треба замінити */
  onPapers(cb: (m: { papers: Paper[]; reset?: true; old?: true }) => void): () => void
  leave(): void
  /** Підписка на вигляд гри; null означає, що з'єднання закрито */
  onView(cb: (v: PlayerView | null) => void): () => void
  onChat(cb: (messages: ChatMessage[]) => void): () => void
  /** Попросити в хоста запис партії (після кінця гри); результат приходить в `onReplay` */
  getReplay(): void
  /** Запис партії отримано; null, якщо не вдалося (помилка йде в `onError`) */
  onReplay(cb: (frames: ReplayFrame[] | null) => void): () => void
  /** Власна карта поточної гри стала доступною (з кешу, бібліотеки чи від хоста) */
  onMap(cb: (map: NetMap) => void): () => void
  onError(cb: (message: string) => void): () => void
}

/** Звертає увагу на вікно в панелі завдань, коли воно не у фокусі (мигання знімається при фокусі) */
export interface AttentionApi {
  flash(on: boolean): void
}

/** Файли редактора карт: діалоги відкриває main, шлях renderer не знає */
export interface MapFileApi {
  /** saved=false, якщо користувач закрив діалог */
  save(o: { text: string; name: string }): Promise<Result<{ saved: boolean }>>
  /** text відсутній, якщо користувач закрив діалог */
  open(): Promise<Result<{ text?: string }>>
}

/** Власна карта в бібліотеці користувача, як її показує список */
export interface CustomMapInfo {
  id: string
  title: string
  powers: number
  provinces: number
}

/** Результат додавання карти: у разі відмови `issue` це перша проблема (текст UI бере з `map.err.<code>`) */
export type MapAddResult = { ok: true; id?: string } | { ok: false; error: string; issue?: MapIssue }
export type MapGetResult = { ok: true; map: MapDef; view: MapView; title: string } | { ok: false; error: string }

/** Бібліотека власних карт у main: файли імпорту читає main, вміст не проходить через renderer */
export interface MapLibraryApi {
  list(): Promise<CustomMapInfo[]>
  get(id: string): Promise<MapGetResult>
  /** Діалог відкриття файлу; `id` відсутній, якщо діалог закрито */
  import(): Promise<MapAddResult>
  /** Додати карту з тексту файлу редактора (назва необов'язкова) */
  add(o: { text: string; title?: string }): Promise<MapAddResult>
  remove(id: string): Promise<Result>
}

/** Звіт про помилку: діалог збереження відкриває main */
export interface ReportFileApi {
  save(o: { text: string; name: string }): Promise<Result<{ saved: boolean }>>
}

/** Статистика мережевих партій на ПК хоста: файл читає й пише main */
export interface StatsApi {
  list(): Promise<GameRecord[]>
  clear(): Promise<Result>
}

/** Масштаб інтерфейсу вікна (webFrame.setZoomFactor): лише значення з `UI_SCALES` */
export interface UiZoomApi {
  set(factor: number): void
}

/** Повноекранний режим вікна: вмикає main, він же повідомляє про F11 чи кнопку вікна */
export interface ScreenModeApi {
  setFullscreen(on: boolean): void
  onChange(cb: (on: boolean) => void): () => void
}

declare global {
  interface Window {
    net?: NetApi
    attention?: AttentionApi
    mapFiles?: MapFileApi
    mapLibrary?: MapLibraryApi
    reportFile?: ReportFileApi
    stats?: StatsApi
    uiZoom?: UiZoomApi
    screenMode?: ScreenModeApi
  }
}
