import { describe, expect, it } from 'vitest'
import { MAX_CLAUSES, MAX_NON_AGGRESSION_SPAN, acceptTreaty, announceTreaty, proposeTreaty, visibleTreaties, type Clause } from '../core'
import { stateWith, testMap } from '../core/testkit'
import { addClause, claimableProvinces, groupTreaties, removeClause, validUntil } from './treatyDraft'

const NA = (until: number): Clause => ({ t: 'nonAggression', until })

describe('чернетка договору', () => {
  it('додає пункти без повторів і не більше ліміту, не змінюючи вихідну чернетку', () => {
    const d: Clause[] = []
    const one = addClause(d, NA(5))
    expect(d).toEqual([])
    expect(addClause(one, NA(5))).toEqual(one)
    expect(addClause(one, NA(6))).toHaveLength(2)
    let full: Clause[] = []
    for (let i = 0; i < 9; i++) full = addClause(full, NA(10 + i))
    expect(full).toHaveLength(MAX_CLAUSES)
    expect(addClause(full, { t: 'claim', province: 'p0', by: 'P' })).toEqual(full)
  })

  it('претензії однієї провінції «моя» й «ваша» різні пункти', () => {
    const d = addClause(addClause([], { t: 'claim', province: 'p0', by: 'P' }), { t: 'claim', province: 'p0', by: 'Q' })
    expect(d).toHaveLength(2)
  })

  it('прибирає пункт за номером', () => {
    expect(removeClause([NA(5), NA(6), NA(7)], 1)).toEqual([NA(5), NA(7)])
  })

  it('термін ненападу: не раніше цього ходу й не надто далеко', () => {
    expect(validUntil(4, 4)).toBe(true)
    expect(validUntil(3, 4)).toBe(false)
    expect(validUntil(4 + MAX_NON_AGGRESSION_SPAN + 1, 4)).toBe(false)
    expect(validUntil(Number.NaN, 4)).toBe(false)
  })

  it('до претензій не входять моря', () => {
    const ids = claimableProvinces(testMap, (p) => p.name).map((p) => p.id)
    expect(ids).toContain('p0')
    expect(ids).not.toContain('sA')
  })
})

describe('групи договорів у панелі', () => {
  it('розкладає на вхідні, вихідні й чинні, чужий оголошений бачить лише як чинний', () => {
    let s = stateWith([])
    s = proposeTreaty(testMap, s, 'Q', 'P', [NA(5)])
    s = proposeTreaty(testMap, s, 'P', 'R', [NA(5)])
    s = acceptTreaty(proposeTreaty(testMap, s, 'Q', 'R', [NA(5)]), 'R', 3)
    s = announceTreaty(s, 'Q', 3)
    const g = groupTreaties('P', visibleTreaties(s, 'P'))
    expect(g.incoming.map((t) => t.id)).toEqual([1])
    expect(g.outgoing.map((t) => t.id)).toEqual([2])
    expect(g.active.map((t) => t.id)).toEqual([3])
  })
})
