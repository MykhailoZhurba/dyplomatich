import { describe, expect, it } from 'vitest'
import { acceptAlliance, breakAlliance, proposeAlliance } from './alliance'
import { fogActive, fogged, fogState, summaryVisibility, visibleProvinces } from './fog'
import { stateWith, testMap } from './testkit'
import type { GameState } from './types'

const allied = (s: GameState, x: string, y: string) => acceptAlliance(proposeAlliance(s, x, y), y, x)
const see = (s: GameState, p: string | null) => [...visibleProvinces(testMap, s, p)].sort()
const ids = (s: GameState) => s.units.map((u) => u.id).sort()

describe('туман війни: що видно', () => {
  it('своя провінція, провінція юніта та його сусіди (армія)', () => {
    const s = stateWith([['a', 'P', 'army', 'p3']], { owners: { p1: 'P' } })
    const v = see(s, 'P')
    expect(v).toEqual(expect.arrayContaining(['p1', 'p3', 'p2', 'p4', 'p0', 'x']))
    expect(v).not.toContain('p5')
    expect(v).not.toContain('sB')
  })

  it('флот у морі бачить сусідні моря й узбережжя', () => {
    const s = stateWith([['f', 'P', 'fleet', 'sA']], { owners: {} })
    expect(see(s, 'P')).toEqual(['p1', 'p2', 'p3', 'sA', 'sB', 'x'])
  })

  it('флот на березі бачить лише флотських сусідів, не армійських', () => {
    const s = stateWith([['f', 'P', 'fleet', 'x/nc']], { owners: {} })
    const v = see(s, 'P')
    expect(v).toContain('x')
    expect(v).toContain('sA')
    expect(v).not.toContain('p0')
    expect(v).not.toContain('sB')
  })

  it('чужі юніти не дають бачення', () => {
    const s = stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p5']], { owners: {} })
    expect(see(s, 'P')).not.toContain('p5')
  })

  it('вибитий юніт ще бачить навколо себе', () => {
    const s = stateWith([], { owners: {}, retreats: [{ unit: { id: 'a', owner: 'P', type: 'army', at: 'p3', name: 'a' }, attackFrom: 'p4' }] })
    expect(see(s, 'P')).toEqual(expect.arrayContaining(['p3', 'p2', 'p4']))
  })

  it('союзники ділять бачення, навіть таємний союз', () => {
    const s = allied(stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p5']], { owners: {} }), 'P', 'Q')
    expect(see(s, 'P')).toEqual(expect.arrayContaining(['p5', 'p6', 'p4']))
    expect(see(s, 'Q')).toEqual(expect.arrayContaining(['p1', 'p0']))
  })

  it('союзник союзника бачення не ділить', () => {
    const base = stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p5'], ['c', 'R', 'army', 'r1']], { owners: {} })
    const s = allied(allied(base, 'P', 'Q'), 'Q', 'R')
    expect(see(s, 'P')).not.toContain('r1')
  })

  it('розірваний союз бачення не ділить', () => {
    const s = breakAlliance(allied(stateWith([['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p5']], { owners: {} }), 'P', 'Q'), 'P', 'Q')
    expect(see(s, 'P')).not.toContain('p5')
  })

  it('вибула держава й спостерігач бачать усе', () => {
    const s = stateWith([], { eliminated: ['R'] })
    expect(see(s, 'R')).toHaveLength(Object.keys(testMap.provinces).length)
    expect(see(s, null)).toHaveLength(Object.keys(testMap.provinces).length)
  })
})

describe('туман війни: стан', () => {
  const units = [['a', 'P', 'army', 'p1'], ['b', 'Q', 'army', 'p5'], ['c', 'Q', 'army', 'p2'], ['d', 'R', 'army', 'r1']] as const
  const s = stateWith(units.map((u) => [...u]), { owners: { p1: 'P', p5: 'Q' } })

  it('чужі юніти поза зором зникають, а сусідні лишаються', () => {
    expect(ids(fogState(testMap, s, 'P'))).toEqual(['a', 'c'])
  })

  it('чужі вибиті юніти поза зором зникають', () => {
    const withRetreats = { ...s, retreats: [{ unit: { id: 'z', owner: 'Q', type: 'army' as const, at: 'p4', name: 'z' }, attackFrom: 'p5' }] }
    expect(fogState(testMap, withRetreats, 'P').retreats).toEqual([])
    expect(fogState(testMap, withRetreats, 'Q').retreats).toHaveLength(1)
  })

  it('власників провінцій не ховає', () => {
    expect(fogState(testMap, s, 'P').owners).toEqual(s.owners)
  })

  it('null: без туману', () => {
    expect(fogState(testMap, s, null)).toBe(s)
  })

  it('fogged працює лише з опцією й до кінця гри', () => {
    expect(fogged(testMap, s, 'P')).toBe(s)
    const on = { ...s, options: { fog: true } }
    expect(fogActive(on)).toBe(true)
    expect(ids(fogged(testMap, on, 'P'))).toEqual(['a', 'c'])
    const done = { ...on, winners: ['P'] }
    expect(fogActive(done)).toBe(false)
    expect(fogged(testMap, done, 'P')).toBe(done)
  })
})

describe('summaryVisibility', () => {
  it('без туману фільтра немає', () => {
    const s = stateWith([])
    expect(summaryVisibility(testMap, s, s, 'P')).toBeUndefined()
  })

  it('у тумані бачить провінції, видимі до розрахунку чи після', () => {
    const before = stateWith([['a', 'P', 'army', 'p3']], { owners: {}, options: { fog: true } })
    const after = stateWith([['a', 'P', 'army', 'p1']], { owners: {}, options: { fog: true } })
    const vis = summaryVisibility(testMap, before, after, 'P')
    const all = new Set([...visibleProvinces(testMap, before, 'P'), ...visibleProvinces(testMap, after, 'P')])
    for (const p of Object.keys(testMap.provinces)) expect(vis?.(p)).toBe(all.has(p))
    expect(summaryVisibility(testMap, before, after, null)).toBeUndefined()
  })
})
