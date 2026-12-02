import { describe, expect, it } from 'vitest'
import { createGame } from '../core'
import { buildSlots, formStatus } from '../core'
import { convoyDestinations, fleetNodes, moveOptions, supportTargets } from './orderDraft'
import { demoMap } from './mapData'

describe('чернетка наказів', () => {
  const state = createGame(demoMap)
  const unit = (id: string) => state.units.find((u) => u.id === id)!

  it('армія на узбережжі може іти в сусідів і конвоєм в інші прибережні провінції', () => {
    const opts = moveOptions(demoMap, unit('u1')) // армія P у c01
    expect(opts).toContain('c11')
    expect(opts).toContain('c41') // конвоєм
    expect(opts).not.toContain('c00') // море
  })

  it('флот ходить лише в сусідні вузли', () => {
    expect(moveOptions(demoMap, unit('u4')).sort()).toEqual(['c30', 'c41', 'c43', 'c50'])
  })

  it('цілі підтримки це сусіди юніта', () => {
    expect(supportTargets(demoMap, unit('u1'))).toContain('c11')
  })

  it('місця для висадки конвоєм це прибережні провінції', () => {
    expect(convoyDestinations(demoMap)).toHaveLength(14)
  })

  it('вузли флоту провінції', () => {
    expect(fleetNodes(demoMap, 'c40')).toEqual(['c40'])
  })

  it('на старті будувати нікуди: ЦС зайняті або чужі, а ліміт повний', () => {
    expect(buildSlots(demoMap, state, 'P')).toEqual([])
    expect(formStatus(state, 'P')).toEqual({ limit: 2, units: 2, room: 0, excess: 0 })
  })

  it('вільний рідний ЦС стає місцем будівництва', () => {
    const s = { ...state, units: state.units.filter((u) => u.id !== 'u1'), scSnapshot: { P: 2, Q: 2 } }
    expect(buildSlots(demoMap, s, 'P')).toEqual(['c01'])
    expect(formStatus(s, 'P').room).toBe(1)
  })
})
