import { describe, expect, it } from 'vitest'
import { applyMovePhase, applyPaintPhase, applyRetreatPhase, summarizePhase, type GameState, type Order, type SummaryEvent } from '../core'
import { stateWith, testMap, type U } from '../core/testkit'
import { eventStage, isReplayable, replayableIndices, stepEvent } from './eventReplay'

const mv = (unit: string, to: string): Order => ({ type: 'move', unit, to })
const atOf = (s: GameState, id: string) => s.units.find((u) => u.id === id)?.at

function played(units: U[], orders: Order[], viewer: string | null = null) {
  const before = stateWith(units)
  const { state, result } = applyMovePhase(testMap, before, orders)
  return { before, now: state, events: summarizePhase(testMap, before, state, result, viewer) }
}
const find = (events: SummaryEvent[], kind: string) => events.find((e) => e.kind === kind)!

describe('eventStage: що показати для події', () => {
  it('рух: юніт стоїть на старті й переходить у ціль, чужому юніту малюється проста стрілка', () => {
    const r = played([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p4']], [mv('a1', 'p0')])
    const stage = eventStage(testMap, r.before, r.now, find(r.events, 'move'), [])!
    expect(atOf(stage.start, 'a1')).toBe('p1')
    expect(atOf(stage.end, 'a1')).toBe('p0')
    expect(atOf(stage.start, 'q1')).toBe('p4')
    expect(stage.provinces).toEqual(['p0', 'p1'])
    expect(stage.arrows).toEqual([mv('a1', 'p0')])
  })

  it('власний наказ глядача малюється замість простої стрілки, чужі накази не потрібні', () => {
    const r = played([['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5']], [mv('a1', 'p0'), { type: 'supportHold', unit: 'a2', target: 'a1' }])
    const own: Order[] = [{ type: 'relocate', unit: 'a1', to: 'p0' }, { type: 'supportHold', unit: 'a2', target: 'a1' }, { type: 'hold', unit: 'zz' }]
    const stage = eventStage(testMap, r.before, r.now, find(r.events, 'move'), own)!
    expect(stage.arrows).toEqual([own[0], own[1]])
  })

  it('вибитий юніт: нападник стартує зі своєї початкової провінції, жертва в кінці зникає (ефект), стрілка нападника', () => {
    const r = played(
      [['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p4']],
      [mv('a1', 'p4'), { type: 'supportMove', unit: 'a2', target: 'a1' }],
      'R'
    )
    const stage = eventStage(testMap, r.before, r.now, find(r.events, 'dislodged'), [])!
    expect(atOf(stage.start, 'a1')).toBe('p3')
    expect(atOf(stage.end, 'a1')).toBe('p4')
    expect(atOf(stage.start, 'q1')).toBe('p4')
    expect(atOf(stage.end, 'q1')).toBe('p4')
    expect(stage.fx).toEqual({ q1: 'dislodged' })
    expect(stage.arrows).toEqual([mv('a1', 'p4')])
  })

  it('без дошки до розрахунку вибивання все одно показується, лише без нападника на старті', () => {
    const r = played([['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p4']], [mv('a1', 'p4'), { type: 'supportMove', unit: 'a2', target: 'a1' }])
    const stage = eventStage(testMap, null, r.now, find(r.events, 'dislodged'), [])!
    expect(stage.arrows).toEqual([])
    expect(stage.fx).toEqual({ q1: 'dislodged' })
  })

  it('невдалий власний мув: юніт стоїть на місці, б’ється об ціль, стрілка власного наказу', () => {
    const before = stateWith([['a1', 'P', 'army', 'p3'], ['q1', 'Q', 'army', 'p4']])
    const { state, result } = applyMovePhase(testMap, before, [mv('a1', 'p4')])
    const e = find(summarizePhase(testMap, before, state, result, 'P'), 'failed')
    const stage = eventStage(testMap, before, state, e, [mv('a1', 'p4')])!
    expect(atOf(stage.start, 'a1')).toBe('p3')
    expect(atOf(stage.end, 'a1')).toBe('p3')
    expect(stage.fx).toEqual({ a1: 'shake' })
    expect(stage.arrows).toEqual([mv('a1', 'p4')])
  })

  it('відступ і знищення', () => {
    const r = played([['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p4']], [mv('a1', 'p4'), { type: 'supportMove', unit: 'a2', target: 'a1' }])
    const after = applyRetreatPhase(testMap, r.now, [{ unit: 'q1', to: 'p0' }])
    const retreat = find(summarizePhase(testMap, r.now, after, undefined, null), 'retreat')
    const s1 = eventStage(testMap, r.now, after, retreat, [])!
    expect(atOf(s1.start, 'q1')).toBe('p4')
    expect(atOf(s1.end, 'q1')).toBe('p0')
    const lost = applyRetreatPhase(testMap, r.now, [])
    const destroyed = find(summarizePhase(testMap, r.now, lost, undefined, null), 'destroyed')
    const s2 = eventStage(testMap, r.now, lost, destroyed, [])!
    expect(atOf(s2.end, 'q1')).toBe('p4')
    expect(s2.fx).toEqual({ q1: 'dislodged' })
  })

  it('фарбування: на старті власник як був, у кінці новий; юніти не рухаються', () => {
    const before = stateWith([['a1', 'P', 'army', 'p0']], { phase: 'paint' })
    const after = applyPaintPhase(testMap, before)
    const e = summarizePhase(testMap, before, after, undefined, 'Q')[0]!
    const stage = eventStage(testMap, before, after, e, [])!
    expect(stage.start.owners.p0).toBeNull()
    expect(stage.end.owners.p0).toBe('P')
    expect(stage.provinces).toEqual(['p0'])
  })

  it('будівництво: на старті юніта нема, у кінці він з’являється; розформування навпаки', () => {
    const now = stateWith([['a1', 'P', 'army', 'p1']])
    const built: SummaryEvent = { kind: 'built', power: 'P', unit: { id: 'a1', type: 'army', name: 'a1' }, to: 'p1' }
    const b = eventStage(testMap, now, now, built, [])!
    expect(b.start.units).toEqual([])
    expect(atOf(b.end, 'a1')).toBe('p1')
    expect(b.fx).toEqual({ a1: 'pop' })
    const gone: SummaryEvent = { kind: 'disbanded', power: 'P', unit: { id: 'a9', type: 'army', name: 'a9' }, from: 'p2' }
    const d = eventStage(testMap, now, now, gone, [])!
    expect(atOf(d.start, 'a9')).toBe('p2')
    expect(d.fx).toEqual({ a9: 'fade' })
  })

  it('події без провінцій (союзи, вибування, перемога) на карті не показуються', () => {
    const now = stateWith([])
    for (const e of [{ kind: 'victory', winners: ['P'] }, { kind: 'eliminated', power: 'Q' }, { kind: 'allianceBroken', power: 'P', other: 'Q' }] as SummaryEvent[]) {
      expect(isReplayable(e)).toBe(false)
      expect(eventStage(testMap, now, now, e, [])).toBeNull()
    }
  })

  it('таємність: чужі накази не використовуються, навіть якщо їх передали як відсутні', () => {
    const r = played([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p4']], [mv('a1', 'p0'), { type: 'supportHold', unit: 'q1', target: 'q1' }])
    const stage = eventStage(testMap, r.before, r.now, find(r.events, 'move'), [])!
    expect(stage.arrows.every((o) => o.type === 'move')).toBe(true)
  })
})

describe('перехід між подіями', () => {
  const events: SummaryEvent[] = [{ kind: 'victory', winners: ['P'] }, { kind: 'move', power: 'P', from: 'p1', to: 'p0' }, { kind: 'allianceBroken', power: 'P', other: 'Q' }, { kind: 'painted', province: 'p0' }]

  it('пропускає події без карти', () => {
    expect(replayableIndices(events)).toEqual([1, 3])
    expect(stepEvent(events, 1, 1)).toBe(3)
    expect(stepEvent(events, 3, -1)).toBe(1)
  })

  it('за краєм списку й від неклікабельної події переходу нема', () => {
    expect(stepEvent(events, 3, 1)).toBeNull()
    expect(stepEvent(events, 1, -1)).toBeNull()
    expect(stepEvent(events, 0, 1)).toBeNull()
  })
})
