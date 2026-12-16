import { describe, expect, it } from 'vitest'
import type { Order } from '../core'
import { stateWith, testMap, type U } from '../core/testkit'
import { checkForm, checkOrders } from './orderCheck'

const hold = (unit: string): Order => ({ type: 'hold', unit })
const move = (unit: string, to: string): Order => ({ type: 'move', unit, to })
const drafts = (...orders: Order[]): Record<string, Order> => Object.fromEntries(orders.map((o) => [o.unit, o]))
const kinds = (w: ReturnType<typeof checkOrders>) => w.map((x) => x.kind)

const check = (units: U[], d: Record<string, Order>, friends?: (a: string, b: string) => boolean) =>
  checkOrders(testMap, stateWith(units), 'P', d, friends)

describe('перевірка наказів перед здачею', () => {
  it('без попереджень, коли всі накази осмислені', () => {
    const units: U[] = [['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2']]
    expect(check(units, drafts(hold('a'), move('b', 'p3')))).toEqual([])
  })

  it('юніт без наказу: попередження, явний Hold ні', () => {
    const units: U[] = [['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2']]
    expect(check(units, drafts(hold('a')))).toEqual([{ kind: 'noOrder', unit: 'b' }])
  })

  it('чужі юніти не перевіряються', () => {
    expect(check([['q', 'Q', 'army', 'p4']], {})).toEqual([])
  })

  it('наказ, який рушій відкине, стає попередженням з причиною', () => {
    const w = check([['a', 'P', 'army', 'p1']], drafts(move('a', 'sA')))
    expect(w).toHaveLength(1)
    expect(w[0]).toMatchObject({ kind: 'invalid', unit: 'a' })
    expect(w[0]!.reason).toBeTruthy()
  })

  it('сапмув для свого юніта, що не йде мувом, нічого не дасть', () => {
    const units: U[] = [['a', 'P', 'army', 'p2'], ['b', 'P', 'army', 'p1']]
    const support: Order = { type: 'supportMove', unit: 'a', target: 'b' }
    expect(kinds(check(units, drafts(support, hold('b'))))).toEqual(['supportIdle'])
    expect(kinds(check(units, drafts(support, { type: 'relocate', unit: 'b', to: 'p0' })))).toEqual(['supportIdle'])
    expect(check(units, drafts(support, move('b', 'p0')))).toEqual([])
  })

  it('сапмув, коли підтримуючий не межує з ціллю мува', () => {
    const units: U[] = [['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2']]
    const w = check(units, drafts({ type: 'supportMove', unit: 'a', target: 'b' }, move('b', 'p3')))
    expect(w).toEqual([{ kind: 'supportFar', unit: 'a', other: 'b', at: 'p3' }])
  })

  it('сапмув союзнику не оцінюється: його наказів не видно', () => {
    const units: U[] = [['a', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p2']]
    expect(check(units, drafts({ type: 'supportMove', unit: 'a', target: 'q' }), () => true)).toEqual([])
  })

  it('сапхолд для свого юніта, що рухається', () => {
    const units: U[] = [['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2']]
    const support: Order = { type: 'supportHold', unit: 'a', target: 'b' }
    expect(check(units, drafts(support, hold('b')))).toEqual([])
    expect(check(units, drafts(support, move('b', 'p3')))).toEqual([{ kind: 'supportHoldMoving', unit: 'a', other: 'b' }])
    expect(kinds(check(units, drafts(support, { type: 'relocate', unit: 'b', to: 'p0' })))).toEqual(['supportHoldMoving'])
  })

  it('конвой без відповідного мува армії', () => {
    const units: U[] = [['f', 'P', 'fleet', 'sA'], ['a', 'P', 'army', 'p1']]
    const convoy: Order = { type: 'convoy', unit: 'f', army: 'a', to: 'p3' }
    expect(check(units, drafts(convoy, move('a', 'p3')))).toEqual([])
    expect(check(units, drafts(convoy, hold('a')))).toEqual([{ kind: 'convoyNoArmy', unit: 'f', other: 'a', at: 'p3' }])
    expect(kinds(check(units, drafts(convoy, move('a', 'p0'))))).toEqual(['convoyNoArmy'])
  })

  it('мув на власний юніт, який стоїть, це атака на себе', () => {
    const units: U[] = [['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2']]
    expect(check(units, drafts(move('a', 'p2'), hold('b')))).toEqual([{ kind: 'attackOwn', unit: 'a', other: 'b', at: 'p2' }])
    expect(check(units, drafts(move('a', 'p2'), move('b', 'p3')))).toEqual([])
  })

  it('переміщення не відбудеться, коли в цілі стоїть свій чи чужий юніт', () => {
    const units: U[] = [['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2']]
    const relocate: Order = { type: 'relocate', unit: 'a', to: 'p2' }
    expect(check(units, drafts(relocate, hold('b')))).toEqual([{ kind: 'relocateBlocked', unit: 'a', other: 'b', at: 'p2' }])
    expect(check(units, drafts(relocate, { type: 'relocate', unit: 'b', to: 'p3' }))).toEqual([]) // ланцюг
    const enemy: U[] = [['a', 'P', 'army', 'p1'], ['q', 'Q', 'army', 'p2']]
    expect(kinds(check(enemy, drafts(relocate)))).toEqual(['relocateBlocked'])
    expect(check(enemy, drafts(relocate), () => true)).toEqual([]) // союзник
  })

  it('переміщення, у ту саму провінцію якого йде ще один свій юніт', () => {
    const units: U[] = [['a', 'P', 'army', 'p1'], ['c', 'P', 'army', 'p6']]
    const w = check(units, drafts({ type: 'relocate', unit: 'a', to: 'p0' }, move('c', 'p0')))
    expect(w).toEqual([{ kind: 'relocateContested', unit: 'a', other: 'c', at: 'p0' }])
  })
})

describe('перевірка ФОРМУ', () => {
  it('можна будувати, але нічого не обрано', () => {
    const state = stateWith([['a', 'P', 'army', 'p1']])
    expect(checkForm(testMap, state, 'P', {}, [])).toEqual([{ kind: 'formBuild', n: 1 }])
    expect(checkForm(testMap, state, 'P', { 'P:p2': 'army' }, [])).toEqual([])
  })

  it('надлишок юнітів, який не весь обрано до розпуску', () => {
    const state = stateWith([['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2'], ['c', 'P', 'army', 'p3']], { scSnapshot: { P: 1, Q: 2, R: 1 } })
    expect(checkForm(testMap, state, 'P', {}, [])).toEqual([{ kind: 'formExcess', n: 2 }])
    expect(checkForm(testMap, state, 'P', {}, ['a'])).toEqual([{ kind: 'formExcess', n: 1 }])
    expect(checkForm(testMap, state, 'P', {}, ['a', 'a', 'q'])).toEqual([{ kind: 'formExcess', n: 1 }])
    expect(checkForm(testMap, state, 'P', {}, ['a', 'b'])).toEqual([])
  })

  it('нічого не будувати й не прибирати: без попереджень', () => {
    const state = stateWith([['a', 'P', 'army', 'p1'], ['b', 'P', 'army', 'p2']])
    expect(checkForm(testMap, state, 'P', {}, [])).toEqual([])
  })
})
