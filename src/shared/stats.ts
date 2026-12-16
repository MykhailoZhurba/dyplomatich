import { BOT_LEVELS, type BotLevel } from '../bot/types'
import { areAllied, homeScs, recordFrame, scCount, type GameMap, type GameState, type PowerId, type ReplayFrame } from '../core'

/** Статистика партій (CLAUDE.md, 3): запис кінця партії й рейтинг за нікнеймами. Чистий код, без Electron і DOM */

/** Хто тримав державу: гравець (нікнейм), бот чи ніхто (нейтральна або прибрана) */
export type Holder = { kind: 'human'; name: string } | { kind: 'bot'; level: BotLevel } | { kind: 'none' }

export interface PowerRecord {
  power: PowerId
  /** Назви з вигляду карти, щоб запис читався без самої карти */
  name?: string
  nameEn?: string
  holder: Holder
  /** ТЦК наприкінці й найбільше за партію */
  scEnd: number
  scMax: number
  /** Хід, у який держава вибула (ФОРМ цього ходу) */
  eliminatedTurn?: number
  /** Скільки союзів ця держава розірвала зрадою (розрив разом із наказами) */
  betrayals: number
  /** Найбільше ТЦК, здобутих за один ФОРМ */
  bestGain: number
}

export interface GameRecord {
  /** Хост: id слота збереження; одиночна: випадковий. За ним запис не дублюється */
  id: string
  endedAt: number
  mapId: string
  mapTitle?: string
  /** Скільки ходів зіграно */
  turns: number
  mode: 'net' | 'solo'
  drawn: boolean
  winners: PowerId[]
  powers: PowerRecord[]
}

export const MAX_HOST_RECORDS = 500
export const MAX_SOLO_RECORDS = 200
/** Файл статистики на диску не більший за це (перевіряється при читанні й запису) */
export const STATS_MAX_BYTES = 2 * 1024 * 1024

// ---------- побудова запису ----------

/** Додає зради до лічильника: рахуються лише справжні розриви наявного союзу. Пара: [хто зраджує, кого] */
export function addBetrayals(
  counts: Readonly<Record<PowerId, number>>,
  state: Pick<GameState, 'alliances'>,
  pairs: readonly (readonly [PowerId, PowerId])[]
): Record<PowerId, number> {
  const out = { ...counts }
  const seen = new Set<string>()
  for (const [from, to] of pairs) {
    const key = `${from}|${to}`
    if (seen.has(key) || !areAllied(state as GameState, from, to)) continue
    seen.add(key)
    out[from] = (out[from] ?? 0) + 1
  }
  return out
}

/** Лічильник зрад зі збереження: лише цілі невід'ємні числа для відомих держав */
export function cleanCounts(raw: unknown, powers: readonly PowerId[]): Record<PowerId, number> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const out: Record<PowerId, number> = {}
  for (const [p, n] of Object.entries(raw)) if (powers.includes(p) && typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 1e6) out[p] = n
  return out
}

export interface RecordInput {
  id: string
  endedAt: number
  mode: GameRecord['mode']
  mapId: string
  mapTitle?: string
  map: GameMap
  /** Назви держав з вигляду карти (необов'язково) */
  names?: Record<PowerId, { name: string; nameEn?: string } | undefined>
  state: GameState
  frames: readonly ReplayFrame[]
  holders: Readonly<Record<PowerId, Holder>>
  betrayals: Readonly<Record<PowerId, number>>
}

const countsOf = (map: GameMap, owners: ReplayFrame['owners']): Record<PowerId, number> =>
  Object.fromEntries(map.powers.map((p) => [p, scCount(map, owners, p)]))

/** Хід, коли держава вибула: перший кадр запису, де вона вже без рідних ТЦК, дає хід попереднього кадру (ФОРМ) */
function eliminatedTurn(map: GameMap, power: PowerId, frames: readonly ReplayFrame[], fallback: number): number {
  const homes = homeScs(map, power)
  const i = frames.findIndex((f) => homes.every((p) => f.owners[p.id] !== power))
  return i < 0 ? fallback : (frames[Math.max(0, i - 1)] as ReplayFrame).turn
}

/**
 * Запис завершеної партії. `null`, доки переможців немає.
 * Найкращий хід і максимум ТЦК беруться із запису партії (кадр на початку кожної фази): приріст за ФОРМ це різниця
 * між кадром ФОРМУ й наступним кадром. Зради рахує хост чи одиночна гра (у кадрах союзів немає).
 */
export function buildGameRecord(input: RecordInput): GameRecord | null {
  const { map, state } = input
  if (!state.winners.length) return null
  const frames = recordFrame(input.frames, state)
  const counts = frames.map((f) => countsOf(map, f.owners))
  const fallbackTurn = Math.max(1, state.turn - 1)
  const powers = map.powers.map((power): PowerRecord => {
    const series = counts.map((c) => c[power] ?? 0)
    const gains = frames.flatMap((f, i) => (f.phase === 'form' && i + 1 < frames.length ? [(series[i + 1] as number) - (series[i] as number)] : []))
    const look = input.names?.[power]
    const elim = state.eliminated.includes(power)
    return {
      power,
      ...(look ? { name: look.name, ...(look.nameEn ? { nameEn: look.nameEn } : {}) } : {}),
      holder: input.holders[power] ?? { kind: 'none' },
      scEnd: scCount(map, state.owners, power),
      scMax: Math.max(0, ...series),
      ...(elim ? { eliminatedTurn: eliminatedTurn(map, power, frames, fallbackTurn) } : {}),
      betrayals: input.betrayals[power] ?? 0,
      bestGain: Math.max(0, ...gains)
    }
  })
  return {
    id: input.id,
    endedAt: input.endedAt,
    mapId: input.mapId,
    ...(input.mapTitle ? { mapTitle: input.mapTitle } : {}),
    // Після останнього ФОРМУ лічильник ходів уже на один вперед
    turns: fallbackTurn,
    mode: input.mode,
    drawn: !!state.drawn,
    winners: [...state.winners],
    powers
  }
}

// ---------- перевірка з диска ----------

const isRec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isStr = (x: unknown, max = 128): x is string => typeof x === 'string' && x.length > 0 && x.length <= max
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 1_000_000
const MAX_POWERS = 24
const NAME_MAX = 64

function parseHolder(x: unknown): Holder | null {
  if (!isRec(x)) return null
  if (x['kind'] === 'none') return { kind: 'none' }
  if (x['kind'] === 'bot') return (BOT_LEVELS as readonly unknown[]).includes(x['level']) ? { kind: 'bot', level: x['level'] as BotLevel } : null
  return x['kind'] === 'human' && isStr(x['name'], NAME_MAX) ? { kind: 'human', name: x['name'] } : null
}

function parsePower(x: unknown): PowerRecord | null {
  if (!isRec(x) || !isStr(x['power']) || !isCount(x['scEnd']) || !isCount(x['scMax']) || !isCount(x['betrayals']) || !isCount(x['bestGain'])) return null
  const holder = parseHolder(x['holder'])
  const { name, nameEn, eliminatedTurn: elim } = x
  if (!holder || (name !== undefined && !isStr(name)) || (nameEn !== undefined && !isStr(nameEn)) || (elim !== undefined && !isCount(elim))) return null
  return {
    power: x['power'], ...(name ? { name: name as string } : {}), ...(nameEn ? { nameEn: nameEn as string } : {}), holder,
    scEnd: x['scEnd'], scMax: x['scMax'], ...(elim !== undefined ? { eliminatedTurn: elim as number } : {}), betrayals: x['betrayals'], bestGain: x['bestGain']
  }
}

/** Один запис з диска чи localStorage: форма й межі перевіряються, зайві поля відкидаються. Недійсне дає null */
export function parseRecord(x: unknown): GameRecord | null {
  if (!isRec(x) || !isStr(x['id']) || typeof x['endedAt'] !== 'number' || !Number.isFinite(x['endedAt']) || !isStr(x['mapId']) || !isCount(x['turns'])) return null
  if ((x['mode'] !== 'net' && x['mode'] !== 'solo') || typeof x['drawn'] !== 'boolean') return null
  const title = x['mapTitle']
  if (title !== undefined && !isStr(title, 80)) return null
  const { winners, powers } = x
  if (!Array.isArray(winners) || winners.length > MAX_POWERS || !winners.every((w) => isStr(w))) return null
  if (!Array.isArray(powers) || powers.length > MAX_POWERS) return null
  const list = powers.map(parsePower)
  if (list.some((p) => !p)) return null
  return { id: x['id'], endedAt: x['endedAt'], mapId: x['mapId'], ...(title ? { mapTitle: title as string } : {}), turns: x['turns'], mode: x['mode'], drawn: x['drawn'], winners: winners as string[], powers: list as PowerRecord[] }
}

/** Масив записів: недійсні відкидаються, понад `cap` лишаються найновіші. Не масив дає null */
export function parseRecords(raw: unknown, cap: number): GameRecord[] | null {
  if (!Array.isArray(raw)) return null
  return raw.flatMap((r) => parseRecord(r) ?? []).slice(-cap)
}

/** Файл `stats.json`: `{ v: 1, records }`. Інша форма дає null (файл вважається зіпсованим) */
export const parseStats = (raw: unknown): GameRecord[] | null => (isRec(raw) && raw['v'] === 1 ? parseRecords(raw['records'], MAX_HOST_RECORDS) : null)

/**
 * Додає запис: той самий id замінює старий, крім випадку, коли це та сама партія з тим самим результатом
 * (повторне відкриття завершеної гри не зсуває дату). Понад `cap` старі відкидаються.
 */
export function upsertRecord(list: readonly GameRecord[], rec: GameRecord, cap: number): GameRecord[] {
  const old = list.find((r) => r.id === rec.id)
  if (old && old.turns === rec.turns && old.drawn === rec.drawn && old.winners.join() === rec.winners.join()) return [...list]
  return [...list.filter((r) => r.id !== rec.id), rec].slice(-cap)
}

// ---------- рейтинг ----------

export interface PlayerStat {
  /** Нікнейм, як його записано в останній партії */
  name: string
  games: number
  wins: number
  draws: number
  eliminations: number
  betrayals: number
  bestGain: number
  /** Частка перемог від 0 до 1 */
  winRate: number
}

const nickKey = (name: string): string => name.trim().toLowerCase()

/**
 * Рейтинг за нікнеймами (без урахування регістру). Людина, що тримала кілька держав в одній партії, рахується один раз.
 * Перемога: її держава серед переможців, а партія не нічия; нічия: серед переможців нічиєї партії.
 * Боти й нейтральні держави в рейтинг не потрапляють. Порядок: перемоги, частка перемог, партії, нікнейм.
 */
export function aggregate(records: readonly GameRecord[]): PlayerStat[] {
  const acc = new Map<string, PlayerStat>()
  for (const r of [...records].sort((a, b) => a.endedAt - b.endedAt)) {
    const mine = new Map<string, PowerRecord[]>()
    for (const p of r.powers) if (p.holder.kind === 'human') mine.set(nickKey(p.holder.name), [...(mine.get(nickKey(p.holder.name)) ?? []), p])
    for (const [key, ps] of mine) {
      const first = ps[0] as PowerRecord
      const name = (first.holder as { name: string }).name.trim()
      const s = acc.get(key) ?? { name, games: 0, wins: 0, draws: 0, eliminations: 0, betrayals: 0, bestGain: 0, winRate: 0 }
      const won = ps.some((p) => r.winners.includes(p.power))
      acc.set(key, {
        ...s,
        name,
        games: s.games + 1,
        wins: s.wins + (won && !r.drawn ? 1 : 0),
        draws: s.draws + (won && r.drawn ? 1 : 0),
        eliminations: s.eliminations + ps.filter((p) => p.eliminatedTurn !== undefined).length,
        betrayals: s.betrayals + ps.reduce((n, p) => n + p.betrayals, 0),
        bestGain: Math.max(s.bestGain, ...ps.map((p) => p.bestGain))
      })
    }
  }
  return [...acc.values()]
    .map((s) => ({ ...s, winRate: s.games ? s.wins / s.games : 0 }))
    .sort((a, b) => b.wins - a.wins || b.winRate - a.winRate || b.games - a.games || a.name.localeCompare(b.name))
}
