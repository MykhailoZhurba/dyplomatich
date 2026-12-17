import { describe, expect, it } from 'vitest'
import { stateWith, testMap } from '../core/testkit'
import { provinceInfo, willBecomeMine } from './provinceInfo'

const ids = (us: { id: string }[]) => us.map((u) => u.id).sort()

describe('підказка над провінцією', () => {
  const state = stateWith([
    ['a1', 'P', 'army', 'p1'],
    ['a2', 'Q', 'army', 'p4'],
    ['f1', 'P', 'fleet', 'sA']
  ], { owners: { p1: 'P', p4: 'Q' } })

  it('неіснуюча провінція дає null', () => {
    expect(provinceInfo(testMap, state, 'nope')).toBeNull()
  })

  it('власник, рідний ТЦК і юніт у провінції', () => {
    const i = provinceInfo(testMap, state, 'p1')!
    expect(i.owner).toBe('P')
    expect(i.homeOf).toBe('P')
    expect(ids(i.units)).toEqual(['a1'])
  })

  it('нейтральний ТЦК без рідної держави й порожня нічия провінція', () => {
    const c = provinceInfo(testMap, state, 'p6')!
    expect(c.homeOf).toBeUndefined()
    expect(c.owner).toBeUndefined()
    expect(c.units).toEqual([])
  })

  it('хто може дійти: юніти будь-якої держави, що межують, крім того, що вже стоїть', () => {
    // p2 межує з p1 (армія P), p3, p0, p6.. з p1 і по морю sA
    const i = provinceInfo(testMap, state, 'p2')!
    expect(ids(i.reach)).toEqual(['a1', 'f1'])
    // a2 (Q, p4) не межує з p2
    expect(provinceInfo(testMap, state, 'p3')!.reach.map((u) => u.id)).toContain('a2')
    // власний юніт провінції не рахується
    expect(ids(provinceInfo(testMap, state, 'p1')!.reach)).not.toContain('a1')
  })

  it('флот доходить лише морем, армія не заходить у море', () => {
    const sea = provinceInfo(testMap, state, 'sA')!
    expect(sea.reach).toEqual([])
    const inland = stateWith([['f1', 'P', 'fleet', 'sB'], ['a1', 'P', 'army', 'p1']])
    expect(ids(provinceInfo(testMap, inland, 'sA')!.reach)).toEqual(['f1'])
    expect(ids(provinceInfo(testMap, inland, 'p0')!.reach)).toEqual(['a1'])
  })

  it('береги: флот з берега доходить у море, суміжне саме з цим берегом', () => {
    const s = stateWith([['f1', 'P', 'fleet', 'x/nc']])
    expect(ids(provinceInfo(testMap, s, 'sA')!.reach)).toEqual(['f1'])
    expect(provinceInfo(testMap, s, 'sB')!.reach).toEqual([])
  })

  it('конвой окремим рядком: армія, до якої дістає ланцюг власних флотів', () => {
    const s = stateWith([['a1', 'P', 'army', 'p1'], ['f1', 'P', 'fleet', 'sA'], ['f2', 'P', 'fleet', 'sB']])
    const i = provinceInfo(testMap, s, 'p5')!
    expect(ids(i.convoy)).toEqual(['a1'])
    // p6 межує з p1 суходолом, тож конвой не потрібен
    expect(provinceInfo(testMap, s, 'p6')!.convoy).toEqual([])
    expect(ids(provinceInfo(testMap, s, 'p6')!.reach)).toEqual(['a1', 'f2'])
    // без флоту ланцюга немає
    expect(provinceInfo(testMap, stateWith([['a1', 'P', 'army', 'p1']]), 'p5')!.convoy).toEqual([])
  })

  it('поза фазою ходу хто дійде не рахується', () => {
    const s = stateWith([['a1', 'P', 'army', 'p1']], { phase: 'form' })
    expect(provinceInfo(testMap, s, 'p2')!.reach).toEqual([])
  })

  it('предикат видимості ховає юніти: на місці й серед тих, що дійдуть', () => {
    const only = (p: string) => p === 'p1'
    expect(provinceInfo(testMap, state, 'p4', only)!.units).toEqual([])
    const i = provinceInfo(testMap, state, 'p2', only)!
    expect(ids(i.reach)).toEqual(['a1'])
    expect(ids(provinceInfo(testMap, state, 'p1', only)!.units)).toEqual(['a1'])
  })
})

describe('коли провінція стане моєю', () => {
  const none = () => false
  const s = (owners: Record<string, string | null>) => stateWith([['a1', 'P', 'army', 'p3'], ['a2', 'P', 'army', 'p1'], ['f1', 'P', 'fleet', 'sA']], { owners })

  it('чужа чи нейтральна провінція без ТЦК зі своїм юнітом', () => {
    expect(willBecomeMine(testMap, s({}), 'p3', 'P', none)).toBe(true)
    expect(willBecomeMine(testMap, s({ p3: 'Q' }), 'p3', 'P', none)).toBe(true)
  })

  it('не для своєї, союзної, ТЦК, моря чи порожньої провінції', () => {
    expect(willBecomeMine(testMap, s({ p3: 'P' }), 'p3', 'P', none)).toBe(false)
    expect(willBecomeMine(testMap, s({ p3: 'Q' }), 'p3', 'P', () => true)).toBe(false)
    expect(willBecomeMine(testMap, s({}), 'p1', 'P', none)).toBe(false)
    expect(willBecomeMine(testMap, s({}), 'sA', 'P', none)).toBe(false)
    expect(willBecomeMine(testMap, s({}), 'p6', 'P', none)).toBe(false)
  })
})
