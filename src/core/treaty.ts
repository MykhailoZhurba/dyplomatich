import type { GameMap, GameState, Order, PowerId, ProvinceId } from './types'
import { provOf } from './map'
import type { MoveResult } from './resolve/move'

/** Пункт договору. Гра нічого не забороняє: вона лише помічає порушення (CLAUDE.md, 2.8, «Договори») */
export type Clause =
  /** Не нападати й не заходити на землі партнера до ходу `until` включно */
  | { t: 'nonAggression'; until: number }
  /** Провінція `province` за державою `by`: інша сторона не заходить і не захоплює її */
  | { t: 'claim'; province: ProvinceId; by: PowerId }

export interface TreatyViolation {
  turn: number
  by: PowerId
  clause: Clause
}

/** Договір двох держав. `a` < `b` за алфавітом. Союзу не потребує. Таємний, доки одна зі сторін не оголосить */
export interface Treaty {
  id: number
  a: PowerId
  b: PowerId
  clauses: Clause[]
  announced: boolean
  proposedBy: PowerId
  /** `proposed`: чекає відповіді другої сторони */
  status: 'proposed' | 'active'
  /** Хід, коли договір запропоновано (для чинного: коли прийнято) */
  since: number
  violations: TreatyViolation[]
}

export const MAX_CLAUSES = 5
/** Скільки договорів (чинних і запропонованих разом) може бути в однієї пари */
export const MAX_TREATIES_PER_PAIR = 10
/** Ненапад не може діяти далі за стільки ходів уперед */
export const MAX_NON_AGGRESSION_SPAN = 200
/** Скільки порушень пам'ятає один договір */
const MAX_VIOLATIONS = 20

const pair = (x: PowerId, y: PowerId): [PowerId, PowerId] => (x < y ? [x, y] : [y, x])
const treaties = (s: GameState): Treaty[] => s.treaties ?? []
const alive = (s: GameState, p: PowerId) => !s.eliminated.includes(p)
const other = (t: Treaty, p: PowerId): PowerId => (t.a === p ? t.b : t.a)
const isParty = (t: Treaty, p: PowerId): boolean => t.a === p || t.b === p
const withTreaties = (s: GameState, list: Treaty[], extra: Partial<GameState> = {}): GameState => ({ ...s, ...extra, treaties: list })
const clauseKey = (c: Clause): string => (c.t === 'nonAggression' ? `n${c.until}` : `c${c.province}|${c.by}`)

/** Перевіряє пункти й повертає їх у чистому вигляді (без зайвих полів). Помилка: кидає виняток */
export function validateClauses(map: GameMap, state: GameState, a: PowerId, b: PowerId, raw: readonly Clause[]): Clause[] {
  if (raw.length === 0) throw new Error('У договорі немає пунктів')
  if (raw.length > MAX_CLAUSES) throw new Error(`У договорі не більше ${MAX_CLAUSES} пунктів`)
  const out: Clause[] = raw.map((c) => {
    if (c.t === 'nonAggression') {
      if (!Number.isInteger(c.until) || c.until < state.turn || c.until > state.turn + MAX_NON_AGGRESSION_SPAN) throw new Error('Некоректний термін ненападу')
      return { t: 'nonAggression', until: c.until }
    }
    const p = map.provinces[c.province]
    if (!p || p.type === 'water' || p.impassable) throw new Error('Така провінція не підходить для договору')
    if (c.by !== a && c.by !== b) throw new Error('Провінція має належати одній зі сторін договору')
    return { t: 'claim', province: c.province, by: c.by }
  })
  if (new Set(out.map(clauseKey)).size !== out.length) throw new Error('Пункти договору повторюються')
  return out
}

/** Запропонувати договір. Така сама пропозиція від цієї ж держави вдруге нічого не змінює */
export function proposeTreaty(map: GameMap, state: GameState, from: PowerId, to: PowerId, clauses: readonly Clause[]): GameState {
  if (from === to) throw new Error('Не можна укласти договір із собою')
  if (!map.powers.includes(from) || !map.powers.includes(to)) throw new Error('Такої держави немає')
  if (!alive(state, from) || !alive(state, to)) throw new Error('Держава вибула')
  const [a, b] = pair(from, to)
  const clean = validateClauses(map, state, a, b, clauses)
  const key = clean.map(clauseKey).sort().join(',')
  const between = treaties(state).filter((t) => t.a === a && t.b === b)
  if (between.some((t) => t.status === 'proposed' && t.proposedBy === from && t.clauses.map(clauseKey).sort().join(',') === key)) return state
  if (between.length >= MAX_TREATIES_PER_PAIR) throw new Error('Забагато договорів із цією державою')
  const id = Math.max(state.nextTreatyId ?? 1, ...treaties(state).map((t) => t.id + 1))
  const treaty: Treaty = { id, a, b, clauses: clean, announced: false, proposedBy: from, status: 'proposed', since: state.turn, violations: [] }
  return withTreaties(state, [...treaties(state), treaty], { nextTreatyId: id + 1 })
}

const find = (state: GameState, id: number): Treaty => {
  const t = treaties(state).find((x) => x.id === id)
  if (!t) throw new Error('Такого договору немає')
  return t
}
const replace = (state: GameState, t: Treaty): GameState => withTreaties(state, treaties(state).map((x) => (x.id === t.id ? t : x)))

/** Друга сторона приймає: договір стає чинним і таємним */
export function acceptTreaty(state: GameState, who: PowerId, id: number): GameState {
  const t = find(state, id)
  if (t.status !== 'proposed' || !isParty(t, who) || t.proposedBy === who) throw new Error('Такої пропозиції договору немає')
  if (!alive(state, t.a) || !alive(state, t.b)) throw new Error('Держава вибула')
  return replace(state, { ...t, status: 'active', since: state.turn })
}

export function declineTreaty(state: GameState, who: PowerId, id: number): GameState {
  const t = find(state, id)
  if (t.status !== 'proposed' || !isParty(t, who) || t.proposedBy === who) throw new Error('Такої пропозиції договору немає')
  return withTreaties(state, treaties(state).filter((x) => x.id !== id))
}

/** Скасувати може будь-яка сторона в будь-який момент (пропозицію чи чинний договір), як розірвати союз */
export function cancelTreaty(state: GameState, who: PowerId, id: number): GameState {
  const t = find(state, id)
  if (!isParty(t, who)) throw new Error('Це не ваш договір')
  return withTreaties(state, treaties(state).filter((x) => x.id !== id))
}

/** Оголосити чинний договір усім може будь-яка зі сторін */
export function announceTreaty(state: GameState, who: PowerId, id: number): GameState {
  const t = find(state, id)
  if (!isParty(t, who)) throw new Error('Це не ваш договір')
  if (t.status !== 'active') throw new Error('Оголосити можна лише чинний договір')
  return t.announced ? state : replace(state, { ...t, announced: true })
}

/** Які договори бачить гравець: свої (зокрема пропозиції) та оголошені чинні. Адмін бачить усі */
export function visibleTreaties(state: GameState, viewer: PowerId | 'admin'): Treaty[] {
  return treaties(state).filter((t) => viewer === 'admin' || isParty(t, viewer) || (t.announced && t.status === 'active'))
}

/** Чи діє між державами ненапад на цьому ході */
export function hasNonAggression(state: GameState, x: PowerId, y: PowerId): boolean {
  const [a, b] = pair(x, y)
  return treaties(state).some((t) => t.status === 'active' && t.a === a && t.b === b && t.clauses.some((c) => c.t === 'nonAggression' && c.until >= state.turn))
}

/** З початком ходу прострочені ненапади зникають, договір без пунктів закінчується */
export function expireTreaties(state: GameState): GameState {
  if (!state.treaties?.length) return state
  const list = state.treaties
    .map((t) => ({ ...t, clauses: t.clauses.filter((c) => c.t !== 'nonAggression' || c.until >= state.turn) }))
    .filter((t) => t.clauses.length > 0)
  return withTreaties(state, list)
}

/** Договори вибулих держав зникають */
export function dropEliminatedTreaties(state: GameState): GameState {
  if (!state.treaties?.length || !state.eliminated.length) return state
  return withTreaties(state, state.treaties.filter((t) => alive(state, t.a) && alive(state, t.b)))
}

export interface FoundViolation {
  treatyId: number
  violator: PowerId
  clause: Clause
}

/**
 * Порушення за фазу: `before` це стан на початку фази, `after` після неї.
 * Ненапад перевіряємо лише для фази ХІД і лише за наказами самого порушника (мув чи сапмув, навіть невдалі й збиті):
 * хто чиї накази бачив, значення не має. Претензії на провінцію перевіряються після будь-якої фази за фактом:
 * юніт іншої сторони зайшов у провінцію чи вона перейшла до неї.
 */
export function checkTreaties(map: GameMap, before: GameState, after: GameState, orders: readonly Order[] = [], result?: MoveResult): FoundViolation[] {
  const found = new Map<string, FoundViolation>()
  const add = (t: Treaty, violator: PowerId, clause: Clause) => found.set(`${t.id}|${violator}|${clauseKey(clause)}`, { treatyId: t.id, violator, clause })
  const active = treaties(before).filter((t) => t.status === 'active')
  const byId = new Map(before.units.map((u) => [u.id, u]))
  const orderOf = new Map<string, Order>(orders.map((o) => [o.unit, o]))
  const valid = (id: string): boolean => !result?.report[id]?.invalid
  const isMoveInto = (o: Order | undefined, id: string, victim: PowerId): boolean => {
    if (!o || !valid(id) || (o.type !== 'move' && o.type !== 'relocate')) return false
    const p = provOf(o.to)
    // Переміщення ніколи не атакує, тож порушує лише входом на землі партнера
    const stood = o.type === 'move' && before.units.some((u) => u.owner === victim && provOf(u.at) === p)
    return stood || before.owners[p] === victim
  }

  if (before.phase === 'move') {
    for (const t of active) {
      for (const clause of t.clauses) {
        if (clause.t !== 'nonAggression' || clause.until < before.turn) continue
        for (const violator of [t.a, t.b]) {
          const victim = other(t, violator)
          const mine = before.units.filter((u) => u.owner === violator)
          const attacks = mine.some((u) => {
            const o = orderOf.get(u.id)
            if (isMoveInto(o, u.id, victim)) return true
            if (o?.type !== 'supportMove' || !valid(u.id)) return false
            const supported = byId.get(o.target)
            const so = supported ? orderOf.get(supported.id) : undefined
            return so?.type === 'move' && isMoveInto(so, o.target, victim)
          })
          // Вибитий юніт партнера завжди означає, що в його провінцію був мув; це лише страховка
          const dislodged = (result?.dislodged ?? []).some((d) =>
            d.unit.owner === victim && mine.some((u) => result?.report[u.id]?.moved && orderOf.get(u.id)?.type === 'move' && provOf((orderOf.get(u.id) as { to: string }).to) === provOf(d.unit.at)))
          if (attacks || dislodged) add(t, violator, clause)
        }
      }
    }
  }

  for (const t of active) {
    for (const clause of t.clauses) {
      if (clause.t !== 'claim' || !map.provinces[clause.province]) continue
      const violator = other(t, clause.by)
      const entered = after.units.some((u) => u.owner === violator && provOf(u.at) === clause.province && byId.has(u.id) && provOf((byId.get(u.id) as { at: string }).at) !== clause.province)
      const took = before.owners[clause.province] !== violator && after.owners[clause.province] === violator
      if (entered || took) add(t, violator, clause)
    }
  }
  return [...found.values()]
}

/** Записує порушення в історію договорів. Повертає лише нові (те саме порушення за той самий хід вдруге не рахується) */
export function recordViolations(state: GameState, found: readonly FoundViolation[], turn: number): { state: GameState; fresh: FoundViolation[] } {
  const fresh: FoundViolation[] = []
  let list = treaties(state)
  for (const v of found) {
    const t = list.find((x) => x.id === v.treatyId)
    if (!t) continue
    const key = clauseKey(v.clause)
    if (t.violations.some((x) => x.turn === turn && x.by === v.violator && clauseKey(x.clause) === key)) continue
    const next: Treaty = { ...t, violations: [...t.violations, { turn, by: v.violator, clause: v.clause }].slice(-MAX_VIOLATIONS) }
    list = list.map((x) => (x.id === t.id ? next : x))
    fresh.push(v)
  }
  return { state: fresh.length ? withTreaties(state, list) : state, fresh }
}
