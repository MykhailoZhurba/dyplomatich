import { describe, expect, it } from 'vitest'
import { applyMovePhase } from './game'
import { testMap, stateWith, at, type U } from './testkit'
import type { Order } from './types'

const run = (units: U[], orders: Order[]) => applyMovePhase(testMap, stateWith(units), orders)
const mv = (unit: string, to: string): Order => ({ type: 'move', unit, to })

describe('мув', () => {
  it('юніт заходить у порожню провінцію', () => {
    const { state } = run([['a1', 'P', 'army', 'p1']], [mv('a1', 'p0')])
    expect(at(state, 'a1')).toBe('p0')
  })

  it('двоє з рівною силою: у провінцію не заходить ніхто', () => {
    const { state } = run([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2']], [mv('a1', 'p0'), mv('a2', 'p0')])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p2'])
  })

  it('невалідний наказ перетворюється на Hold', () => {
    const { state, result } = run([['a1', 'P', 'army', 'p1']], [mv('a1', 'r1')])
    expect(at(state, 'a1')).toBe('p1')
    expect(result.report['a1']?.invalid).toBe(true)
  })

  it('армія не йде в море', () => {
    const { state } = run([['a1', 'P', 'army', 'p1']], [mv('a1', 'sA')])
    expect(at(state, 'a1')).toBe('p1')
  })
})

describe('сапмув', () => {
  it('підтримка дає силу 2 і перемагає силу 1', () => {
    const { state } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['a3', 'Q', 'army', 'p3']],
      [mv('a1', 'p0'), { type: 'supportMove', unit: 'a2', target: 'a1' }, mv('a3', 'p0')]
    )
    expect(at(state, 'a1')).toBe('p0')
    expect(at(state, 'a3')).toBe('p3')
  })

  it('підтримка без спільного кордону з ціллю нічого не дає', () => {
    const { state } = run(
      [['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p4']],
      [mv('a1', 'p4'), { type: 'supportMove', unit: 'a2', target: 'a1' }]
    )
    expect(at(state, 'a1')).toBe('p3')
    expect(at(state, 'q1')).toBe('p4')
  })

  it('підтримка зі спільним кордоном вибиває захисника', () => {
    const { state, result } = run(
      [['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p4']],
      [mv('a1', 'p4'), { type: 'supportMove', unit: 'a2', target: 'a1' }]
    )
    expect(at(state, 'a1')).toBe('p4')
    expect(result.dislodged).toEqual([{ unit: expect.objectContaining({ id: 'q1' }), attackFrom: 'p3' }])
    expect(state.phase).toBe('retreat')
  })

  it('сапмув для ворожого юніта стає Hold і нічого не дає', () => {
    const { state, result } = run(
      [['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p0'], ['q2', 'Q', 'army', 'p4']],
      [mv('a1', 'p0'), { type: 'supportMove', unit: 'q2', target: 'a1' }]
    )
    expect(result.report['q2']?.invalid).toBe(true)
    expect(at(state, 'a1')).toBe('p1')
  })

  it('сапмув для юніта, що стоїть, нічого не дає', () => {
    const { state } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p0'], ['q2', 'Q', 'army', 'p3']],
      [{ type: 'supportMove', unit: 'a2', target: 'a1' }, mv('q2', 'p2')]
    )
    expect(at(state, 'a1')).toBe('p1')
    expect(at(state, 'q1')).toBe('p0')
  })

  it('сапмув не робить переміщення атакою', () => {
    const { state, result } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p0']],
      [{ type: 'relocate', unit: 'a1', to: 'p0' }, { type: 'supportMove', unit: 'a2', target: 'a1' }]
    )
    expect([at(state, 'a1'), at(state, 'q1')]).toEqual(['p1', 'p0'])
    expect(result.dislodged).toEqual([])
  })

  it('власний юніт можна вибити', () => {
    const { result } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['a3', 'P', 'army', 'p0']],
      [mv('a1', 'p0'), { type: 'supportMove', unit: 'a2', target: 'a1' }]
    )
    expect(result.dislodged.map((d) => d.unit.id)).toEqual(['a3'])
  })
})

describe('сапхолд', () => {
  const attackers: U[] = [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p0']]
  const attack: Order[] = [mv('a1', 'p0'), { type: 'supportMove', unit: 'a2', target: 'a1' }]

  it('без підтримки оборони юніт вибитий', () => {
    expect(run(attackers, attack).result.dislodged).toHaveLength(1)
  })

  it('підтримка оборони робить захист рівним атаці, і атака не проходить', () => {
    const { state } = run([...attackers, ['q2', 'Q', 'army', 'p4']], [...attack, { type: 'supportHold', unit: 'q2', target: 'q1' }])
    expect(at(state, 'q1')).toBe('p0')
    expect(at(state, 'a1')).toBe('p1')
  })

  it('не можна підтримати юніт, який робить мув', () => {
    const { result } = run(
      [...attackers, ['q2', 'Q', 'army', 'p4']],
      [...attack, mv('q1', 'p6'), { type: 'supportHold', unit: 'q2', target: 'q1' }]
    )
    // q1 атакований, тож його мув збито, але захисту від сапхолду немає: підтримка ігнорується
    expect(result.dislodged.map((d) => d.unit.id)).toEqual(['q1'])
  })
})

describe('збивання наказу атакою', () => {
  it('атакований юніт втрачає підтримку, навіть якщо атака слабка і не проходить', () => {
    const { state, result } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p0'], ['q2', 'Q', 'army', 'p3']],
      [mv('a1', 'p0'), { type: 'supportMove', unit: 'a2', target: 'a1' }, mv('q2', 'p2')]
    )
    expect(result.report['a2']?.cut).toBe(true)
    expect(at(state, 'a1')).toBe('p1')
    expect(at(state, 'q1')).toBe('p0')
    expect(at(state, 'q2')).toBe('p3')
  })

  it('атакований юніт не йде, куди мав іти', () => {
    const { state, result } = run(
      [['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p6']],
      [mv('a1', 'p0'), mv('q1', 'p1')]
    )
    expect(result.report['a1']?.cut).toBe(true)
    expect([at(state, 'a1'), at(state, 'q1')]).toEqual(['p1', 'p6'])
  })

  it('кіл без ланцюга не рухається: кожного атакують', () => {
    const { state } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['a3', 'P', 'army', 'p0']],
      [mv('a1', 'p2'), mv('a2', 'p0'), mv('a3', 'p1')]
    )
    expect([at(state, 'a1'), at(state, 'a2'), at(state, 'a3')]).toEqual(['p1', 'p2', 'p0'])
  })
})

describe('зустрічна атака', () => {
  const pair: U[] = [['a1', 'P', 'army', 'p1'], ['a2', 'Q', 'army', 'p2'], ['a3', 'P', 'army', 'p0']]

  it('сильніший заходить, слабкий вибитий', () => {
    const { state, result } = run(pair, [
      mv('a1', 'p2'),
      mv('a2', 'p1'),
      { type: 'supportMove', unit: 'a3', target: 'a1' }
    ])
    expect(at(state, 'a1')).toBe('p2')
    expect(result.dislodged.map((d) => d.unit.id)).toEqual(['a2'])
  })

  it('при рівній силі обидва лишаються і ніхто не відступає', () => {
    const { state, result } = run(pair, [mv('a1', 'p2'), mv('a2', 'p1')])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p2'])
    expect(result.dislodged).toEqual([])
    expect(state.phase).toBe('paint')
  })
})

describe('переміщення і ланцюг', () => {
  const rel = (unit: string, to: string): Order => ({ type: 'relocate', unit, to })
  const line: U[] = [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2']]

  it('переміщення в порожню провінцію це звичайний рух', () => {
    expect(at(run([['a1', 'P', 'army', 'p1']], [rel('a1', 'p0')]).state, 'a1')).toBe('p0')
  })

  it('переміщення лише в сусідню провінцію', () => {
    const { result } = run([['a1', 'P', 'army', 'p1']], [rel('a1', 'p4')])
    expect(result.report['a1']?.invalid).toBe(true)
  })

  it('юніти йдуть ланцюгом, коли кожен переміщується в провінцію попереднього', () => {
    const { state } = run(line, [rel('a1', 'p2'), rel('a2', 'p3')])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p2', 'p3'])
  })

  it('мув у провінцію юніта, що йде, є атакою: його наказ збито і ніхто не рухається', () => {
    const { state, result } = run(line, [mv('a1', 'p2'), mv('a2', 'p3')])
    expect(result.report['a2']?.cut).toBe(true)
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p2'])
  })

  it('перший юніт ланцюга може бути мувом, який бере провінцію', () => {
    const { state, result } = run(
      [...line, ['a3', 'P', 'army', 'p0'], ['q1', 'Q', 'army', 'p3']],
      [rel('a1', 'p2'), mv('a2', 'p3'), { type: 'supportMove', unit: 'a3', target: 'a2' }]
    )
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p2', 'p3'])
    expect(result.dislodged.map((d) => d.unit.id)).toEqual(['q1'])
  })

  it('перший юніт не взяв провінцію: усі переміщення ланцюга анулюються', () => {
    const { state } = run(
      [...line, ['q1', 'Q', 'army', 'p4']],
      [rel('a1', 'p2'), rel('a2', 'p3'), mv('q1', 'p3')] // переміщення a2 поступається атаці q1
    )
    expect([at(state, 'a1'), at(state, 'a2'), at(state, 'q1')]).toEqual(['p1', 'p2', 'p3'])
  })

  it('переміщення в провінцію юніта, що стоїть, не атакує: наказ того юніта не збито, обидва на місці', () => {
    const { state, result } = run(
      [['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p0'], ['q2', 'Q', 'army', 'p4']],
      [rel('a1', 'p0'), { type: 'supportHold', unit: 'q1', target: 'q2' }]
    )
    expect(result.report['q1']?.cut).toBe(false)
    expect(result.report['a1']?.moved).toBe(false)
    expect([at(state, 'a1'), at(state, 'q1')]).toEqual(['p1', 'p0'])
  })

  it('переміщення в провінцію свого юніта, що стоїть, нічого не робить', () => {
    const { state, result } = run([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p0']], [rel('a1', 'p0')])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p0'])
    expect(result.dislodged).toEqual([])
  })

  it('переміщення не заходить туди, куди йде атака, і не заважає їй', () => {
    const { state } = run([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p3']], [rel('a1', 'p2'), mv('q1', 'p2')])
    expect([at(state, 'a1'), at(state, 'q1')]).toEqual(['p1', 'p2'])
  })

  it('два переміщення в одну порожню провінцію: ніхто не заходить', () => {
    const { state } = run([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p3']], [rel('a1', 'p2'), rel('a2', 'p2')])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p3'])
  })

  it('атака на юніт усередині ланцюга: попереду йдуть далі, атакований стоїть, позаду зупиняються', () => {
    const { state, result } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['a3', 'P', 'army', 'p3'], ['q1', 'Q', 'army', 'p0']],
      [rel('a1', 'p2'), rel('a2', 'p3'), rel('a3', 'p4'), mv('q1', 'p2')]
    )
    expect(result.report['a2']?.cut).toBe(true)
    expect([at(state, 'a1'), at(state, 'a2'), at(state, 'a3'), at(state, 'q1')]).toEqual(['p1', 'p2', 'p4', 'p0'])
  })

  it('замкнене коло переміщень рухається', () => {
    const { state } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['a3', 'P', 'army', 'p0']],
      [rel('a1', 'p2'), rel('a2', 'p0'), rel('a3', 'p1')]
    )
    expect([at(state, 'a1'), at(state, 'a2'), at(state, 'a3')]).toEqual(['p2', 'p0', 'p1'])
  })

  it('два свої юніти міняються місцями переміщенням', () => {
    const { state, result } = run([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2']], [rel('a1', 'p2'), rel('a2', 'p1')])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p2', 'p1'])
    expect(result.dislodged).toEqual([])
  })

  it('мув у провінцію юніта, що переміщується назустріч, збиває переміщення: обидва стоять', () => {
    const { state } = run([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2']], [rel('a1', 'p2'), mv('a2', 'p1')])
    expect([at(state, 'a1'), at(state, 'a2')]).toEqual(['p1', 'p2'])
  })

  it('обмін переміщеннями зривається, якщо в одну з провінцій іде сильніша атака', () => {
    const { state, result } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p3'], ['q2', 'Q', 'army', 'p0']],
      [rel('a1', 'p2'), rel('a2', 'p1'), mv('q1', 'p2'), { type: 'supportMove', unit: 'q2', target: 'q1' }]
    )
    expect([at(state, 'a1'), at(state, 'q1')]).toEqual(['p1', 'p2'])
    expect(result.dislodged.map((d) => d.unit.id)).toEqual(['a2'])
  })

  it('кіл з мувів без переміщень не рухається: кожного атакують', () => {
    const { state } = run(
      [['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['a3', 'P', 'army', 'p0']],
      [mv('a1', 'p2'), mv('a2', 'p0'), mv('a3', 'p1')]
    )
    expect([at(state, 'a1'), at(state, 'a2'), at(state, 'a3')]).toEqual(['p1', 'p2', 'p0'])
  })
})

describe('конвой', () => {
  const convoy: U[] = [['a1', 'P', 'army', 'p1'], ['f1', 'P', 'fleet', 'sA'], ['f2', 'P', 'fleet', 'sB']]
  const orders: Order[] = [
    mv('a1', 'p4'),
    { type: 'convoy', unit: 'f1', army: 'a1', to: 'p4' },
    { type: 'convoy', unit: 'f2', army: 'a1', to: 'p4' }
  ]

  it('армія переходить через ланцюг флотів', () => {
    expect(at(run(convoy, orders).state, 'a1')).toBe('p4')
  })

  it('без повного ланцюга флотів армія стоїть', () => {
    expect(at(run(convoy, orders.slice(0, 2)).state, 'a1')).toBe('p1')
  })

  it('атака на будь-який флот збиває конвой', () => {
    const { state, result } = run([...convoy, ['qf', 'Q', 'fleet', 'p5']], [...orders, mv('qf', 'sB')])
    expect(result.report['f2']?.cut).toBe(true)
    expect(at(state, 'a1')).toBe('p1')
  })

  it('висадку можна підсилити сапмувом', () => {
    const { state, result } = run(
      [...convoy, ['q1', 'Q', 'army', 'p4'], ['a2', 'P', 'army', 'p5']],
      [...orders, { type: 'supportMove', unit: 'a2', target: 'a1' }]
    )
    expect(at(state, 'a1')).toBe('p4')
    expect(result.dislodged.map((d) => d.unit.id)).toEqual(['q1'])
  })
})

describe('розділені береги', () => {
  it('флот заходить на берег NC з моря, що до нього межує', () => {
    const { state } = run([['f1', 'P', 'fleet', 'sA']], [mv('f1', 'x/nc')])
    expect(at(state, 'f1')).toBe('x/nc')
  })

  it('флот не може зайти на SC з моря, що межує лише з NC', () => {
    const { state } = run([['f1', 'P', 'fleet', 'sA']], [mv('f1', 'x/sc')])
    expect(at(state, 'f1')).toBe('sA')
  })

  it('флот з NC виходить лише в море NC', () => {
    const { state } = run([['f1', 'P', 'fleet', 'x/nc'], ['f2', 'P', 'fleet', 'x/sc']], [mv('f1', 'sB'), mv('f2', 'sA')])
    expect([at(state, 'f1'), at(state, 'f2')]).toEqual(['x/nc', 'x/sc'])
  })

  it('армія ігнорує береги й заходить у провінцію', () => {
    const { state } = run([['a1', 'P', 'army', 'p0']], [mv('a1', 'x')])
    expect(at(state, 'a1')).toBe('x')
  })
})
