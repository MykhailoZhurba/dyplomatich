import { describe, expect, it } from 'vitest'
import { acceptAlliance, proposeAlliance, type GameState, type Order } from '../core'
import { stateWith, testMap, type U } from '../core/testkit'
import { answerHelp, applyPledges, type BotPlan } from './help'

const allied = (units: U[]): GameState => acceptAlliance(proposeAlliance(stateWith(units), 'P', 'Q'), 'Q', 'P')
const input = (state: GameState) => ({ map: testMap, power: 'Q', state, seed: 1 })
const idle: BotPlan = { orders: [], betray: [] }

describe('answerHelp', () => {
  it('an ally supports the attack with a free unit next to the target', () => {
    const s = allied([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p3'], ['r', 'R', 'army', 'p0']])
    expect(answerHelp(input(s), { from: 'P', unit: 'p', to: 'p0' }, idle)).toEqual({ reply: 'yes', order: { type: 'supportMove', unit: 'q', target: 'p' } })
  })

  it('supports the defence of the asking unit', () => {
    const s = allied([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p6']])
    expect(answerHelp(input(s), { from: 'P', unit: 'p' }, idle)).toEqual({ reply: 'yes', order: { type: 'supportHold', unit: 'q', target: 'p' } })
  })

  it('refuses a power it has no alliance with', () => {
    const s = stateWith([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p3']])
    expect(answerHelp(input(s), { from: 'P', unit: 'p', to: 'p0' }, idle).reply).toBe('notAlly')
  })

  it('does not give up a unit that is moving', () => {
    const s = allied([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p3']])
    const plan: BotPlan = { orders: [{ type: 'move', unit: 'q', to: 'p4' }], betray: [] }
    expect(answerHelp(input(s), { from: 'P', unit: 'p', to: 'p0' }, plan)).toEqual({ reply: 'no', order: null })
  })

  it('does not help to attack its own unit or its own province', () => {
    const own = allied([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p3'], ['q2', 'Q', 'army', 'p0']])
    expect(answerHelp(input(own), { from: 'P', unit: 'p', to: 'p0' }, idle).reply).toBe('no')
    const province = { ...allied([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p3']]), owners: { p0: 'Q' } }
    expect(answerHelp(input(province), { from: 'P', unit: 'p', to: 'p0' }, idle).reply).toBe('no')
  })

  it('promises but gives no order when it betrays the asker this turn', () => {
    const s = allied([['p', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p3']])
    expect(answerHelp(input(s), { from: 'P', unit: 'p', to: 'p0' }, { orders: [], betray: ['P'] })).toEqual({ reply: 'yes', order: null })
  })

  it('prefers a holding unit and skips units already promised', () => {
    const s = allied([['p', 'P', 'army', 'p1'], ['a', 'Q', 'army', 'p3'], ['b', 'Q', 'army', 'p6']])
    const plan: BotPlan = { orders: [{ type: 'supportHold', unit: 'a', target: 'b' }], betray: [] }
    const req = { from: 'P', unit: 'p', to: 'p0' }
    expect(answerHelp(input(s), req, plan).order?.unit).toBe('b')
    expect(answerHelp(input(s), req, plan, new Set(['b'])).order?.unit).toBe('a')
  })
})

describe('applyPledges', () => {
  const support: Order = { type: 'supportMove', unit: 'q', target: 'p' }
  const plan: Order[] = [{ type: 'move', unit: 'q', to: 'p4' }]

  it('uses the promised order when the asker went where it said', () => {
    const orders = [...plan, { type: 'move', unit: 'p', to: 'p0' } as Order]
    expect(applyPledges(orders, [{ req: { from: 'P', unit: 'p', to: 'p0' }, order: support }])).toContainEqual(support)
  })

  it('keeps the bot plan when the asker went elsewhere', () => {
    const orders = [...plan, { type: 'move', unit: 'p', to: 'p2' } as Order]
    expect(applyPledges(orders, [{ req: { from: 'P', unit: 'p', to: 'p0' }, order: support }])).toContainEqual(plan[0])
  })

  it('a defence pledge holds only while the asker stays', () => {
    const hold: Order = { type: 'supportHold', unit: 'q', target: 'p' }
    const pledge = { req: { from: 'P', unit: 'p' }, order: hold }
    expect(applyPledges(plan, [pledge])).toContainEqual(hold)
    expect(applyPledges([...plan, { type: 'relocate', unit: 'p', to: 'p2' }], [pledge])).toContainEqual(plan[0])
  })
})
