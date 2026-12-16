import { describe, expect, it } from 'vitest'
import { applyFormPhase, applyMovePhase, applyPaintPhase, applyRetreatPhase } from './game'
import { appendSummary, continuesSummary, eventProvinces, MAX_SUMMARY_EVENTS, summarizePhase, type SummaryEvent } from './summary'
import { stateWith, testMap, type U } from './testkit'
import type { GameState, Order } from './types'

const mv = (unit: string, to: string): Order => ({ type: 'move', unit, to })
const kinds = (events: SummaryEvent[]) => events.map((e) => e.kind)
const run = (units: U[], orders: Order[], patch: Partial<GameState> = {}) => {
  const before = stateWith(units, patch)
  const { state, result } = applyMovePhase(testMap, before, orders)
  return { before, state, result }
}
const summarize = (r: ReturnType<typeof run>, viewer: string | null, visible?: (p: string) => boolean) =>
  summarizePhase(testMap, r.before, r.state, r.result, viewer, visible)

describe('підсумок ХОДУ: рух і вибивання', () => {
  it('юніт, що пересунувся, потрапляє в підсумок для будь-якого глядача', () => {
    const r = run([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p4']], [mv('a1', 'p0')])
    for (const viewer of ['P', 'Q', 'R', null]) {
      const moves = summarize(r, viewer).filter((e) => e.kind === 'move')
      expect(moves).toHaveLength(1)
      expect(moves[0]).toMatchObject({ power: 'P', from: 'p1', to: 'p0', unit: { id: 'a1', type: 'army' } })
      expect(eventProvinces(moves[0]!)).toEqual(['p0', 'p1'])
    }
  })

  it('вибитий юніт видно всім: з якої провінції прийшла атака і хто атакував', () => {
    const r = run(
      [['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p4']],
      [mv('a1', 'p4'), { type: 'supportMove', unit: 'a2', target: 'a1' }]
    )
    for (const viewer of ['P', 'Q', 'R']) {
      const d = summarize(r, viewer).filter((e) => e.kind === 'dislodged')
      expect(d).toEqual([expect.objectContaining({ power: 'Q', other: 'P', from: 'p4', attackFrom: 'p3', unit: expect.objectContaining({ id: 'q1' }) })])
    }
  })

  it('вибитий юніт не потрапляє ще й у невдалі накази', () => {
    const r = run(
      [['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p4']],
      [mv('a1', 'p4'), { type: 'supportMove', unit: 'a2', target: 'a1' }, mv('q1', 'p0')]
    )
    expect(kinds(summarize(r, 'Q'))).not.toContain('failed')
  })

  it('без жодних змін підсумок порожній', () => {
    const r = run([['a1', 'P', 'army', 'p1']], [])
    expect(summarize(r, 'P')).toEqual([])
  })
})

describe('підсумок ХОДУ: причини невдач лише для власних юнітів', () => {
  const clash = () => run([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2'], ['q1', 'Q', 'army', 'p4']], [mv('a1', 'p0'), mv('a2', 'p0'), mv('q1', 'p5')])

  it('власний мув, що відбито рівною силою, має причину bounced', () => {
    const f = summarize(clash(), 'P').filter((e) => e.kind === 'failed')
    expect(f.map((e) => [e.unit?.id, e.reason, e.to])).toEqual([['a1', 'bounced', 'p0'], ['a2', 'bounced', 'p0']])
  })

  it('чужий глядач не бачить жодної причини, лише те, що видно з карти', () => {
    const r = clash()
    const q = summarize(r, 'Q')
    expect(kinds(q)).not.toContain('failed')
    expect(JSON.stringify(q)).not.toContain('bounced')
    expect(q.some((e) => e.power === 'P')).toBe(false)
  })

  it('збитий наказ: власник бачить причину cut, а чужий нічого', () => {
    const r = run([['a1', 'P', 'army', 'p3'], ['q1', 'Q', 'army', 'p4']], [mv('a1', 'p4'), mv('q1', 'p0')])
    const own = summarize(r, 'Q').filter((e) => e.kind === 'failed')
    expect(own).toEqual([expect.objectContaining({ unit: expect.objectContaining({ id: 'q1' }), reason: 'cut', order: 'move', to: 'p0' })])
    expect(summarize(r, 'R').filter((e) => e.kind === 'failed')).toEqual([])
    expect(summarize(r, 'P').filter((e) => e.kind === 'failed' && e.unit?.id === 'q1')).toEqual([])
  })

  it('збитий сапмув теж має причину cut', () => {
    const r = run(
      [['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p4'], ['q2', 'Q', 'army', 'p6']],
      [mv('a1', 'p4'), { type: 'supportMove', unit: 'a2', target: 'a1' }, mv('q2', 'p5')]
    )
    const f = summarize(r, 'P').filter((e) => e.kind === 'failed')
    expect(f.map((e) => [e.unit?.id, e.reason, e.order])).toContainEqual(['a2', 'cut', 'supportMove'])
  })

  it('невалідний наказ: причина invalid лише для власника', () => {
    const r = run([['a1', 'P', 'army', 'p1']], [mv('a1', 'r1')])
    expect(summarize(r, 'P')).toEqual([expect.objectContaining({ kind: 'failed', reason: 'invalid', unit: expect.objectContaining({ id: 'a1' }) })])
    expect(summarize(r, 'Q')).toEqual([])
  })

  it('переміщення в зайняту провінцію: причина blocked', () => {
    const r = run([['a1', 'P', 'army', 'p1'], ['a2', 'P', 'army', 'p2']], [{ type: 'relocate', unit: 'a1', to: 'p2' }])
    expect(summarize(r, 'P')).toEqual([expect.objectContaining({ kind: 'failed', reason: 'blocked', order: 'relocate', to: 'p2' })])
  })

  it('конвой без повного ланцюга: причина convoy', () => {
    const r = run(
      [['a1', 'P', 'army', 'p1'], ['f1', 'P', 'fleet', 'sA']],
      [mv('a1', 'p4'), { type: 'convoy', unit: 'f1', army: 'a1', to: 'p4' }]
    )
    expect(summarize(r, 'P').filter((e) => e.kind === 'failed').map((e) => e.reason)).toEqual(['convoy'])
  })

  it('глядач null (локальна гра на одному ПК) бачить причини для всіх', () => {
    const r = run([['a1', 'P', 'army', 'p3'], ['q1', 'Q', 'army', 'p4']], [mv('a1', 'p4'), mv('q1', 'p0')])
    const f = summarize(r, null).filter((e) => e.kind === 'failed')
    expect(f.map((e) => [e.unit?.id, e.reason]).sort()).toEqual([['a1', 'bounced'], ['q1', 'cut']])
  })

  it('невдалий Hold чи стоячий юніт без наказів нічого не створює', () => {
    const r = run([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p4']], [{ type: 'hold', unit: 'a1' }])
    expect(summarize(r, null)).toEqual([])
  })
})

describe('підсумок: видимість (туман війни)', () => {
  it('подія без жодної видимої провінції відкидається, з однією видимою лишається', () => {
    const r = run([['a1', 'P', 'army', 'p1'], ['q1', 'Q', 'army', 'p4']], [mv('a1', 'p0'), mv('q1', 'p3')])
    expect(summarize(r, 'R', (p) => p === 'p4').map((e) => e.unit?.id)).toEqual(['q1'])
    expect(summarize(r, 'R', (p) => p === 'p0').map((e) => e.unit?.id)).toEqual(['a1'])
    expect(summarize(r, 'R', () => false)).toEqual([])
  })

  it('події без провінцій (вибування, перемога) фільтр не прибирає', () => {
    const s = stateWith([], { phase: 'form' })
    const after = { ...s, eliminated: ['Q'], winners: ['P'] }
    expect(kinds(summarizePhase(testMap, s, after, undefined, 'R', () => false))).toEqual(['victory', 'eliminated'])
  })
})

describe('підсумок: ВІДСТУП, ПОФАРБУВАННЯ, ФОРМ', () => {
  it('відступ: хто куди пішов, а кого знищено', () => {
    const r = run(
      [['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p4']],
      [mv('a1', 'p4'), { type: 'supportMove', unit: 'a2', target: 'a1' }]
    )
    const after = applyRetreatPhase(testMap, r.state, [{ unit: 'q1', to: 'p0' }])
    const e = summarizePhase(testMap, r.state, after, undefined, 'R')
    expect(e).toEqual([expect.objectContaining({ kind: 'retreat', unit: expect.objectContaining({ id: 'q1' }), from: 'p4', to: 'p0' })])
    const lost = summarizePhase(testMap, r.state, applyRetreatPhase(testMap, r.state, []), undefined, 'R')
    expect(lost).toEqual([expect.objectContaining({ kind: 'destroyed', from: 'p4', power: 'Q' })])
  })

  it('пофарбування: провінція без ЦС переходить до власника юніта', () => {
    const before = stateWith([['a1', 'P', 'army', 'p0']], { phase: 'paint' })
    const after = applyPaintPhase(testMap, before)
    expect(summarizePhase(testMap, before, after, undefined, 'Q')).toEqual([
      { kind: 'painted', power: 'P', other: null, province: 'p0' }
    ])
  })

  it('ФОРМ: захоплення ТЦК, будівництво й розпуск', () => {
    const before = stateWith([['a1', 'P', 'army', 'p6'], ['a2', 'P', 'army', 'p0'], ['a3', 'P', 'army', 'p3']], {
      phase: 'form', afterMove: 'form', scSnapshot: { P: 2, Q: 2, R: 1 }
    })
    const after = applyFormPhase(testMap, before, { builds: [], disbands: ['a2'] })
    const e = summarizePhase(testMap, before, after, undefined, 'Q')
    expect(e.map((x) => [x.kind, x.unit?.id ?? x.province])).toEqual([['captured', 'p6'], ['disbanded', 'a2']])
    expect(e[0]).toMatchObject({ power: 'P', other: null })

    const empty = stateWith([], { phase: 'form', afterMove: 'form', scSnapshot: { P: 2, Q: 2, R: 1 } })
    const built = applyFormPhase(testMap, empty, { builds: [{ owner: 'P', type: 'army', at: 'p1' }], disbands: [] })
    expect(summarizePhase(testMap, empty, built, undefined, 'Q')).toEqual([expect.objectContaining({ kind: 'built', power: 'P', to: 'p1' })])
  })

  it('вибування: вибування: одна подія замість розпуску юнітів, а захоплення й перемога окремо', () => {
    const before = stateWith([['p4', 'P', 'army', 'p4'], ['p5', 'P', 'army', 'p5'], ['q1', 'Q', 'army', 'p0']], {
      phase: 'form', afterMove: 'form', scSnapshot: { P: 2, Q: 2, R: 1 }
    })
    const after = applyFormPhase(testMap, before, { builds: [], disbands: [] })
    expect(after.eliminated).toEqual(['Q'])
    const e = summarizePhase(testMap, before, after, undefined, 'R')
    expect(e.map((x) => [x.kind, x.power])).toEqual([['victory', undefined], ['eliminated', 'Q'], ['captured', 'P'], ['captured', 'P']])
    expect(kinds(e)).not.toContain('disbanded')
  })

  it('нічия позначається в події перемоги', () => {
    const before = stateWith([], { phase: 'form' })
    const e = summarizePhase(testMap, before, { ...before, winners: ['P', 'Q'], drawn: true }, undefined, null)
    expect(e).toEqual([{ kind: 'victory', winners: ['P', 'Q'], drawn: true }])
  })

  it('перемога потрапляє в підсумок один раз', () => {
    const before = stateWith([], { phase: 'form' })
    const e = summarizePhase(testMap, before, { ...before, winners: ['P'] }, undefined, null)
    expect(e).toEqual([{ kind: 'victory', winners: ['P'] }])
    expect(summarizePhase(testMap, { ...before, winners: ['P'] }, { ...before, winners: ['P'] }, undefined, null)).toEqual([])
  })
})

describe('підсумок: зради й союзи', () => {
  const allied = (announced: boolean) => ({ alliances: [{ a: 'P', b: 'Q', announced }] })

  it('розірваний зрадою союз видно учасникам, а стороннім лише оголошений', () => {
    const before = stateWith([['a1', 'P', 'army', 'p1']], allied(false))
    const after = applyMovePhase(testMap, before, [], [['P', 'Q']])
    for (const [viewer, seen] of [['P', true], ['Q', true], ['R', false], [null, true]] as const) {
      const e = summarizePhase(testMap, before, after.state, after.result, viewer)
      expect(kinds(e).includes('allianceBroken'), String(viewer)).toBe(seen)
    }
    const open = stateWith([['a1', 'P', 'army', 'p1']], allied(true))
    const openAfter = applyMovePhase(testMap, open, [], [['P', 'Q']])
    expect(kinds(summarizePhase(testMap, open, openAfter.state, openAfter.result, 'R'))).toContain('allianceBroken')
  })

  it('союз, що зник через вибування, не вважається зрадою', () => {
    const before = stateWith([['p4', 'P', 'army', 'p4'], ['p5', 'P', 'army', 'p5']], { phase: 'form', afterMove: 'form', scSnapshot: { P: 2, Q: 2, R: 1 }, ...allied(true) })
    const after = applyFormPhase(testMap, before, { builds: [], disbands: [] })
    expect(kinds(summarizePhase(testMap, before, after, undefined, 'P'))).not.toContain('allianceBroken')
  })
})

describe('appendSummary', () => {
  const ev = (kind: SummaryEvent['kind']): SummaryEvent => ({ kind })

  it('наступна фаза того ж ходу дописується, а події сортуються за важливістю', () => {
    const first = appendSummary(null, 3, 'move', [ev('move'), ev('dislodged')])
    const second = appendSummary(first, 3, 'paint', [ev('painted')])
    expect(second.phase).toBe('paint')
    expect(kinds(second.events)).toEqual(['dislodged', 'painted', 'move'])
  })

  it('новий хід починає підсумок заново', () => {
    const first = appendSummary(null, 3, 'form', [ev('built')])
    expect(appendSummary(first, 4, 'move', [ev('move')]).events).toHaveLength(1)
    expect(appendSummary(first, 3, 'move', [ev('move')]).events).toHaveLength(1)
  })

  it('надто довгий підсумок обрізається з кінця, найменш важливі йдуть першими', () => {
    const many = Array.from({ length: MAX_SUMMARY_EVENTS + 20 }, () => ev('move'))
    const s = appendSummary(null, 1, 'move', [...many, ev('victory')])
    expect(s.events).toHaveLength(MAX_SUMMARY_EVENTS)
    expect(s.events[0]?.kind).toBe('victory')
    expect(s.more).toBe(21)
    expect(JSON.stringify(s).length).toBeLessThan(40_000)
  })
})

describe('eventProvinces і continuesSummary', () => {
  it('провінції події рахуються з її полів: куди, звідки, звідки атакували', () => {
    expect(eventProvinces({ kind: 'dislodged', from: 'p4', attackFrom: 'p3' })).toEqual(['p4', 'p3'])
    expect(eventProvinces({ kind: 'built', to: 'p1' })).toEqual(['p1'])
    expect(eventProvinces({ kind: 'failed', from: 'p1', to: 'p0' })).toEqual(['p1', 'p0'])
    expect(eventProvinces({ kind: 'captured', province: 'p6' })).toEqual(['p6'])
    expect(eventProvinces({ kind: 'eliminated', power: 'Q' })).toEqual([])
  })

  it('розрахунок продовжує підсумок лише в тому ж ході й у пізнішій фазі', () => {
    const prev = { turn: 3, phase: 'move' as const }
    expect(continuesSummary(prev, 3, 'paint')).toBe(true)
    expect(continuesSummary(prev, 3, 'move')).toBe(false)
    expect(continuesSummary(prev, 4, 'retreat')).toBe(false)
    expect(continuesSummary(null, 3, 'paint')).toBe(false)
  })
})

describe('розмір підсумку в мережі', () => {
  it('найгірший підсумок (повний набір найдовших подій) менший за 20 КБ, а кадр реле 70 КБ', () => {
    const unit = { id: 'u140', type: 'fleet' as const, name: 'Флот Північного моря №140 імені адмірала' }
    const worst: SummaryEvent = {
      kind: 'failed', power: 'P7', other: 'P6', unit, from: 'stp/sc', to: 'stp/nc', attackFrom: 'bar', reason: 'blocked', order: 'relocate'
    }
    const s = appendSummary(null, 999, 'form', Array.from({ length: MAX_SUMMARY_EVENTS * 3 }, () => worst))
    const json = JSON.stringify({ id: 99999, ...s })
    expect(s.events).toHaveLength(MAX_SUMMARY_EVENTS)
    expect(json.length).toBeLessThan(20_000)
  })
})
