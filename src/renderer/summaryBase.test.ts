import { describe, expect, it } from 'vitest'
import type { Order, TurnSummary } from '../core'
import type { PlayerView } from '../shared/protocol'
import { stateWith } from '../core/testkit'
import { nextSummaryBase } from './summaryBase'

const orders: Order[] = [{ type: 'move', unit: 'a1', to: 'p0' }]
const view = (turn: number, id?: number, phase: TurnSummary['phase'] = 'move', myOrders: Order[] = []): PlayerView =>
  ({ state: stateWith([], { turn }), myOrders, ...(id ? { lastSummary: { id, turn, phase, events: [] } } : {}) }) as unknown as PlayerView

describe('nextSummaryBase', () => {
  it('новий підсумок бере попередній стан і власні накази', () => {
    const base = nextSummaryBase(null, view(1, undefined, 'move', orders), view(2, 1))
    expect(base).toMatchObject({ id: 1, turn: 2, phase: 'move', state: { turn: 1 }, orders })
  })

  it('той самий підсумок дошку не міняє, хоч би скільки приходило оглядів', () => {
    const first = nextSummaryBase(null, view(1), view(2, 1))
    expect(nextSummaryBase(first, view(2, 1), view(2, 1))).toBe(first)
  })

  it('продовження ходу (ВІДСТУП після ХОДУ) лишає дошку першої фази', () => {
    const first = nextSummaryBase(null, view(5, undefined, 'move', orders), view(5, 1, 'move'))!
    const next = nextSummaryBase(first, view(5, 1, 'move'), view(5, 2, 'retreat'))
    expect(next).toMatchObject({ id: 2, phase: 'retreat', orders })
    expect(next?.state).toBe(first.state)
  })

  it('інший хід починає нову дошку, без підсумку або попереднього огляду її нема', () => {
    const first = nextSummaryBase(null, view(5), view(5, 1, 'move'))!
    expect(nextSummaryBase(first, view(5, 1), view(6, 2, 'move'))?.state.turn).toBe(5)
    expect(nextSummaryBase(first, view(5, 1), view(6))).toBeNull()
    expect(nextSummaryBase(null, null, view(6, 3))).toBeNull()
  })
})
