import { describe, expect, it } from 'vitest'
import { applyFormPhase, applyMovePhase, applyPaintPhase, applyRetreatPhase } from './game'
import { stateWith, testMap, type U } from './testkit'
import {
  acceptTreaty, announceTreaty, cancelTreaty, checkTreaties, declineTreaty, expireTreaties, hasNonAggression, proposeTreaty,
  recordViolations, visibleTreaties, MAX_CLAUSES, MAX_TREATIES_PER_PAIR, type Clause
} from './treaty'
import type { GameState, Order } from './types'

const NA = (until: number): Clause => ({ t: 'nonAggression', until })
const claim = (province: string, by: string): Clause => ({ t: 'claim', province, by })

/** Договір між двома державами, одразу чинний */
const signed = (s: GameState, from: string, to: string, clauses: Clause[]): GameState => {
  const p = proposeTreaty(testMap, s, from, to, clauses)
  return acceptTreaty(p, to, p.treaties?.at(-1)?.id as number)
}
const mv = (unit: string, to: string): Order => ({ type: 'move', unit, to })

describe('договори: життєвий цикл', () => {
  const s0 = stateWith([])

  it('пропозиція стає чинною після прийняття другою стороною й спершу таємна', () => {
    const s1 = proposeTreaty(testMap, s0, 'P', 'Q', [NA(5)])
    expect(s1.treaties).toHaveLength(1)
    expect(s1.treaties?.[0]).toMatchObject({ a: 'P', b: 'Q', status: 'proposed', announced: false, proposedBy: 'P', since: 1, violations: [] })
    const s2 = acceptTreaty(s1, 'Q', 1)
    expect(s2.treaties?.[0]).toMatchObject({ status: 'active', announced: false })
  })

  it('договір не потребує союзу', () => {
    const s = signed(s0, 'P', 'Q', [NA(5)])
    expect(s.alliances).toEqual([])
    expect(s.treaties).toHaveLength(1)
  })

  it('пропонувальник сам прийняти чи відхилити не може, а сторонній тим паче', () => {
    const s1 = proposeTreaty(testMap, s0, 'P', 'Q', [NA(5)])
    expect(() => acceptTreaty(s1, 'P', 1)).toThrow()
    expect(() => declineTreaty(s1, 'P', 1)).toThrow()
    expect(() => acceptTreaty(s1, 'R', 1)).toThrow()
    expect(() => acceptTreaty(s1, 'Q', 99)).toThrow()
  })

  it('відхилення прибирає пропозицію, а чинний договір відхилити не можна', () => {
    const s1 = proposeTreaty(testMap, s0, 'P', 'Q', [NA(5)])
    expect(declineTreaty(s1, 'Q', 1).treaties).toEqual([])
    expect(() => declineTreaty(acceptTreaty(s1, 'Q', 1), 'Q', 1)).toThrow()
  })

  it('скасувати може будь-яка сторона в будь-який момент, і пропозицію, і чинний договір', () => {
    const s1 = proposeTreaty(testMap, s0, 'P', 'Q', [NA(5)])
    expect(cancelTreaty(s1, 'P', 1).treaties).toEqual([])
    expect(cancelTreaty(acceptTreaty(s1, 'Q', 1), 'Q', 1).treaties).toEqual([])
    expect(() => cancelTreaty(s1, 'R', 1)).toThrow()
  })

  it('оголосити можна лише чинний договір і лише стороні', () => {
    const s1 = proposeTreaty(testMap, s0, 'P', 'Q', [NA(5)])
    expect(() => announceTreaty(s1, 'P', 1)).toThrow()
    const s2 = acceptTreaty(s1, 'Q', 1)
    expect(() => announceTreaty(s2, 'R', 1)).toThrow()
    expect(announceTreaty(s2, 'Q', 1).treaties?.[0]?.announced).toBe(true)
  })

  it('повторна така сама пропозиція нічого не міняє', () => {
    const s1 = proposeTreaty(testMap, s0, 'P', 'Q', [NA(5)])
    expect(proposeTreaty(testMap, s1, 'P', 'Q', [NA(5)])).toBe(s1)
  })

  it('id договорів не повторюються навіть після скасування', () => {
    const s1 = proposeTreaty(testMap, s0, 'P', 'Q', [NA(5)])
    const s2 = proposeTreaty(testMap, cancelTreaty(s1, 'P', 1), 'P', 'Q', [NA(6)])
    expect(s2.treaties?.[0]?.id).toBe(2)
  })

  it('старий стан без договорів працює', () => {
    expect(s0.treaties).toBeUndefined()
    expect(visibleTreaties(s0, 'P')).toEqual([])
    expect(hasNonAggression(s0, 'P', 'Q')).toBe(false)
    expect(expireTreaties(s0)).toBe(s0)
  })
})

describe('договори: обмеження', () => {
  const s0 = stateWith([])

  it('до 5 пунктів, не менше одного', () => {
    expect(() => proposeTreaty(testMap, s0, 'P', 'Q', [])).toThrow()
    const six: Clause[] = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'].map((p) => claim(p, 'P'))
    expect(six.length).toBe(MAX_CLAUSES + 1)
    expect(() => proposeTreaty(testMap, s0, 'P', 'Q', six)).toThrow()
    expect(() => proposeTreaty(testMap, s0, 'P', 'Q', six.slice(0, 5))).not.toThrow()
  })

  it('ненапад: термін не в минулому й не надто далекий', () => {
    const s = stateWith([], { turn: 4 })
    expect(() => proposeTreaty(testMap, s, 'P', 'Q', [NA(3)])).toThrow()
    expect(() => proposeTreaty(testMap, s, 'P', 'Q', [NA(4.5)])).toThrow()
    expect(() => proposeTreaty(testMap, s, 'P', 'Q', [NA(100000)])).toThrow()
    expect(() => proposeTreaty(testMap, s, 'P', 'Q', [NA(4)])).not.toThrow()
  })

  it('претензія: існуюча суходільна провінція, і «за» одна зі сторін', () => {
    expect(() => proposeTreaty(testMap, s0, 'P', 'Q', [claim('nowhere', 'P')])).toThrow()
    expect(() => proposeTreaty(testMap, s0, 'P', 'Q', [claim('sA', 'P')])).toThrow()
    expect(() => proposeTreaty(testMap, s0, 'P', 'Q', [claim('p0', 'R')])).toThrow()
    expect(() => proposeTreaty(testMap, s0, 'P', 'Q', [claim('p0', 'Q')])).not.toThrow()
  })

  it('однакові пункти не повторюються', () => {
    expect(() => proposeTreaty(testMap, s0, 'P', 'Q', [NA(5), NA(5)])).toThrow()
  })

  it('не більше 10 договорів у парі', () => {
    let s = s0
    for (let i = 0; i < MAX_TREATIES_PER_PAIR; i++) s = proposeTreaty(testMap, s, 'P', 'Q', [NA(2 + i)])
    expect(() => proposeTreaty(testMap, s, 'Q', 'P', [NA(50)])).toThrow()
    // інша пара не зачеплена
    expect(() => proposeTreaty(testMap, s, 'P', 'R', [NA(50)])).not.toThrow()
  })

  it('себе, невідому й вибулу державу не можна', () => {
    expect(() => proposeTreaty(testMap, s0, 'P', 'P', [NA(5)])).toThrow()
    expect(() => proposeTreaty(testMap, s0, 'P', 'Z', [NA(5)])).toThrow()
    expect(() => proposeTreaty(testMap, stateWith([], { eliminated: ['Q'] }), 'P', 'Q', [NA(5)])).toThrow()
  })
})

describe('договори: видимість', () => {
  const s = signed(signed(stateWith([]), 'P', 'Q', [NA(5)]), 'Q', 'R', [NA(6)])
  const withProposal = proposeTreaty(testMap, s, 'P', 'R', [claim('p0', 'P')])

  it('таємний договір бачать лише сторони, адмін бачить усі', () => {
    expect(visibleTreaties(withProposal, 'P').map((t) => t.id)).toEqual([1, 3])
    expect(visibleTreaties(withProposal, 'Q').map((t) => t.id)).toEqual([1, 2])
    expect(visibleTreaties(withProposal, 'R').map((t) => t.id)).toEqual([2, 3])
    expect(visibleTreaties(withProposal, 'admin')).toHaveLength(3)
  })

  it('оголошений чинний договір бачать усі, а пропозицію (навіть «оголошену») ні', () => {
    const open = announceTreaty(withProposal, 'P', 1)
    expect(visibleTreaties(open, 'R').map((t) => t.id)).toEqual([1, 2, 3])
    expect(visibleTreaties(open, 'nobody').map((t) => t.id)).toEqual([1])
  })
})

describe('договори: спливання', () => {
  it('ненапад зникає з початком ходу після терміну, договір без пунктів закінчується', () => {
    const s = signed(stateWith([], { turn: 2 }), 'P', 'Q', [NA(2), claim('p0', 'P')])
    const t3 = expireTreaties({ ...s, turn: 3 })
    expect(t3.treaties?.[0]?.clauses).toEqual([claim('p0', 'P')])
    const only = signed(stateWith([], { turn: 2 }), 'P', 'Q', [NA(2)])
    expect(expireTreaties({ ...only, turn: 2 }).treaties).toHaveLength(1)
    expect(expireTreaties({ ...only, turn: 3 }).treaties).toEqual([])
  })

  it('ненапад діє на ході N, а на ході N+1 уже ні', () => {
    const s = signed(stateWith([]), 'P', 'Q', [NA(1)])
    expect(hasNonAggression(s, 'Q', 'P')).toBe(true)
    expect(hasNonAggression({ ...s, turn: 2 }, 'P', 'Q')).toBe(false)
  })

  it('ПОФАРБУВАННЯ й ФОРМ переводять хід і прибирають прострочене', () => {
    const s = signed(stateWith([], { phase: 'paint' }), 'P', 'Q', [NA(1)])
    expect(applyPaintPhase(testMap, s).treaties).toEqual([])
    const f = signed(stateWith([['p', 'P', 'army', 'p1']], { phase: 'form', afterMove: 'form' }), 'P', 'Q', [NA(1), NA(9)])
    expect(applyFormPhase(testMap, f, { builds: [], disbands: [] }).treaties?.[0]?.clauses).toEqual([NA(9)])
  })

  it('договори вибулої держави зникають у ФОРМІ', () => {
    // Q не має юнітів, а P стоїть на обох рідних ЦС Q
    const base = stateWith([['a', 'P', 'army', 'p4'], ['b', 'P', 'army', 'p5']], { phase: 'form', afterMove: 'form' })
    const s = signed(signed(base, 'P', 'Q', [NA(9)]), 'P', 'R', [NA(9)])
    const next = applyFormPhase(testMap, s, { builds: [], disbands: [] })
    expect(next.eliminated).toContain('Q')
    expect(next.treaties?.map((t) => t.b)).toEqual(['R'])
  })
})

describe('порушення ненападу', () => {
  /** P (p3) і Q (p4, p5) мають ненапад до ходу 3. Накази й рушій дають результат */
  const check = (units: U[], orders: Order[], extra: (s: GameState) => GameState = (s) => s) => {
    const base = extra(signed(stateWith(units), 'P', 'Q', [NA(3)]))
    const { state, result } = applyMovePhase(testMap, base, orders)
    return checkTreaties(testMap, base, state, orders, result)
  }
  const violators = (v: ReturnType<typeof check>) => v.map((x) => x.violator)

  it('мув на провінцію, де стоїть юніт партнера, навіть невдалий', () => {
    const v = check([['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4'], ['q2', 'Q', 'army', 'p5']], [mv('a', 'p4'), { type: 'supportHold', unit: 'q2', target: 'q' }])
    expect(v).toEqual([{ treatyId: 1, violator: 'P', clause: NA(3) }])
  })

  it('мув на порожню провінцію, що належить партнеру (вхід)', () => {
    expect(violators(check([['a', 'P', 'army', 'p6']], [mv('a', 'p5')]))).toEqual(['P'])
  })

  it('мув на нейтральну чи свою провінцію не порушує', () => {
    expect(check([['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4']], [mv('a', 'p0')])).toEqual([])
    expect(check([['a', 'P', 'army', 'p3']], [mv('a', 'p2')])).toEqual([])
  })

  it('переміщення нікого не атакує, але вхід на землі партнера порушує', () => {
    expect(check([['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p0']], [{ type: 'relocate', unit: 'a', to: 'p0' }])).toEqual([])
    expect(violators(check([['a', 'P', 'army', 'p6']], [{ type: 'relocate', unit: 'a', to: 'p5' }]))).toEqual(['P'])
  })

  it('сапмув на мув у землі партнера порушує, навіть якщо підтримує союзник чи свій', () => {
    const units: U[] = [['m', 'R', 'army', 'p6'], ['s', 'P', 'army', 'p4'], ['q', 'Q', 'army', 'p5']]
    // R іде в p5, де стоїть Q; P підтримує мув R
    const v = check(units, [mv('m', 'p5'), { type: 'supportMove', unit: 's', target: 'm' }], (s) => ({ ...s, alliances: [{ a: 'P', b: 'R', announced: false }] }))
    expect(v).toEqual([{ treatyId: 1, violator: 'P', clause: NA(3) }])
  })

  it('сапмув на мув, що нікого не зачіпає, не порушує', () => {
    const units: U[] = [['m', 'P', 'army', 'p3'], ['s', 'P', 'army', 'p2'], ['q', 'Q', 'army', 'p4']]
    expect(check(units, [mv('m', 'p0'), { type: 'supportMove', unit: 's', target: 'm' }])).toEqual([])
  })

  it('сапмув на юніт, який нікуди не йде, не порушує', () => {
    const units: U[] = [['m', 'P', 'army', 'p3'], ['s', 'P', 'army', 'p2'], ['q', 'Q', 'army', 'p4']]
    expect(check(units, [{ type: 'supportMove', unit: 's', target: 'm' }])).toEqual([])
  })

  it('мув третьої держави на партнера не порушує договір P з Q', () => {
    expect(check([['r', 'R', 'army', 'p6'], ['q', 'Q', 'army', 'p5'], ['a', 'P', 'army', 'p2']], [mv('r', 'p5')])).toEqual([])
  })

  it('невалідний наказ (Hold) не порушує', () => {
    expect(check([['a', 'P', 'fleet', 'p1'], ['q', 'Q', 'army', 'p4']], [mv('a', 'p4')])).toEqual([])
  })

  it('вибивання юніта партнера порушує, а порушник тут той, хто вибив', () => {
    const units: U[] = [['a', 'P', 'army', 'p3'], ['s', 'P', 'army', 'p0'], ['q', 'Q', 'army', 'p4']]
    const orders: Order[] = [mv('a', 'p4'), { type: 'supportMove', unit: 's', target: 'a' }]
    const base = signed(stateWith(units), 'P', 'Q', [NA(3)])
    const { state, result } = applyMovePhase(testMap, base, orders)
    expect(result.dislodged).toHaveLength(1)
    expect(checkTreaties(testMap, base, state, orders, result)).toEqual([{ treatyId: 1, violator: 'P', clause: NA(3) }])
  })

  it('обидві сторони можуть порушити одночасно', () => {
    const units: U[] = [['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4'], ['a2', 'P', 'army', 'p2'], ['q2', 'Q', 'army', 'p5']]
    expect(violators(check(units, [mv('a', 'p4'), mv('q', 'p3')])).sort()).toEqual(['P', 'Q'])
  })

  it('чужі накази не роблять тебе порушником', () => {
    // Q ходить у p0; відомості про накази P не потрібні для вироку Q
    const units: U[] = [['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4']]
    expect(check(units, [mv('q', 'p0'), { type: 'hold', unit: 'a' }])).toEqual([])
  })

  it('прострочений ненапад, пропозиція й договір іншої пари не діють', () => {
    const units: U[] = [['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4']]
    const expired = signed(stateWith(units, { turn: 4 }), 'P', 'Q', [NA(4)])
    const late = { ...expired, treaties: expired.treaties?.map((t) => ({ ...t, clauses: [NA(3)] })) }
    const r1 = applyMovePhase(testMap, late as GameState, [mv('a', 'p4')])
    expect(checkTreaties(testMap, late as GameState, r1.state, [mv('a', 'p4')], r1.result)).toEqual([])
    const proposed = proposeTreaty(testMap, stateWith(units), 'P', 'Q', [NA(3)])
    const r2 = applyMovePhase(testMap, proposed, [mv('a', 'p4')])
    expect(checkTreaties(testMap, proposed, r2.state, [mv('a', 'p4')], r2.result)).toEqual([])
    const other = signed(stateWith(units), 'P', 'R', [NA(3)])
    const r3 = applyMovePhase(testMap, other, [mv('a', 'p4')])
    expect(checkTreaties(testMap, other, r3.state, [mv('a', 'p4')], r3.result)).toEqual([])
  })

  it('кілька договорів: порушення стосується кожного з чинним ненападом', () => {
    const units: U[] = [['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p4']]
    const base = signed(signed(stateWith(units), 'P', 'Q', [NA(3)]), 'Q', 'P', [NA(5), claim('p0', 'Q')])
    const { state, result } = applyMovePhase(testMap, base, [mv('a', 'p4')])
    const v = checkTreaties(testMap, base, state, [mv('a', 'p4')], result)
    expect(v.map((x) => [x.treatyId, x.clause.t])).toEqual([[1, 'nonAggression'], [2, 'nonAggression']])
  })
})

describe('порушення претензій', () => {
  it('юніт іншої сторони зайшов у провінцію, що «за» партнером', () => {
    const base = signed(stateWith([['a', 'P', 'army', 'p3']]), 'P', 'Q', [claim('p0', 'Q')])
    const { state, result } = applyMovePhase(testMap, base, [mv('a', 'p0')])
    expect(checkTreaties(testMap, base, state, [mv('a', 'p0')], result)).toEqual([{ treatyId: 1, violator: 'P', clause: claim('p0', 'Q') }])
  })

  it('претензія діє в обидва боки: «ваша» і «моя»', () => {
    const base = signed(stateWith([['q', 'Q', 'army', 'p4']]), 'P', 'Q', [claim('p0', 'P')])
    const { state, result } = applyMovePhase(testMap, base, [mv('q', 'p0')])
    expect(checkTreaties(testMap, base, state, [mv('q', 'p0')], result)[0]).toMatchObject({ violator: 'Q' })
  })

  it('володар претензії сам може заходити, і юніт, що вже стояв, не порушує', () => {
    const base = signed(stateWith([['a', 'P', 'army', 'p3'], ['q', 'Q', 'army', 'p0']]), 'P', 'Q', [claim('p0', 'Q')])
    const orders = [mv('a', 'p2')]
    const { state, result } = applyMovePhase(testMap, base, orders)
    expect(checkTreaties(testMap, base, state, orders, result)).toEqual([])
  })

  it('невдалий мув не порушує претензію: вона перевіряється за фактом', () => {
    const base = signed(stateWith([['a', 'P', 'army', 'p3'], ['r', 'R', 'army', 'p1']]), 'P', 'Q', [claim('p0', 'Q')])
    const orders = [mv('a', 'p0'), mv('r', 'p0')]
    const { state, result } = applyMovePhase(testMap, base, orders)
    expect(checkTreaties(testMap, base, state, orders, result)).toEqual([])
  })

  it('відступ у провінцію з претензією порушує', () => {
    const base = signed(stateWith([['a', 'P', 'army', 'p3'], ['b', 'Q', 'army', 'p4'], ['c', 'Q', 'army', 'p5']], {
      phase: 'retreat', retreats: [{ unit: { id: 'a', owner: 'P', type: 'army', at: 'p3', name: 'a' }, attackFrom: 'p4' }]
    }), 'P', 'Q', [claim('p0', 'Q')])
    const after = applyRetreatPhase(testMap, base, [{ unit: 'a', to: 'p0' }])
    expect(checkTreaties(testMap, base, after)).toEqual([{ treatyId: 1, violator: 'P', clause: claim('p0', 'Q') }])
  })

  it('пофарбування провінції, що «за» партнером, порушує', () => {
    const base = signed(stateWith([['a', 'P', 'army', 'p0']], { phase: 'paint' }), 'P', 'Q', [claim('p0', 'Q')])
    const after = applyPaintPhase(testMap, base)
    expect(checkTreaties(testMap, base, after)).toEqual([{ treatyId: 1, violator: 'P', clause: claim('p0', 'Q') }])
  })

  it('захоплення ТЦК у ФОРМІ порушує, а вже свій ТЦК ні', () => {
    const base = signed(stateWith([['a', 'P', 'army', 'p6']], { phase: 'form', afterMove: 'form' }), 'P', 'Q', [claim('p6', 'Q'), claim('p1', 'P')])
    const after = applyFormPhase(testMap, base, { builds: [], disbands: [] })
    expect(checkTreaties(testMap, base, after)).toEqual([{ treatyId: 1, violator: 'P', clause: claim('p6', 'Q') }])
  })

  it('збудований у своєму ТЦК юніт претензії партнера не порушує', () => {
    const base = signed(stateWith([], { phase: 'form', afterMove: 'form' }), 'P', 'Q', [claim('p1', 'Q')])
    const after = applyFormPhase(testMap, base, { builds: [{ owner: 'P', type: 'army', at: 'p1' }], disbands: [] })
    expect(after.units).toHaveLength(1)
    expect(checkTreaties(testMap, base, after)).toEqual([])
  })
})

describe('історія порушень', () => {
  it('порушення пишеться в договір, те саме за той самий хід вдруге не рахується', () => {
    const base = signed(stateWith([['a', 'P', 'army', 'p6']], { turn: 2 }), 'P', 'Q', [NA(3), claim('p5', 'Q')])
    const found = [{ treatyId: 1, violator: 'P', clause: NA(3) }]
    const r1 = recordViolations(base, found, 2)
    expect(r1.fresh).toEqual(found)
    expect(r1.state.treaties?.[0]?.violations).toEqual([{ turn: 2, by: 'P', clause: NA(3) }])
    const r2 = recordViolations(r1.state, found, 2)
    expect(r2.fresh).toEqual([])
    expect(r2.state).toBe(r1.state)
    expect(recordViolations(r1.state, found, 3).fresh).toEqual(found)
  })

  it('порушення договору, якого вже немає, ігнорується, а історія обмежена', () => {
    const base = signed(stateWith([]), 'P', 'Q', [NA(99)])
    expect(recordViolations(base, [{ treatyId: 7, violator: 'P', clause: NA(99) }], 1).fresh).toEqual([])
    let s = base
    for (let turn = 1; turn <= 30; turn++) s = recordViolations(s, [{ treatyId: 1, violator: 'P', clause: NA(99) }], turn).state
    expect(s.treaties?.[0]?.violations).toHaveLength(20)
    expect(s.treaties?.[0]?.violations.at(-1)?.turn).toBe(30)
  })
})
