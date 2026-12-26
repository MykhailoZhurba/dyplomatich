import { describe, expect, it } from 'vitest'
import { stateWith, testMap } from '../core/testkit'
import type { GameState } from '../core'
import type { ChatMessage, PlayerView } from '../shared/protocol'
import { clockOffset, deadlineWarning, detectViewEvents, formatLeft, freshPrivateMessages, pendingPowers, DEADLINE_WARN_MS } from './notify'

const base: GameState = stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p4'], ['c', 'R', 'army', 'r1']])

const view = (patch: Partial<PlayerView> = {}, state: Partial<GameState> = {}): PlayerView => ({
  you: 'p1',
  mapId: 'test',
  yourPower: 'P',
  players: [{ id: 'p1', name: 'A', power: 'P', connected: true }, { id: 'p2', name: 'B', power: 'Q', connected: true }, { id: 'p3', name: 'C', power: 'R', connected: true }],
  started: true,
  bots: [],
  state: { ...base, ...state },
  submitted: [],
  myOrders: [],
  myBetray: [],
  myRetreats: [],
  myForm: null,
  log: [],
  ...patch
})

describe('pendingPowers', () => {
  it('рахує держави з гравцем, які ще не здали накази', () => {
    expect(pendingPowers(testMap, view({ submitted: ['Q'] })).sort()).toEqual(['P', 'R'])
  })

  it('враховує ботів, але не вибулі й не зайняті державою без юнітів', () => {
    const v = view({ players: [{ id: 'p1', name: 'A', power: 'P', connected: true }], bots: [{ power: 'Q', level: 'easy' }, { power: 'R', level: 'easy' }] }, { eliminated: ['R'] })
    expect(pendingPowers(testMap, v).sort()).toEqual(['P', 'Q'])
    expect(pendingPowers(testMap, view({ players: [{ id: 'p1', name: 'A', power: 'P', connected: true }] }, { units: [] }))).toEqual([])
  })
})

describe('detectViewEvents', () => {
  it('перший вигляд і гра до старту подій не дають', () => {
    expect(detectViewEvents(null, view(), testMap)).toEqual([])
    expect(detectViewEvents(view({ started: false }), view({ started: false }), testMap)).toEqual([])
  })

  it('глядач без держави не отримує подій', () => {
    const next = view({ yourPower: null }, { turn: 2 })
    expect(detectViewEvents(view({ yourPower: null }), next, testMap)).toEqual([])
  })

  it('новий хід, у якому треба віддати накази', () => {
    expect(detectViewEvents(view(), view({}, { turn: 2 }), testMap)).toEqual([{ kind: 'phase', turn: 2, phase: 'move' }])
  })

  it('фаза відступу цікавить лише того, чиї юніти вибито', () => {
    const retreats = [{ unit: { id: 'a', owner: 'P', type: 'army' as const, at: 'p1', name: 'a' }, from: ['p0'] }] as unknown as GameState['retreats']
    const mine = view({}, { phase: 'retreat', retreats })
    expect(detectViewEvents(view(), mine, testMap)).toEqual([{ kind: 'phase', turn: 1, phase: 'retreat' }])
    const other = view({ yourPower: 'Q', you: 'p2' }, { phase: 'retreat', retreats })
    expect(detectViewEvents(view({ yourPower: 'Q', you: 'p2' }), other, testMap)).toEqual([])
  })

  it('ФОРМ без чого здавати мовчить', () => {
    const next = view({}, { phase: 'form', scSnapshot: { P: 1, Q: 1, R: 1 } })
    expect(detectViewEvents(view(), next, testMap)).toEqual([])
  })

  it('ФОРМ з правом будувати сповіщає', () => {
    const next = view({}, { phase: 'form', scSnapshot: { P: 2, Q: 1, R: 1 }, owners: { ...base.owners, p2: 'P' } })
    expect(detectViewEvents(view(), next, testMap)).toEqual([{ kind: 'phase', turn: 1, phase: 'form' }])
  })

  it('кінець гри сповіщає один раз', () => {
    const over = view({}, { winners: ['Q'] })
    expect(detectViewEvents(view(), over, testMap)).toEqual([{ kind: 'over' }])
    expect(detectViewEvents(over, over, testMap)).toEqual([])
  })

  it('«лишились лише ви», коли здав передостанній', () => {
    const before = view({ submitted: ['Q'] })
    const after = view({ submitted: ['Q', 'R'] })
    expect(detectViewEvents(before, after, testMap)).toEqual([{ kind: 'last' }])
    expect(detectViewEvents(after, after, testMap)).toEqual([])
  })

  it('не сповіщає, якщо ви самі здали або лишається хтось ще', () => {
    expect(detectViewEvents(view({ submitted: ['Q'] }), view({ submitted: ['Q', 'P'] }), testMap)).toEqual([])
    expect(detectViewEvents(view(), view({ submitted: ['Q'] }), testMap)).toEqual([])
  })

  it('«лишились лише ви» не спрацьовує, коли боти здали одразу на початку фази', () => {
    const prev = view({ players: [{ id: 'p1', name: 'A', power: 'P', connected: true }], bots: [{ power: 'Q', level: 'easy' }] })
    const next = { ...prev, submitted: ['Q'], state: { ...prev.state, turn: 2 } }
    expect(detectViewEvents(prev, next, testMap).map((e) => e.kind)).toEqual(['phase'])
  })
})

describe('deadlineWarning', () => {
  const HOUR = DEADLINE_WARN_MS
  it('попереджає за годину, поки ви не здали, і лише раз на дедлайн', () => {
    const v = view({ deadline: { at: 10 * HOUR, auto: false } })
    expect(deadlineWarning(testMap, v, 10 * HOUR - HOUR - 1, null)).toBeNull()
    expect(deadlineWarning(testMap, v, 10 * HOUR - HOUR, null)).toEqual({ kind: 'deadline' })
    expect(deadlineWarning(testMap, v, 10 * HOUR - 60_000, 10 * HOUR)).toBeNull()
    expect(deadlineWarning(testMap, v, 10 * HOUR + 1, null)).toBeNull()
  })

  it('мовчить, якщо ви вже здали або дедлайну немає', () => {
    const v = view({ deadline: { at: 10 * HOUR, auto: false }, submitted: ['P'] })
    expect(deadlineWarning(testMap, v, 10 * HOUR - 60_000, null)).toBeNull()
    expect(deadlineWarning(testMap, view(), 0, null)).toBeNull()
  })
})

describe('freshPrivateMessages', () => {
  const msg = (id: number, from: string, to: string, at: number): ChatMessage => ({ id, from, to, at, text: 'x' })
  it('бере лише нові приватні повідомлення мені', () => {
    const ms = [msg(1, 'Q', 'P', 1000), msg(2, 'Q', 'all', 1000), msg(3, 'P', 'Q', 1000), msg(4, 'R', 'P', 1000)]
    expect(freshPrivateMessages(ms, 'P', new Set([4]), 2000).map((m) => m.id)).toEqual([1])
  })

  it('історію чату (давні повідомлення) пропускає', () => {
    expect(freshPrivateMessages([msg(1, 'Q', 'P', 1000)], 'P', new Set(), 1000 + 60_000)).toEqual([])
  })

  it('без держави нічого', () => {
    expect(freshPrivateMessages([msg(1, 'Q', 'P', 1000)], null, new Set(), 1000)).toEqual([])
  })
})

describe('годинник і відлік', () => {
  it('поправка дорівнює різниці годинників, без hostNow нуль', () => {
    expect(clockOffset(5000, 1000)).toBe(4000)
    expect(clockOffset(undefined, 1000)).toBe(0)
  })

  it('форматує залишок', () => {
    expect(formatLeft(0, 'd')).toBeNull()
    expect(formatLeft(-5, 'd')).toBeNull()
    expect(formatLeft(59_000, 'd')).toBe('0:00:59')
    expect(formatLeft(2 * 3600_000 + 3 * 60_000 + 9000, 'd')).toBe('2:03:09')
    expect(formatLeft(26 * 3600_000 + 5 * 60_000, 'd')).toBe('1 d 02:05')
  })
})

describe('ведучий', () => {
  const players = [{ id: 'h', name: 'H', power: null, connected: true, leader: true as const }, ...view().players]
  const lead = (patch: Partial<PlayerView> = {}, state: Partial<GameState> = {}) => view({ you: 'h', yourPower: null, led: true, players, ...patch }, state)

  it('дізнається, коли здав останній', () => {
    expect(detectViewEvents(lead({ submitted: ['P', 'Q'] }), lead({ submitted: ['P', 'Q', 'R'] }), testMap)).toEqual([{ kind: 'allIn' }])
  })

  it('мовчить, поки когось чекають, і після зміни фази', () => {
    expect(detectViewEvents(lead(), lead({ submitted: ['P'] }), testMap)).toEqual([])
    expect(detectViewEvents(lead({ submitted: ['P', 'Q'] }), lead({ submitted: ['P', 'Q', 'R'] }, { turn: 2 }), testMap)).toEqual([])
  })

  it('отримує приватні повідомлення, а власні новими не є', () => {
    const msg = (id: number, from: string, to: string): ChatMessage => ({ id, from, to, at: 0, text: 'т' })
    expect(freshPrivateMessages([msg(1, 'P', 'host'), { ...msg(2, 'host', 'P'), leader: true }], 'host', new Set(), 0).map((m) => m.id)).toEqual([1])
  })
})
