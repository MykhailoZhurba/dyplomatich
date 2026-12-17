import type { Order, GameState, PowerId, ReplayFrame } from '../core'
import type { BotLevel } from '../bot'
import type { AdminInfo, HostDebug, Result } from '../shared/api'
import type { PlayerView } from '../shared/protocol'
import pkg from '../../package.json'
import { downloadText } from './editor/editorFiles'
import { getLang, type Lang } from './i18n'

export const REPORT_DESCRIPTION_MAX = 4000
const REPORT_LOG_MAX = 50

export interface BugReport {
  kind: 'diplomatych-bug-report'
  v: 1
  appVersion: string
  createdAt: string
  lang: Lang
  mode: 'local' | 'solo' | 'host' | 'player'
  mapId: string
  description: string
  state: GameState
  /** Останні рядки журналу */
  log: string[]
  replay: ReplayFrame[]
  /** Хост: накази всіх. Інакше лише накази самого гравця (чернетки) */
  orders?: AdminInfo | Order[]
  /** Гравець: власний вигляд без стану, журналу й запису (вони вище) */
  view?: Omit<PlayerView, 'state' | 'log' | 'replay'>
  /** Одиночна гра: хто людина й рівень ботів */
  solo?: { human: PowerId; botLevel: BotLevel }
  /** Накази всіх держав за останні фази ХІД (лише одиночна гра) */
  recentOrders?: { turn: number; orders: Order[] }[]
  host?: { started: boolean; players: HostDebug['players']; bots: [PowerId, BotLevel][] }
  env: { userAgent: string }
}

export interface ReportInput {
  mode: BugReport['mode']
  mapId: string
  description: string
  state: GameState
  log: readonly string[]
  replay: readonly ReplayFrame[]
  orders?: AdminInfo | Order[]
  view?: PlayerView
  host?: BugReport['host']
  solo?: BugReport['solo']
  recentOrders?: BugReport['recentOrders']
  now?: Date
}

/** Збирає звіт лише з перелічених полів: пароля, токенів, ключа реле й чату тут немає за побудовою */
export function buildBugReport(i: ReportInput): BugReport {
  const view = i.view && { ...i.view, state: undefined, log: undefined, replay: undefined }
  if (view) { delete view.state; delete view.log; delete view.replay }
  return {
    kind: 'diplomatych-bug-report',
    v: 1,
    appVersion: pkg.version,
    createdAt: (i.now ?? new Date()).toISOString(),
    lang: getLang(),
    mode: i.mode,
    mapId: i.mapId,
    description: i.description.slice(0, REPORT_DESCRIPTION_MAX),
    state: i.state,
    log: i.log.slice(-REPORT_LOG_MAX),
    replay: [...i.replay],
    ...(i.orders ? { orders: i.orders } : {}),
    ...(view ? { view } : {}),
    ...(i.host ? { host: i.host } : {}),
    ...(i.solo ? { solo: i.solo } : {}),
    ...(i.recentOrders ? { recentOrders: i.recentOrders } : {}),
    env: { userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent }
  }
}

/** Звіт хоста зі знімка main-процесу */
export function hostReportInput(d: HostDebug, description: string): ReportInput {
  return {
    mode: 'host', mapId: d.mapId, description, state: d.state, log: d.log, replay: d.frames, orders: d.orders,
    host: { started: d.started, players: d.players, bots: d.bots }
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

export const reportFileName = (d: Date): string =>
  `diplomatych-report-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`

/** Зберігає у файл через діалог main; у браузері завантажує. Нічого не надсилає в мережу */
export async function saveBugReport(r: BugReport): Promise<Result<{ saved: boolean }>> {
  const text = JSON.stringify(r, null, 1)
  const name = reportFileName(new Date(r.createdAt))
  if (window.reportFile) return window.reportFile.save({ text, name })
  downloadText(name, text)
  return { ok: true, saved: true }
}
