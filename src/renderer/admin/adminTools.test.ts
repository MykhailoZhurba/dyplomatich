import { describe, expect, it } from 'vitest'
import { stateWith, testMap } from '../../core/testkit'
import type { AdminInfo } from '../../shared/api'
import { adminState, orderLine, othersOrders, pickProvince, pickUnit, toolTargets, type ToolState } from './adminTools'

const state = stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p4'], ['r', 'R', 'army', 'p5'], ['f', 'P', 'fleet', 'sA']], { alliances: [{ a: 'P', b: 'R', announced: false }] })
const ts = (p: Partial<ToolState>): ToolState => ({ tool: 'view', owner: null, type: 'army', ...p })
const info: AdminInfo = {
  orders: [['P', [{ type: 'move', unit: 'a', to: 'p0' }]], ['Q', [{ type: 'hold', unit: 'b' }, { type: 'supportHold', unit: 'b', target: 'b' }, { type: 'hold', unit: 'gone' }]]],
  betray: [], retreats: [], form: [], alliances: [{ a: 'P', b: 'R', announced: false }], proposals: [], rollback: []
}

describe('інструменти адміна', () => {
  it('перегляд і «Прибрати» нічого не підсвічують', () => {
    expect(toolTargets(testMap, state, ts({}))).toEqual([])
    expect(toolTargets(testMap, state, ts({ tool: 'remove' }))).toEqual([])
  })

  it('перестановка підсвічує вільні провінції та спільні з союзником, не свої й не ворожі', () => {
    const t = toolTargets(testMap, state, ts({ tool: 'move', unit: 'a' }))
    expect(t).toContain('p0')
    expect(t).toContain('p5')
    expect(t).not.toContain('p4')
    expect(t).not.toContain('p1')
    expect(t).not.toContain('sA')
  })

  it('додавання: армія не в море, флот у море й на береги', () => {
    expect(toolTargets(testMap, state, ts({ tool: 'add', owner: 'P' }))).not.toContain('sB')
    const fleet = toolTargets(testMap, state, ts({ tool: 'add', owner: 'P', type: 'fleet' }))
    expect(fleet).toContain('sB')
    expect(fleet).toContain('x')
    expect(fleet).not.toContain('p0')
    expect(toolTargets(testMap, state, ts({ tool: 'add' }))).toEqual([])
  })

  it('власник: усе, крім моря', () => {
    const t = toolTargets(testMap, state, ts({ tool: 'owner', owner: 'P' }))
    expect(t).toContain('p0')
    expect(t).not.toContain('sA')
  })

  it('pickProvince: готова правка, вибір берега або нічого', () => {
    expect(pickProvince(testMap, state, ts({ tool: 'move', unit: 'a' }), 'p0')).toEqual({ edit: { t: 'move', unit: 'a', to: 'p0' } })
    expect(pickProvince(testMap, state, ts({ tool: 'move', unit: 'a' }), 'p4')).toBeNull()
    expect(pickProvince(testMap, state, ts({ tool: 'move', unit: 'f' }), 'x')).toEqual({ coast: ['x/nc', 'x/sc'] })
    expect(pickProvince(testMap, state, ts({ tool: 'add', owner: 'Q', type: 'fleet' }), 'x')).toEqual({ coast: ['x/nc', 'x/sc'] })
    expect(pickProvince(testMap, state, ts({ tool: 'add', owner: 'Q' }), 'p0')).toEqual({ edit: { t: 'add', owner: 'Q', type: 'army', at: 'p0' } })
    expect(pickProvince(testMap, state, ts({ tool: 'add', owner: 'Q' }), 'sA')).toBeNull()
    expect(pickProvince(testMap, state, ts({ tool: 'owner', owner: null }), 'p0')).toEqual({ edit: { t: 'owner', province: 'p0', owner: null } })
    expect(pickProvince(testMap, state, ts({ tool: 'owner', owner: 'P' }), 'sA')).toBeNull()
  })

  it('pickUnit: вибір для перестановки, одразу прибрати, інакше нічого', () => {
    expect(pickUnit(state, ts({ tool: 'move' }), 'a')).toEqual({ select: 'a' })
    expect(pickUnit(state, ts({ tool: 'remove' }), 'a')).toEqual({ edit: { t: 'remove', unit: 'a' } })
    expect(pickUnit(state, ts({ tool: 'view' }), 'a')).toBeNull()
    expect(pickUnit(state, ts({ tool: 'remove' }), 'zz')).toBeNull()
  })

  it('adminState підставляє повні союзи', () => {
    const view = { ...state, alliances: [] }
    expect(adminState(view, info).alliances).toEqual(info.alliances)
  })

  it('othersOrders не містить наказів власної держави й юнітів, яких уже немає', () => {
    expect(othersOrders(info, state.units, 'P').map((o) => o.unit)).toEqual(['b', 'b'])
    expect(othersOrders(info, state.units, null)).toHaveLength(3)
  })

  it('orderLine пише наказ людською мовою', () => {
    const units = new Map(state.units.map((u) => [u.id, u]))
    expect(orderLine({ type: 'move', unit: 'a', to: 'p0' }, units, testMap)).toBe('a: Мув → p0')
    expect(orderLine({ type: 'supportMove', unit: 'a', target: 'b' }, units, testMap)).toBe('a: Сапмув → b')
    expect(orderLine({ type: 'convoy', unit: 'f', army: 'a', to: 'p3' }, units, testMap)).toBe('f: Конвой → a → p3')
    expect(orderLine({ type: 'hold', unit: 'a' }, units, testMap)).toBe('a: Стоїть')
  })
})
