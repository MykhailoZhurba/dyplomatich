import { describe, expect, it } from 'vitest'
import type { Order } from '../core'
import { byUnit, mergeTeamDraft, mergeTeamList } from './teamSync'

const move = (unit: string, to: string): Order => ({ type: 'move', unit, to })

describe('чернетка й накази товариша', () => {
  it('нові накази товариша з\u2019являються там, де ви нічого не міняли', () => {
    const next = byUnit([move('u1', 'a'), move('u2', 'b')])
    expect(mergeTeamDraft({}, {}, next)).toEqual(next)
  })

  it('ваша нездана правка лишається, решта оновлюється', () => {
    const prev = byUnit([move('u1', 'a'), move('u2', 'b')])
    const draft = { ...prev, u1: move('u1', 'x') }
    expect(mergeTeamDraft(draft, prev, byUnit([move('u1', 'c'), move('u2', 'd')]))).toEqual(byUnit([move('u1', 'x'), move('u2', 'd')]))
  })

  it('знятий товаришем наказ зникає з чернетки, а незмінений не чіпається', () => {
    const prev = byUnit([move('u1', 'a'), move('u2', 'b')])
    expect(mergeTeamDraft(prev, prev, byUnit([move('u2', 'b')]))).toEqual(byUnit([move('u2', 'b')]))
    expect(mergeTeamDraft({}, prev, prev)).toEqual({})
  })

  it('список зрад береться новий, лише якщо ви його не міняли', () => {
    expect(mergeTeamList([], [], ['Q'])).toEqual(['Q'])
    expect(mergeTeamList(['R'], [], ['Q'])).toEqual(['R'])
    expect(mergeTeamList(['Q'], ['Q'], [])).toEqual([])
  })
})
