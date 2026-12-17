import { describe, expect, it } from 'vitest'
import { applyFormPhase, applyMovePhase, applyPaintPhase, applyRetreatPhase, createGame, nextPaintTurn } from './game'
import { acceptAlliance, breakAlliance, proposeAlliance } from './alliance'
import { retreatOptions } from './resolve/retreat'
import { findWinner } from './resolve/victory'
import { validateMap } from './map'
import { testMap, stateWith, at } from './testkit'
import type { GameState } from './types'

describe('карта', () => {
  it('тестова карта проходить перевірку', () => {
    expect(validateMap(testMap)).toEqual([])
  })

  it('перевірка ловить море з власником і несиметричне сусідство', () => {
    const bad = { ...testMap, armyAdj: { ...testMap.armyAdj, p1: [...(testMap.armyAdj['p1'] ?? []), 'r1'] } }
    expect(validateMap(bad).some((e) => e.includes('несиметричне'))).toBe(true)
  })

  it('перевірка ловить армію в морі, флот на суходолі, чужих власників і непрохідні провінції з сусідами', () => {
    const provinces = {
      ...testMap.provinces,
      sA: { ...testMap.provinces['sA']!, supplyCenter: true },
      p3: { ...testMap.provinces['p3']!, initialOwner: 'Z' },
      p0: { ...testMap.provinces['p0']!, impassable: true }
    }
    const bad = {
      ...testMap,
      provinces,
      armyAdj: { ...testMap.armyAdj, sB: ['p4'] },
      fleetAdj: { ...testMap.fleetAdj, r1: [] },
      startUnits: [...testMap.startUnits, { owner: 'Z', type: 'army' as const, at: 'nowhere' }]
    }
    const errors = validateMap(bad).join('\n')
    for (const part of ['Армійське ребро з неправильною провінцією sB', 'Флот не може стояти в r1', 'Море sA', 'Провінція p3 має невідомого власника', 'Непрохідна провінція p0 має сусідів', 'невідомої держави Z', 'неіснуючій провінції nowhere']) {
      expect(errors).toContain(part)
    }
  })
})

describe('старт', () => {
  it('стартові юніти й власники ЦС', () => {
    const g = createGame(testMap)
    expect(g.units).toHaveLength(3)
    expect(g.owners['p1']).toBe('P')
    expect(g.owners['p6']).toBeNull()
    expect(g.owners['sA']).toBeNull()
    expect(g.scSnapshot).toEqual({ P: 2, Q: 2, R: 1 })
  })

  it('цикл фаз: ХІД, ПОФАРБУВАННЯ, ХІД, ФОРМ, ХІД, ПОФАРБУВАННЯ', () => {
    let s = createGame(testMap)
    const phases: string[] = []
    for (let i = 0; i < 6; i++) {
      phases.push(s.phase)
      if (s.phase === 'move') s = applyMovePhase(testMap, s, []).state
      else if (s.phase === 'paint') s = applyPaintPhase(testMap, s)
      else s = applyFormPhase(testMap, s, { builds: [], disbands: [] })
    }
    expect(phases).toEqual(['move', 'paint', 'move', 'form', 'move', 'paint'])
  })

  it('фаза не за порядком кидає помилку', () => {
    expect(() => applyPaintPhase(testMap, createGame(testMap))).toThrow()
  })
})

describe('ПОФАРБУВАННЯ', () => {
  it('фарбує провінції без ЦС, де стоять юніти, але не ЦС і не море', () => {
    const s = stateWith(
      [['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p6'], ['f1', 'P', 'fleet', 'sA']],
      { phase: 'paint', afterMove: 'form' }
    )
    const n = applyPaintPhase(testMap, s)
    expect(n.owners['p3']).toBe('P')
    expect(n.owners['p6']).toBeNull()
    expect(n.owners['sA']).toBeNull()
    expect(n.phase).toBe('move')
  })

  const allied = (s: GameState): GameState => acceptAlliance(proposeAlliance(s, 'P', 'Q'), 'Q', 'P')

  it('союзник не перефарбовує землю союзника, а після розриву союзу перефарбовує', () => {
    const s = stateWith([['a1', 'P', 'army', 'p3']], { phase: 'paint', afterMove: 'form' })
    const q = { ...s, owners: { ...s.owners, p3: 'Q' } }
    expect(applyPaintPhase(testMap, allied(q)).owners['p3']).toBe('Q')
    expect(applyPaintPhase(testMap, breakAlliance(allied(q), 'P', 'Q')).owners['p3']).toBe('P')
    // нейтральну й чужу не союзну землю фарбує як завжди
    expect(applyPaintPhase(testMap, allied(s)).owners['p3']).toBe('P')
    const r = { ...s, owners: { ...s.owners, p3: 'R' } }
    expect(applyPaintPhase(testMap, allied(r)).owners['p3']).toBe('P')
  })
})

describe('відступ', () => {
  const dislodgedState = (): GameState =>
    stateWith(
      [['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p4']],
      {}
    )

  const afterAttack = () =>
    applyMovePhase(testMap, dislodgedState(), [
      { type: 'move', unit: 'a1', to: 'p4' },
      { type: 'supportMove', unit: 'a2', target: 'a1' }
    ]).state

  it('вибитий юніт не показується серед юнітів, доки не відступить', () => {
    const s = afterAttack()
    expect(s.phase).toBe('retreat')
    expect(s.units.map((u) => u.id).sort()).toEqual(['a1', 'a2'])
    expect(s.retreats[0]?.attackFrom).toBe('p3')
  })

  it('не можна відступити туди, звідки прийшла атака, чи на зайняту провінцію', () => {
    const s = afterAttack()
    const opts = retreatOptions(testMap, s.units, s.retreats[0]!)
    expect(opts).toContain('p0')
    expect(opts).not.toContain('p3')
    expect(opts).not.toContain('p5')
  })

  it('гравець обирає, куди відступити', () => {
    const s = applyRetreatPhase(testMap, afterAttack(), [{ unit: 'q1', to: 'p0' }])
    expect(at(s, 'q1')).toBe('p0')
    expect(s.phase).toBe('paint')
  })

  it('відступ на заборонену провінцію або без вибору знищує юніт', () => {
    expect(at(applyRetreatPhase(testMap, afterAttack(), [{ unit: 'q1', to: 'p3' }]), 'q1')).toBeUndefined()
    expect(at(applyRetreatPhase(testMap, afterAttack(), []), 'q1')).toBeUndefined()
  })

  const twoRetreats = (ownerB: 'P' | 'Q'): GameState =>
    stateWith([['a1', 'R', 'army', 'p1']], {
      phase: 'retreat',
      retreats: [
        { unit: { id: 'q1', owner: 'Q', type: 'army', at: 'p2', name: 'x' }, attackFrom: 'p1' },
        { unit: { id: 'q2', owner: ownerB, type: 'army', at: 'p4', name: 'x' }, attackFrom: 'p5' }
      ]
    })
  const both = [{ unit: 'q1', to: 'p0' }, { unit: 'q2', to: 'p0' }]

  it('двоє однієї держави в одну провінцію: знищується один', () => {
    const n = applyRetreatPhase(testMap, twoRetreats('Q'), both, () => 0)
    expect(n.units.map((u) => u.id)).toEqual(['a1', 'q1'])
    expect(applyRetreatPhase(testMap, twoRetreats('Q'), both, () => 0.99).units.map((u) => u.id)).toEqual(['a1', 'q2'])
  })

  it('двоє різних держав в одну провінцію: знищуються обидва', () => {
    const n = applyRetreatPhase(testMap, twoRetreats('P'), both)
    expect(n.units.map((u) => u.id)).toEqual(['a1'])
  })
})

describe('ФОРМ', () => {
  const formState = (units: Parameters<typeof stateWith>[0], patch: Partial<GameState> = {}) =>
    stateWith(units, { phase: 'form', afterMove: 'form', ...patch })

  it('будує юніти лише на рідних вільних ЦС і не більше ліміту', () => {
    const s = formState([['a1', 'P', 'army', 'p0']], { scSnapshot: { P: 2, Q: 2, R: 1 } })
    const n = applyFormPhase(testMap, s, {
      builds: [
        { owner: 'P', type: 'army', at: 'p1' },
        { owner: 'P', type: 'army', at: 'p6' }, // чужий нейтральний ЦС
        { owner: 'P', type: 'army', at: 'p2' }
      ],
      disbands: []
    })
    expect(n.units.filter((u) => u.owner === 'P').map((u) => u.at).sort()).toEqual(['p0', 'p1'])
  })

  it('повторені id у розпуску не дають залишити зайвий юніт', () => {
    const s = formState(
      [['u1', 'P', 'army', 'p0'], ['u2', 'P', 'army', 'p1'], ['u3', 'P', 'army', 'p2'], ['u4', 'P', 'army', 'p3']],
      { scSnapshot: { P: 2, Q: 2, R: 1 } }
    )
    const n = applyFormPhase(testMap, s, { builds: [], disbands: ['u1', 'u1'] })
    expect(n.units.filter((u) => u.owner === 'P')).toHaveLength(2)
  })

  it('флот будується лише на прибережному ЦС з доступом до моря', () => {
    const s = formState([], { scSnapshot: { P: 2, Q: 0, R: 0 } })
    const n = applyFormPhase(testMap, s, { builds: [{ owner: 'P', type: 'fleet', at: 'p1' }], disbands: [] })
    expect(n.units.map((u) => u.type)).toEqual(['fleet'])
  })

  it('ЦС, захоплений у цьому ФОРМІ, дає ліміт лише наступного', () => {
    const s = formState([['a1', 'P', 'army', 'p6']], { scSnapshot: { P: 2, Q: 2, R: 1 } })
    const n = applyFormPhase(testMap, s, { builds: [], disbands: [] })
    expect(n.owners['p6']).toBe('P')
    expect(n.scSnapshot['P']).toBe(3)
  })

  it('союзник не захоплює ЦС союзника, а після розриву союзу захоплює', () => {
    const base = formState([['a1', 'P', 'army', 'p4']], { scSnapshot: { P: 2, Q: 2, R: 1 } })
    const al = acceptAlliance(proposeAlliance(base, 'P', 'Q'), 'Q', 'P')
    expect(applyFormPhase(testMap, al, { builds: [], disbands: [] }).owners['p4']).toBe('Q')
    expect(applyFormPhase(testMap, breakAlliance(al, 'Q', 'P'), { builds: [], disbands: [] }).owners['p4']).toBe('P')
    // ЦС ворога, не союзника, захоплюється
    expect(applyFormPhase(testMap, acceptAlliance(proposeAlliance(base, 'P', 'R'), 'R', 'P'), { builds: [], disbands: [] }).owners['p4']).toBe('P')
  })

  it('зайві юніти прибирає власник за своїм вибором', () => {
    const s = formState(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p0'], ['a3', 'P', 'army', 'p3']],
      { scSnapshot: { P: 2, Q: 2, R: 1 } }
    )
    const n = applyFormPhase(testMap, s, { builds: [], disbands: ['a1'] })
    expect(n.units.map((u) => u.id).sort()).toEqual(['a2', 'a3'])
  })

  it('без вибору власника прибирається випадковий юніт', () => {
    const s = formState(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p0'], ['a3', 'P', 'army', 'p4']],
      { scSnapshot: { P: 2, Q: 2, R: 1 } }
    )
    const removed = (rng: () => number) =>
      ['a1', 'a2', 'a3'].filter((id) => !applyFormPhase(testMap, s, { builds: [], disbands: [] }, rng).units.some((u) => u.id === id))
    expect(removed(() => 0)).toHaveLength(1)
    expect(new Set([removed(() => 0)[0], removed(() => 0.99)[0], removed(() => 0.5)[0]]).size).toBeGreaterThan(1)
  })

  it('власник вибрав не всіх: решту добирає випадок', () => {
    const s = formState(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p0'], ['a3', 'P', 'army', 'p4'], ['a4', 'P', 'army', 'p3']],
      { scSnapshot: { P: 2, Q: 2, R: 1 } }
    )
    const n = applyFormPhase(testMap, s, { builds: [], disbands: ['a1'] }, () => 0)
    expect(n.units.map((u) => u.id)).not.toContain('a1')
    expect(n.units).toHaveLength(2)
  })

  it('держава, що втратила всі рідні ЦС, вибуває: юніти зникають, ЦС стають нейтральними', () => {
    const s = formState(
      [['q1', 'Q', 'army', 'p1'], ['q2', 'Q', 'army', 'p2'], ['p', 'P', 'army', 'p0']],
      { scSnapshot: { P: 2, Q: 2, R: 1 } }
    )
    const n = applyFormPhase(testMap, s, { builds: [], disbands: [] })
    expect(n.eliminated).toEqual(['P'])
    expect(n.units.map((u) => u.id).sort()).toEqual(['q1', 'q2'])
    expect(n.owners['p1']).toBe('Q')
  })

  it('вибула держава втрачає всі провінції: ЦС і пофарбовані стають нейтральними, захоплене лишається за захопленим', () => {
    const owners = { ...createGame(testMap).owners, p3: 'P', p0: 'Q', p6: 'P' }
    const s = formState([['q1', 'Q', 'army', 'p1'], ['q2', 'Q', 'army', 'p2']], { owners, scSnapshot: { P: 2, Q: 2, R: 1 } })
    const n = applyFormPhase(testMap, s, { builds: [], disbands: [] })
    expect(n.eliminated).toEqual(['P'])
    expect(n.owners['p3']).toBeNull() // пофарбована без ЦС
    expect(n.owners['p6']).toBeNull() // чужий ЦС у власності вибулої
    expect(n.owners['p0']).toBe('Q') // захоплене іншою державою
    expect(n.owners['p1']).toBe('Q')
  })

  describe('перемога', () => {
    const owners = { ...createGame(testMap).owners, p1: 'Q', p2: 'Q', p6: 'Q' }
    // усього ЦС: 6 (p1,p2,p4,p5,p6,r1); у Q: p1,p2,p4,p5,p6 = 5 > 3
    const base = { owners, eliminated: [] as string[], victoryMode: 'majority' as const, alliances: [] }
    const pact = (a: string, b: string) => ({ a, b, announced: false })

    it('більше половини ЦС в однієї держави', () => {
      expect(findWinner(testMap, base)).toEqual(['Q'])
      expect(findWinner(testMap, { ...base, owners: createGame(testMap).owners })).toEqual([])
    })

    it('союзники перемагають разом, якщо ЦС групи разом більше половини', () => {
      const start = createGame(testMap).owners // P:2, Q:2, R:1 із 6
      expect(findWinner(testMap, { ...base, owners: start })).toEqual([])
      expect(findWinner(testMap, { ...base, owners: start, alliances: [pact('P', 'Q')] }).sort()).toEqual(['P', 'Q'])
      expect(findWinner(testMap, { ...base, owners: start, alliances: [pact('P', 'R')] })).toEqual([])
    })

    it('перемагають лише прямі союзники: союзник союзника не рахується', () => {
      // P:2, Q:1, R:2, p6 нічий: жодна пара прямих союзників не має 4 із 6, а трійка мала б 5
      const o = { ...createGame(testMap).owners, p1: 'P', p2: 'P', p4: 'Q', p5: 'R', p6: 'нічий', r1: 'R' }
      const chain = [pact('P', 'Q'), pact('Q', 'R')]
      expect(findWinner(testMap, { ...base, owners: o, alliances: chain })).toEqual([])
      expect(findWinner(testMap, { ...base, owners: o, alliances: [...chain, pact('P', 'R')] }).sort()).toEqual(['P', 'Q', 'R'])
      // Q+R = 4 із 6: перемагають лише вони, P (союзник лише Q) ні
      expect(findWinner(testMap, { ...base, owners: { ...o, p1: 'Q' }, alliances: chain }).sort()).toEqual(['Q', 'R'])
    })

    it('два різні набори з однаковою найбільшою сумою: переможця нема', () => {
      const o = { ...createGame(testMap).owners, p1: 'P', p2: 'P', p4: 'Q', p5: 'Q', p6: 'R', r1: 'R' } // P:2, Q:2, R:2
      expect(findWinner(testMap, { ...base, owners: o, alliances: [pact('P', 'Q'), pact('Q', 'R')] })).toEqual([])
    })

    it('режим «останній живий»: одна група або одна держава', () => {
      const last = { ...base, victoryMode: 'last' as const, eliminated: ['R'] }
      expect(findWinner(testMap, last)).toEqual([])
      expect(findWinner(testMap, { ...last, alliances: [pact('P', 'Q')] }).sort()).toEqual(['P', 'Q'])
      expect(findWinner(testMap, { ...last, eliminated: ['P', 'R'] })).toEqual(['Q'])
      const all3 = { ...base, victoryMode: 'last' as const }
      expect(findWinner(testMap, { ...all3, alliances: [pact('P', 'Q'), pact('Q', 'R')] })).toEqual([])
      expect(findWinner(testMap, { ...all3, alliances: [pact('P', 'Q'), pact('Q', 'R'), pact('R', 'P')] }).sort()).toEqual(['P', 'Q', 'R'])
    })
  })
})

describe('nextPaintTurn', () => {
  it('фарбування йде після ходів 1, 3, 5, а форм після 2, 4 (за реальним циклом фаз)', () => {
    let s = createGame(testMap)
    const seen: number[] = []
    for (let i = 0; i < 4; i++) {
      seen.push(nextPaintTurn(s))
      s = applyMovePhase(testMap, s, []).state
      s = s.phase === 'paint' ? applyPaintPhase(testMap, s) : applyFormPhase(testMap, s, { builds: [], disbands: [] })
    }
    expect(seen).toEqual([1, 3, 3, 5])
  })

  it('у фазі пофарбування це поточний хід', () => {
    expect(nextPaintTurn({ turn: 3, afterMove: 'paint' })).toBe(3)
    expect(nextPaintTurn({ turn: 4, afterMove: 'form' })).toBe(5)
  })
})
