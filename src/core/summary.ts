import type { Alliance, GameMap, GameState, Node, Order, Phase, PowerId, ProvinceId, Unit, UnitType } from './types'
import { provOf } from './map'
import { isConvoyMove } from './validate'
import type { MoveResult } from './resolve/move'

export type SummaryKind =
  | 'victory'
  | 'eliminated'
  | 'allianceBroken'
  | 'dislodged'
  | 'failed'
  | 'destroyed'
  | 'captured'
  | 'painted'
  | 'built'
  | 'disbanded'
  | 'retreat'
  | 'move'

/** Порядок показу: найважливіше першим. За ним же обрізається завеликий підсумок */
export const SUMMARY_KIND_ORDER: readonly SummaryKind[] = [
  'victory', 'eliminated', 'allianceBroken', 'dislodged', 'failed', 'destroyed', 'captured', 'painted', 'built', 'disbanded', 'retreat', 'move'
]

/** Чому не виконано власний наказ. Для чужих юнітів причин у підсумку немає (таємниця наказів) */
export type FailReason =
  /** Юніт атакували, тож його наказ збито */
  | 'cut'
  /** Наказ був невалідний, юніт стоїть */
  | 'invalid'
  /** Мув не вдався: туди йшов хтось рівний чи сильніший, або там сильніший захист */
  | 'bounced'
  /** Мув через конвой не відбувся: ланцюг флотів порвано або висадку відбито */
  | 'convoy'
  /** Переміщення не відбулось: ціль зайнята чи туди йде ще хтось */
  | 'blocked'

export interface SummaryUnit {
  id: string
  type: UnitType
  name: string
}

export interface SummaryEvent {
  kind: SummaryKind
  /** Держава, якої стосується подія: власник юніта, новий власник провінції, вибула, зрадник */
  power?: PowerId
  /** Друга держава: хто вибив юніт, у кого забрали провінцію, з ким розірвано союз */
  other?: PowerId | null
  unit?: SummaryUnit
  /** Провінція, власник якої змінився (`captured`, `painted`) */
  province?: ProvinceId
  /** Звідки (вузол) і куди (вузол) */
  from?: Node
  to?: Node
  /** Провінція, звідки прийшла атака на вибитий юніт */
  attackFrom?: ProvinceId
  reason?: FailReason
  /** Тип наказу, який не вдався */
  order?: Order['type']
  winners?: PowerId[]
  /** Перемога завершилась нічиєю (ліміт ходів чи згода) */
  drawn?: true
}

/**
 * Провінції події: за першою карта підсвічується й центрується; за ними ж працює фільтр видимості.
 * Не зберігаються в події, а рахуються з її полів, щоб підсумок лишався малим у мережі.
 */
export function eventProvinces(e: SummaryEvent): ProvinceId[] {
  const at = (n: Node | undefined): ProvinceId[] => (n ? [provOf(n)] : [])
  switch (e.kind) {
    case 'move':
    case 'retreat':
      return [...at(e.to), ...at(e.from)]
    case 'dislodged':
      return [...at(e.from), ...(e.attackFrom ? [e.attackFrom] : [])]
    case 'failed':
      return [...at(e.from), ...at(e.to)]
    case 'built':
      return at(e.to)
    case 'destroyed':
    case 'disbanded':
      return at(e.from)
    case 'captured':
    case 'painted':
      return e.province ? [e.province] : []
    default:
      return []
  }
}

/** Підсумок розрахунку: одна фаза, чи кілька поспіль одного ходу (ХІД і ПОФАРБУВАННЯ) */
export interface TurnSummary {
  turn: number
  /** Остання фаза, яка увійшла до підсумку */
  phase: Phase
  events: SummaryEvent[]
  /** Скільки подій відкинуто через обмеження розміру */
  more?: number
}

/** Найбільше подій в одному підсумку: кадр реле обмежений (70 КБ) */
export const MAX_SUMMARY_EVENTS = 80

const PHASE_RANK: Record<Phase, number> = { move: 0, retreat: 1, paint: 2, form: 3 }

type Visible = (province: ProvinceId) => boolean

const sumUnit = (u: Unit): SummaryUnit => ({ id: u.id, type: u.type, name: u.name })

const pairKey = (x: Alliance): string => `${x.a}|${x.b}`

/** Рух, вибиті юніти й власні невдалі накази фази ХІД */
function moveEvents(before: GameState, after: GameState, result: MoveResult | undefined, map: GameMap, detail: (owner: PowerId) => boolean): SummaryEvent[] {
  const out: SummaryEvent[] = []
  const now = new Map(after.units.map((u) => [u.id, u]))
  const dislodged = new Map(after.retreats.map((r) => [r.unit.id, r]))
  for (const u of before.units) {
    const d = dislodged.get(u.id)
    const a = now.get(u.id)
    if (d) {
      const by = after.units.find((x) => provOf(x.at) === provOf(u.at) && x.owner !== u.owner) ?? after.units.find((x) => provOf(x.at) === provOf(u.at))
      out.push({ kind: 'dislodged', power: u.owner, other: by?.owner ?? null, unit: sumUnit(u), from: u.at, attackFrom: d.attackFrom })
      continue
    }
    if (a && a.at !== u.at) {
      out.push({ kind: 'move', power: u.owner, unit: sumUnit(a), from: u.at, to: a.at })
      continue
    }
    const r = result?.report[u.id]
    if (!r || !detail(u.owner)) continue
    const failed = failure(map, u, r)
    if (failed) out.push({ kind: 'failed', power: u.owner, unit: sumUnit(u), from: u.at, ...failed.fields })
  }
  return out
}

/** Чому наказ юніта, що не зрушив із місця, не вдався (лише для тих, чиї накази видно) */
function failure(map: GameMap, u: Unit, r: MoveResult['report'][string]): { fields: Pick<SummaryEvent, 'reason' | 'order' | 'to'> } | null {
  const o = r.order
  if (r.invalid) return { fields: { reason: 'invalid' } }
  if (o.type === 'hold') return null
  if (r.cut) return { fields: { reason: 'cut', order: o.type, ...(o.type === 'move' || o.type === 'relocate' ? { to: o.to } : {}) } }
  if (o.type === 'relocate') return r.moved ? null : { fields: { reason: 'blocked', order: 'relocate', to: o.to } }
  if (o.type === 'move') return r.moved ? null : { fields: { reason: isConvoyMove(map, u, o) ? 'convoy' : 'bounced', order: 'move', to: o.to } }
  return null
}

/** Відступ: куди пішли вибиті юніти й які знищено */
function retreatEvents(before: GameState, after: GameState): SummaryEvent[] {
  const now = new Map(after.units.map((u) => [u.id, u]))
  return before.retreats.map((r): SummaryEvent => {
    const a = now.get(r.unit.id)
    const base = { power: r.unit.owner, unit: sumUnit(r.unit), from: r.unit.at }
    return a ? { kind: 'retreat', ...base, to: a.at } : { kind: 'destroyed', ...base }
  })
}

/** Нові юніти (будівництво) і прибрані через ліміт (ФОРМ) */
function formEvents(before: GameState, after: GameState, gone: Set<PowerId>): SummaryEvent[] {
  const had = new Set(before.units.map((u) => u.id))
  const now = new Set(after.units.map((u) => u.id))
  return [
    ...after.units.filter((u) => !had.has(u.id)).map((u): SummaryEvent => ({ kind: 'built', power: u.owner, unit: sumUnit(u), to: u.at })),
    ...before.units.filter((u) => !now.has(u.id) && !gone.has(u.owner)).map((u): SummaryEvent => ({ kind: 'disbanded', power: u.owner, unit: sumUnit(u), from: u.at }))
  ]
}

/** Зміни власників: фарбування провінцій і захоплення ТЦК. Власники публічні, тож це видно всім */
function ownerEvents(map: GameMap, before: GameState, after: GameState, gone: Set<PowerId>): SummaryEvent[] {
  const out: SummaryEvent[] = []
  for (const id of Object.keys(after.owners)) {
    const from = before.owners[id] ?? null
    const to = after.owners[id] ?? null
    if (from === to) continue
    // Вибування обнуляє провінції держави: це описує окрема подія
    if (to === null && from !== null && gone.has(from)) continue
    out.push({ kind: map.provinces[id]?.supplyCenter ? 'captured' : 'painted', power: to ?? undefined, other: from, province: id })
  }
  return out
}

/** Союзи, що зникли за розрахунок (зради), крім тих, що пішли разом із вибулою державою. Видно учасникам, оголошені видно всім */
function allianceEvents(before: GameState, after: GameState, gone: Set<PowerId>, viewer: PowerId | null): SummaryEvent[] {
  const kept = new Set(after.alliances.map(pairKey))
  return before.alliances
    .filter((x) => !kept.has(pairKey(x)) && !gone.has(x.a) && !gone.has(x.b))
    .filter((x) => viewer === null || x.announced || x.a === viewer || x.b === viewer)
    .map((x): SummaryEvent => ({ kind: 'allianceBroken', power: x.a, other: x.b }))
}

/**
 * Підсумок одного розрахунку фази `before.phase` (рішення власника 2026-12-16: підсумок не розкриває таємних наказів).
 * Для чужих юнітів лише те, що видно з карти (хто куди пішов, кого вибито й звідки атакували, зміни власників,
 * будівництво, вибування); повні причини невдач (наказ збито, мув відбито, наказ невалідний) лише для юнітів `viewer`.
 * `viewer` = null: повна картина для всіх (локальна гра на одному ПК). `visible`: туман війни, подія без жодної видимої провінції відкидається.
 */
export function summarizePhase(
  map: GameMap,
  before: GameState,
  after: GameState,
  result?: MoveResult,
  viewer: PowerId | null = null,
  visible: Visible = () => true
): SummaryEvent[] {
  const phase = before.phase
  const gone = new Set(after.eliminated.filter((p) => !before.eliminated.includes(p)))
  const detail = (owner: PowerId): boolean => viewer === null || owner === viewer
  const events: SummaryEvent[] = [
    ...(phase === 'move' ? moveEvents(before, after, result, map, detail) : []),
    ...(phase === 'retreat' ? retreatEvents(before, after) : []),
    ...(phase === 'form' ? formEvents(before, after, gone) : []),
    ...ownerEvents(map, before, after, gone),
    ...allianceEvents(before, after, gone, viewer),
    ...[...gone].map((p): SummaryEvent => ({ kind: 'eliminated', power: p })),
    ...(after.winners.length && !before.winners.length ? [{ kind: 'victory', winners: after.winners, ...(after.drawn ? { drawn: true as const } : {}) } satisfies SummaryEvent] : [])
  ]
  const rank = (e: SummaryEvent): number => SUMMARY_KIND_ORDER.indexOf(e.kind)
  return events
    .filter((e) => {
      const at = eventProvinces(e)
      return at.length === 0 || at.some(visible)
    })
    .map((e, i) => ({ e, i }))
    .sort((x, y) => rank(x.e) - rank(y.e) || x.i - y.i)
    .map((x) => x.e)
}

/** Чи продовжує розрахунок фази `phase` ходу `turn` показаний підсумок (той самий хід, пізніша фаза) */
export function continuesSummary(prev: Pick<TurnSummary, 'turn' | 'phase'> | null, turn: number, phase: Phase): boolean {
  return prev !== null && prev.turn === turn && PHASE_RANK[phase] > PHASE_RANK[prev.phase]
}

/**
 * Додає події нової фази до показаного підсумку, якщо це продовження того ж ходу
 * (ХІД, потім ВІДСТУП, ПОФАРБУВАННЯ чи ФОРМ); інакше починає новий підсумок. Занадто довгий список обрізається з кінця.
 */
export function appendSummary(prev: TurnSummary | null, turn: number, phase: Phase, events: SummaryEvent[]): TurnSummary {
  const chained = continuesSummary(prev, turn, phase)
  const all = chained && prev ? [...prev.events, ...events] : events
  const rank = (e: SummaryEvent): number => SUMMARY_KIND_ORDER.indexOf(e.kind)
  const sorted = all.map((e, i) => ({ e, i })).sort((x, y) => rank(x.e) - rank(y.e) || x.i - y.i).map((x) => x.e)
  const more = (chained && prev ? (prev.more ?? 0) : 0) + Math.max(0, sorted.length - MAX_SUMMARY_EVENTS)
  return { turn, phase, events: sorted.slice(0, MAX_SUMMARY_EVENTS), ...(more ? { more } : {}) }
}
