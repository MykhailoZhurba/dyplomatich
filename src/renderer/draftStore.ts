import type { GameState, Order, Phase } from '../core'
import { ORDER_TYPES } from './orderLook'
import type { BuildDraft } from './orderDraft'

const KEY = 'order-drafts'
/** Скільки ігор тримаємо в сховищі: найстаріші витісняються */
export const MAX_DRAFT_GAMES = 20
const PHASES: Phase[] = ['move', 'retreat', 'paint', 'form']
const MAX_ID = 200

/** Усе, що гравець ввів, але ще не здав: накази, зради, відступи, будівництво й розпуск */
export interface DraftData {
  orders: Record<string, Order>
  betray: string[]
  retreats: Record<string, string>
  builds: BuildDraft
  disbands: string[]
}

/** Чернетка належить грі, ходові, фазі й державі (в локальній грі на одному ПК держава `*`) */
export interface DraftRef {
  game: string
  turn: number
  phase: Phase
  power: string
}

interface Entry extends DraftRef {
  at: number
  data: DraftData
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

export const emptyDraft = (): DraftData => ({ orders: {}, betray: [], retreats: {}, builds: {}, disbands: [] })

export const isEmptyDraft = (d: DraftData): boolean =>
  !Object.keys(d.orders).length && !d.betray.length && !Object.keys(d.retreats).length && !Object.keys(d.builds).length && !d.disbands.length

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_ID
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isStr) : [])
const stringMap = (v: unknown): Record<string, string> =>
  isObj(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => isStr(e[1]))) : {}

/** Лише форма наказу: тип відомий, юніт названо. Правильність перевіряє рушій і `validateOrder` під час здачі */
function parseOrders(v: unknown): Record<string, Order> {
  if (!isObj(v)) return {}
  const out: Record<string, Order> = {}
  for (const [id, o] of Object.entries(v)) {
    if (isObj(o) && o['unit'] === id && ORDER_TYPES.includes(o['type'] as Order['type'])) out[id] = o as unknown as Order
  }
  return out
}

function parseEntry(v: unknown): Entry | null {
  if (!isObj(v) || !isStr(v['game']) || !isStr(v['power']) || !Number.isInteger(v['turn']) || !PHASES.includes(v['phase'] as Phase) || typeof v['at'] !== 'number') return null
  const d = isObj(v['data']) ? v['data'] : {}
  const data: DraftData = { orders: parseOrders(d['orders']), betray: strings(d['betray']), retreats: stringMap(d['retreats']), builds: stringMap(d['builds']), disbands: strings(d['disbands']) }
  return { game: v['game'], power: v['power'], turn: v['turn'] as number, phase: v['phase'] as Phase, at: v['at'], data }
}

function readEntries(storage: Storage): Entry[] {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? 'null') as unknown
    if (!isObj(raw) || raw['v'] !== 1 || !Array.isArray(raw['entries'])) return []
    return raw['entries'].flatMap((e) => parseEntry(e) ?? [])
  } catch {
    return []
  }
}

function writeEntries(storage: Storage, entries: Entry[]): void {
  try {
    storage.setItem(KEY, JSON.stringify({ v: 1, entries }))
  } catch {
    // сховище недоступне чи переповнене: без чернеток гра йде далі
  }
}

const sameSlot = (a: DraftRef, b: DraftRef): boolean => a.game === b.game && a.turn === b.turn && a.phase === b.phase && a.power === b.power

/** Чернетка цієї гри, ходу, фази й держави або null */
export function loadDraft(storage: Storage, ref: DraftRef): DraftData | null {
  return readEntries(storage).find((e) => sameSlot(e, ref))?.data ?? null
}

/**
 * Зберігає чернетку (порожня стирає запис), прибирає записи цієї гри за інші ходи й фази
 * та лишає не більше `MAX_DRAFT_GAMES` ігор, найновіших.
 */
export function saveDraft(storage: Storage, ref: DraftRef, data: DraftData, now = Date.now()): void {
  const kept = readEntries(storage).filter((e) => e.game !== ref.game || (e.turn === ref.turn && e.phase === ref.phase && e.power !== ref.power))
  const entries = isEmptyDraft(data) ? kept : [...kept, { ...ref, at: now, data }]
  const newest = new Map<string, number>()
  for (const e of entries) newest.set(e.game, Math.max(newest.get(e.game) ?? 0, e.at))
  const games = new Set([...newest].sort((a, b) => b[1] - a[1]).slice(0, MAX_DRAFT_GAMES).map(([g]) => g))
  writeEntries(storage, entries.filter((e) => games.has(e.game)))
}

/** Відкидає з чернетки те, чого в стані вже нема (юніти вибули, відступів нема) і чужі накази */
export function pruneDraft(state: GameState, data: DraftData, power?: string): DraftData {
  const owned = new Set(state.units.filter((u) => !power || u.owner === power).map((u) => u.id))
  const retreating = new Set(state.retreats.map((r) => r.unit.id))
  return {
    orders: Object.fromEntries(Object.entries(data.orders).filter(([id]) => owned.has(id))),
    betray: data.betray,
    retreats: Object.fromEntries(Object.entries(data.retreats).filter(([id]) => retreating.has(id))),
    builds: data.builds,
    disbands: data.disbands.filter((id) => owned.has(id))
  }
}

/** Стабільний ключ мережевої гри з коду запрошення. Сам код містить пароль, тож у сховище йде лише його хеш */
export function inviteGameKey(invite: string): string {
  // cyrb53: короткий негрошовий хеш, достатній для розрізнення ігор
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (const ch of invite.trim()) {
    const c = ch.codePointAt(0) as number
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return `net:${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`
}
