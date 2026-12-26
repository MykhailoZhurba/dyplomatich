import type { GameMap, PowerId } from '../core'
import { buildSlots, formStatus } from '../core'
import type { ChatMessage, PlayerView } from '../shared/protocol'
import { can } from '../shared/roles'

/** Подія, про яку варто сповістити гравця, коли вікно не у фокусі */
export type NotifyEvent =
  | { kind: 'phase'; turn: number; phase: 'move' | 'retreat' | 'form' }
  | { kind: 'over' }
  | { kind: 'last' }
  | { kind: 'deadline' }
  /** Лише ведучому: останні накази здано */
  | { kind: 'allIn' }
  | { kind: 'chat'; from: PowerId; text: string }

/** За скільки до дедлайну попереджаємо */
export const DEADLINE_WARN_MS = 3600_000
/** Приватні повідомлення старші за це вважаємо історією чату (її хост шле при вході), а не новими */
export const FRESH_CHAT_MS = 30_000

const phaseKey = (v: PlayerView): string => `${v.state.turn}:${v.state.phase}`

/** Чи має ця держава щось здати в поточній фазі (так само, як це рахує хост) */
function needsInput(map: GameMap, v: PlayerView, power: PowerId): boolean {
  const s = v.state
  if (s.winners.length || s.eliminated.includes(power)) return false
  switch (s.phase) {
    case 'move':
      return s.units.some((u) => u.owner === power)
    case 'retreat':
      return s.retreats.some((r) => r.unit.owner === power)
    case 'form': {
      const st = formStatus(s, power)
      return st.excess > 0 || (st.room > 0 && buildSlots(map, s, power).length > 0)
    }
    default:
      return false
  }
}

/** Чи здаєте накази саме ви: радникам і міністрам про здачу не нагадуємо */
const commands = (v: PlayerView): boolean => {
  const me = v.players.find((p) => p.id === v.you)
  return !me || can(me, 'army')
}

/** Держави з гравцем чи ботом, які мають здати щось і ще не здали */
export function pendingPowers(map: GameMap, v: PlayerView): PowerId[] {
  const held = new Set<PowerId>([...v.players.flatMap((p) => (p.power ? [p.power] : [])), ...v.bots.map((b) => b.power)])
  return [...held].filter((pw) => needsInput(map, v, pw) && !v.submitted.includes(pw))
}

/** Ведучому: у цій фазі щойно здав останній, кого чекали */
const leaderEvents = (prev: PlayerView, next: PlayerView, map: GameMap): NotifyEvent[] =>
  phaseKey(prev) === phaseKey(next) && !next.state.winners.length && pendingPowers(map, prev).length > 0 && pendingPowers(map, next).length === 0
    ? [{ kind: 'allIn' }]
    : []

/** Події, які видно з переходу від попереднього вигляду до нового. Перший вигляд подій не дає */
export function detectViewEvents(prev: PlayerView | null, next: PlayerView, map: GameMap): NotifyEvent[] {
  const me = next.yourPower
  if (prev && next.started && prev.started && next.players.some((p) => p.id === next.you && p.leader)) return leaderEvents(prev, next, map)
  if (!prev || !me || !next.started || !prev.started) return []
  const out: NotifyEvent[] = []
  if (next.state.winners.length > 0) return prev.state.winners.length > 0 ? [] : [{ kind: 'over' }]
  const phase = next.state.phase
  if (phaseKey(prev) !== phaseKey(next)) {
    if ((phase === 'move' || phase === 'retreat' || phase === 'form') && needsInput(map, next, me)) out.push({ kind: 'phase', turn: next.state.turn, phase })
    return out
  }
  if (!commands(next)) return out
  const before = pendingPowers(map, prev)
  const after = pendingPowers(map, next)
  if (before.length > 1 && before.includes(me) && after.length === 1 && after[0] === me) out.push({ kind: 'last' })
  return out
}

/** Попередження про дедлайн: лишилось не більше години, гравець ще не здав, для цього дедлайну ще не попереджали */
export function deadlineWarning(map: GameMap, v: PlayerView, hostNow: number, warnedAt: number | null): NotifyEvent | null {
  const d = v.deadline
  const me = v.yourPower
  if (!d || !me || !v.started || !commands(v) || d.at === warnedAt) return null
  const left = d.at - hostNow
  if (left <= 0 || left > DEADLINE_WARN_MS) return null
  return pendingPowers(map, v).includes(me) ? { kind: 'deadline' } : null
}

/** Нові приватні повідомлення мені: не мої, ще не показані, не з історії чату */
export function freshPrivateMessages(messages: ChatMessage[], me: PowerId | null, seen: ReadonlySet<number>, hostNow: number, you?: string): ChatMessage[] {
  if (!me) return []
  return messages.filter((m) => m.to === me && (m.from !== me || (!!m.by && m.by.id !== you)) && !seen.has(m.id) && hostNow - m.at <= FRESH_CHAT_MS)
}

/** Різниця годинників: додайте її до свого `Date.now()`, щоб отримати час хоста */
export const clockOffset = (hostNow: number | undefined, localNow: number): number => (hostNow === undefined ? 0 : hostNow - localNow)

/** Скільки лишилось до дедлайну у вигляді «1 д 03:05» (`dayWord` це «д») чи «2:03:09»; після дедлайну null */
export function formatLeft(ms: number, dayWord: string): string | null {
  if (ms <= 0) return null
  const total = Math.floor(ms / 1000)
  const days = Math.floor(total / 86400)
  const h = Math.floor((total % 86400) / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return days > 0 ? `${days} ${dayWord} ${two(h)}:${two(m)}` : `${h}:${two(m)}:${two(s)}`
}
