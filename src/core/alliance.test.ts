import { describe, expect, it } from 'vitest'
import { areFriends, acceptAlliance, announceAlliance, areAllied, breakAlliance, declineAlliance, proposeAlliance, visibleAlliances } from './alliance'
import { applyFormPhase, applyMovePhase, applyPaintPhase } from './game'
import { retreatOptions } from './resolve/retreat'
import { stateWith, testMap, at } from './testkit'
import type { GameState, Order } from './types'

const allied = (s: GameState, x: string, y: string) => acceptAlliance(proposeAlliance(s, x, y), y, x)

describe('союзи', () => {
  const s0 = stateWith([])

  it('один пропонує, інший приймає, і союз взаємний', () => {
    const s1 = proposeAlliance(s0, 'P', 'Q')
    expect(areAllied(s1, 'P', 'Q')).toBe(false)
    const s2 = acceptAlliance(s1, 'Q', 'P')
    expect(areAllied(s2, 'P', 'Q')).toBe(true)
    expect(areAllied(s2, 'Q', 'P')).toBe(true)
    expect(s2.proposals).toEqual([])
  })

  it('прийняти неіснуючу пропозицію не можна, а відхилення її прибирає', () => {
    expect(() => acceptAlliance(s0, 'Q', 'P')).toThrow()
    expect(declineAlliance(proposeAlliance(s0, 'P', 'Q'), 'Q', 'P').proposals).toEqual([])
  })

  it('не можна запропонувати союз собі чи тому, з ким уже союз', () => {
    expect(() => proposeAlliance(s0, 'P', 'P')).toThrow()
    expect(() => proposeAlliance(allied(s0, 'P', 'Q'), 'Q', 'P')).toThrow()
  })

  it('можна мати кількох союзників', () => {
    const s = allied(allied(s0, 'P', 'Q'), 'P', 'R')
    expect(areAllied(s, 'P', 'Q') && areAllied(s, 'P', 'R')).toBe(true)
  })

  it('розірвати може будь-яка сторона в будь-який момент', () => {
    expect(areAllied(breakAlliance(allied(s0, 'P', 'Q'), 'Q', 'P'), 'P', 'Q')).toBe(false)
  })

  it('союз таємний, доки одна зі сторін його не оголосить', () => {
    const s = allied(s0, 'P', 'Q')
    expect(visibleAlliances(s, 'R')).toEqual([])
    expect(visibleAlliances(s, 'P')).toHaveLength(1)
    expect(visibleAlliances(s, 'admin')).toHaveLength(1)
    expect(visibleAlliances(announceAlliance(s, 'Q', 'P'), 'R')).toHaveLength(1)
  })

  it('вибула держава втрачає союзи й пропозиції', () => {
    const base = allied(stateWith([['r1', 'R', 'army', 'p1'], ['r2', 'R', 'army', 'p2'], ['p', 'P', 'army', 'p0']], { phase: 'form', afterMove: 'form', scSnapshot: { P: 2, Q: 2, R: 2 } }), 'P', 'Q')
    const s = proposeAlliance(base, 'P', 'R')
    const n = applyFormPhase(testMap, s, { builds: [], disbands: [] })
    expect(n.eliminated).toEqual(['P'])
    expect(n.alliances).toEqual([])
    expect(n.proposals).toEqual([])
  })
})

describe('зрада союзу', () => {
  const rel = (unit: string, to: string): Order => ({ type: 'relocate', unit, to })
  const units = [['a1', 'P', 'army', 'p1'], ['a2', 'Q', 'army', 'p2']] as Parameters<typeof stateWith>[0]
  const chain = [rel('a1', 'p2'), rel('a2', 'p3')]

  it('зрада діє одночасно з наказами: за колишнім союзником переміщення не йде', () => {
    const s = allied(stateWith(units), 'P', 'Q')
    const { state } = applyMovePhase(testMap, s, chain, [['P', 'Q']])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p3'])
    expect(areAllied(state, 'P', 'Q')).toBe(false)
  })

  it('обмін своїх юнітів, коли біля одного стоїть колишній союзник: ніхто не йде і нікого не вибито', () => {
    const s = allied(stateWith([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p2']]), 'P', 'Q')
    const { state, result } = applyMovePhase(testMap, s, [rel('a1', 'p2'), rel('a2', 'p1')], [['P', 'Q']])
    expect(['a1', 'a2', 'q1'].map((id) => at(state, id))).toEqual(['p1', 'p2', 'p2'])
    expect(result.dislodged).toEqual([])
  })

  it('без зради той самий хід є ланцюгом', () => {
    const { state } = applyMovePhase(testMap, allied(stateWith(units), 'P', 'Q'), chain)
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p2', 'p3'])
  })

  it('кілька гравців можуть зрадити одночасно, і атака на союзну провінцію працює', () => {
    const s = allied(allied(stateWith([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p0'], ['r1', 'R', 'army', 'p3']]), 'P', 'Q'), 'P', 'R')
    const { state, result } = applyMovePhase(
      testMap,
      s,
      [
        { type: 'move', unit: 'a1', to: 'p0' },
        { type: 'supportMove', unit: 'a2', target: 'a1' }
      ],
      [['P', 'Q'], ['P', 'R']]
    )
    expect(result.dislodged.map((d) => d.unit.id)).toEqual(['q1'])
    expect(state.alliances).toEqual([])
  })
})

describe('ланцюг і союзи', () => {
  const rel = (unit: string, to: string): Order => ({ type: 'relocate', unit, to })
  const units = [['a1', 'P', 'army', 'p1'], ['a2', 'Q', 'army', 'p2']] as Parameters<typeof stateWith>[0]
  const orders = [rel('a1', 'p2'), rel('a2', 'p3')]

  it('між чужими юнітами без союзу ланцюга немає, і переміщення не атакує', () => {
    const { state } = applyMovePhase(testMap, stateWith(units), orders)
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p3'])
  })

  it('між союзниками це ланцюг', () => {
    const { state } = applyMovePhase(testMap, allied(stateWith(units), 'P', 'Q'), orders)
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p2', 'p3'])
  })

  it('союзник лишився на місці: переміщення за ним не відбувається', () => {
    const { state, result } = applyMovePhase(testMap, allied(stateWith(units), 'P', 'Q'), [rel('a1', 'p2')])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p2'])
    expect(result.dislodged).toEqual([])
  })

  it('союзник може звільнити місце й мувом', () => {
    const { state } = applyMovePhase(testMap, allied(stateWith(units), 'P', 'Q'), [rel('a1', 'p2'), { type: 'move', unit: 'a2', to: 'p3' }])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p2', 'p3'])
  })

  it('союзник на чолі ланцюга не взяв провінцію: переміщення за ним анулюється', () => {
    const s = allied(stateWith([...units, ['r1', 'R', 'army', 'p4']]), 'P', 'Q')
    const { state } = applyMovePhase(testMap, s, [...orders, { type: 'move', unit: 'r1', to: 'p3' }])
    expect([at(state, 'a1'), at(state, 'a2'), at(state, 'r1')]).toEqual(['p1', 'p2', 'p3'])
  })

  it('атака на союзника всередині ланцюга: попереду йдуть далі, він стоїть, позаду зупиняються', () => {
    const s = allied(stateWith([...units, ['a3', 'P', 'army', 'p3'], ['r1', 'R', 'army', 'p0']]), 'P', 'Q')
    const { state } = applyMovePhase(testMap, s, [...orders, rel('a3', 'p4'), { type: 'move', unit: 'r1', to: 'p2' }])
    expect([at(state, 'a1'), at(state, 'a2'), at(state, 'a3')]).toEqual(['p1', 'p2', 'p4'])
  })

  it('союзники міняються місцями переміщеннями', () => {
    const { state } = applyMovePhase(testMap, allied(stateWith(units), 'P', 'Q'), [rel('a1', 'p2'), rel('a2', 'p1')])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p2', 'p1'])
  })

  it('зі спільної провінції мають піти всі, інакше переміщення туди не відбувається', () => {
    const s = allied(allied(stateWith([...units, ['r1', 'R', 'army', 'p2']]), 'P', 'Q'), 'P', 'R')
    const one = applyMovePhase(testMap, s, orders).state
    expect([at(one, 'a1'), at(one, 'a2'), at(one, 'r1')]).toEqual(['p1', 'p3', 'p2'])
    const both = applyMovePhase(testMap, s, [...orders, rel('r1', 'p0')]).state
    expect([at(both, 'a1'), at(both, 'a2'), at(both, 'r1')]).toEqual(['p2', 'p3', 'p0'])
  })

  it('союзник стоїть там, де міняються свої: ніхто не йде, у якому б порядку не були юніти', () => {
    const swap = [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p2']] as Parameters<typeof stateWith>[0]
    for (const list of [swap, [...swap].reverse()]) {
      const { state } = applyMovePhase(testMap, allied(stateWith(list), 'P', 'Q'), [rel('a1', 'p2'), rel('a2', 'p1')])
      expect(['a1', 'a2', 'q1'].map((id) => at(state, id))).toEqual(['p1', 'p2', 'p2'])
    }
  })

  it('після розриву союзу ланцюг знову не працює', () => {
    const { state } = applyMovePhase(testMap, breakAlliance(allied(stateWith(units), 'P', 'Q'), 'P', 'Q'), orders)
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p3'])
  })

  it('своя держава завжди друг для ланцюга', () => {
    const own = stateWith([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2']])
    const { state } = applyMovePhase(testMap, own, orders)
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p2', 'p3'])
  })

  it('союзника можна вибити, якщо зрадити в цей хід', () => {
    const s = allied(stateWith([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p0']]), 'P', 'Q')
    const { result } = applyMovePhase(
      testMap,
      s,
      [
        { type: 'move', unit: 'a1', to: 'p0' },
        { type: 'supportMove', unit: 'a2', target: 'a1' }
      ],
      [['P', 'Q']]
    )
    expect(result.dislodged.map((d) => d.unit.id)).toEqual(['q1'])
  })
})

describe('союзники в одній провінції', () => {
  const mv = (unit: string, to: string): Order => ({ type: 'move', unit, to })
  const base = (extra: Parameters<typeof stateWith>[0] = []) =>
    allied(stateWith([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p0'], ...extra]), 'P', 'Q')

  it('вхід до союзника не є атакою: наказ союзника не збивається, обидва стоять разом', () => {
    const s = base([['a2', 'P', 'army', 'p2']])
    const { state, result } = applyMovePhase(testMap, s, [mv('a1', 'p0'), { type: 'supportHold', unit: 'a2', target: 'q1' } as Order])
    expect(at(state, 'a1')).toBe('p0')
    expect(at(state, 'q1')).toBe('p0')
    expect(result.dislodged).toEqual([])
    expect(result.report['q1']?.cut).toBe(false)
  })

  it('без союзу той самий мув є атакою', () => {
    const s = stateWith([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p0']])
    const { state } = applyMovePhase(testMap, s, [mv('a1', 'p0')])
    expect(at(state, 'a1')).toBe('p1')
  })

  it('напад на спільну провінцію: захист найсильнішого, переможена атака вибиває обох', () => {
    const s = allied(
      stateWith([['a1', 'P', 'army', 'p0'], ['q1', 'Q', 'army', 'p0'], ['r1', 'R', 'army', 'p1'], ['r2', 'R', 'army', 'p2'], ['r3', 'R', 'army', 'p3']]),
      'P',
      'Q'
    )
    const { result } = applyMovePhase(testMap, s, [
      mv('r1', 'p0'),
      { type: 'supportMove', unit: 'r2', target: 'r1' },
      { type: 'supportMove', unit: 'r3', target: 'r1' }
    ])
    expect(result.dislodged.map((d) => d.unit.id).sort()).toEqual(['a1', 'q1'])
  })

  it('спільну провінцію тримає найсильніший захист', () => {
    const s = allied(
      stateWith([['a1', 'P', 'army', 'p0'], ['q1', 'Q', 'army', 'p0'], ['r1', 'R', 'army', 'p1'], ['r2', 'R', 'army', 'p2'], ['p2u', 'P', 'army', 'p3']]),
      'P',
      'Q'
    )
    const { result, state } = applyMovePhase(testMap, s, [
      mv('r1', 'p0'),
      { type: 'supportMove', unit: 'r2', target: 'r1' },
      { type: 'supportHold', unit: 'p2u', target: 'a1' } as Order
    ])
    expect(result.dislodged).toEqual([])
    expect(at(state, 'r1')).toBe('p1')
  })

  describe('зустрічна атака двох союзників зі спільної провінції', () => {
    const sup = (unit: string, target: string): Order => ({ type: 'supportMove', unit, target })
    const clash: Parameters<typeof stateWith>[0] = [['p1u', 'P', 'army', 'p1'], ['p2u', 'P', 'army', 'p3'], ['q1', 'Q', 'army', 'p2'], ['r1', 'R', 'army', 'p2']]
    const attack = [mv('p1u', 'p2'), sup('p2u', 'p1u'), mv('q1', 'p1'), mv('r1', 'p1')]

    it('хто сильніший за кожного з них, той заходить і вибиває обох', () => {
      const { state, result } = applyMovePhase(testMap, allied(stateWith(clash), 'Q', 'R'), attack)
      expect(at(state, 'p1u')).toBe('p2')
      expect(result.dislodged.map((d) => d.unit.id).sort()).toEqual(['q1', 'r1'])
    })

    it('хто слабший хоч за одного, того вибито, і місцями вони не міняються', () => {
      const s = allied(stateWith([...clash, ['r2', 'R', 'army', 'p0'], ['r3', 'R', 'army', 'p6']]), 'Q', 'R')
      const { state, result } = applyMovePhase(testMap, s, [...attack, sup('r2', 'r1'), sup('r3', 'r1')])
      expect([at(state, 'r1'), at(state, 'q1')]).toEqual(['p1', 'p2'])
      expect(result.dislodged.map((d) => d.unit.id)).toEqual(['p1u'])
    })
  })

  it('пофарбування і захоплення ЦС у спільній провінції не відбувається', () => {
    const s = stateWith([['a1', 'P', 'army', 'p0'], ['q1', 'Q', 'army', 'p0']], { phase: 'paint' })
    expect(applyPaintPhase(testMap, s).owners['p0']).toBeNull()
    const sc = stateWith([['a1', 'P', 'army', 'p6'], ['q1', 'Q', 'army', 'p6']], { phase: 'form' })
    expect(applyFormPhase(testMap, sc, { builds: [], disbands: [] }).owners['p6']).toBeNull()
  })

  it('відступ у провінцію союзника дозволено', () => {
    const s = allied(stateWith([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p0']]), 'P', 'Q')
    const retreat = { unit: s.units[0] as never, attackFrom: 'p2' }
    expect(retreatOptions(testMap, s.units, retreat, (a, b) => areFriends(s, a, b))).toContain('p0')
    expect(retreatOptions(testMap, s.units, retreat)).not.toContain('p0')
  })
})

describe('сапмув і союзи', () => {
  const sup: Order = { type: 'supportMove', unit: 'q2', target: 'a1' }
  const units: Parameters<typeof stateWith>[0] = [['a1', 'P', 'army', 'p1'], ['q1', 'R', 'army', 'p0'], ['q2', 'Q', 'army', 'p4']]
  const orders: Order[] = [{ type: 'move', unit: 'a1', to: 'p0' }, sup]

  it('союзник може підтримати мув', () => {
    const { state, result } = applyMovePhase(testMap, allied(stateWith(units), 'P', 'Q'), orders)
    expect(at(state, 'a1')).toBe('p0')
    expect(result.dislodged.map((d) => d.unit.id)).toEqual(['q1'])
  })

  it('без союзу сапмув для чужого юніта стає Hold', () => {
    const { state, result } = applyMovePhase(testMap, stateWith(units), orders)
    expect(result.report['q2']?.invalid).toBe(true)
    expect(at(state, 'a1')).toBe('p1')
  })

  it('зрада скасовує союзну підтримку цього ходу', () => {
    const { state, result } = applyMovePhase(testMap, allied(stateWith(units), 'P', 'Q'), orders, [['P', 'Q']])
    expect(result.report['q2']?.invalid).toBe(true)
    expect(at(state, 'a1')).toBe('p1')
  })
})
