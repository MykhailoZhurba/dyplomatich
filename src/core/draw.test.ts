import { describe, expect, it } from 'vitest'
import { checkDraw, createGame, drawTally, endInDraw, voteDraw, withdrawDraw } from '.'
import { testMap } from './testkit'

const fresh = () => createGame(testMap)

describe('нічия за згодою', () => {
  it('голос додається один раз, у порядку держав карти, і відкликається', () => {
    let s = voteDraw(testMap, fresh(), 'Q')
    s = voteDraw(testMap, s, 'P')
    s = voteDraw(testMap, s, 'P')
    expect(s.drawVotes).toEqual(['P', 'Q'])
    s = withdrawDraw(testMap, s, 'P')
    expect(s.drawVotes).toEqual(['Q'])
    expect(withdrawDraw(testMap, s, 'Q').drawVotes).toBeUndefined()
  })

  it('не змінює вхідний стан', () => {
    const s = fresh()
    voteDraw(testMap, s, 'P')
    expect(s.drawVotes).toBeUndefined()
  })

  it('гра не закінчується, поки не проголосували всі живі з гравцем чи ботом', () => {
    const s = checkDraw(testMap, voteDraw(testMap, fresh(), 'P'), ['P', 'Q'])
    expect(s.winners).toEqual([])
    expect(s.drawVotes).toEqual(['P'])
  })

  it('коли проголосували всі, гра завершена нічиєю, winners це всі живі держави', () => {
    let s = voteDraw(testMap, voteDraw(testMap, fresh(), 'P'), 'Q')
    s = checkDraw(testMap, s, ['P', 'Q'])
    expect(s.drawn).toBe(true)
    // R нейтральна: не голосує, але теж серед живих
    expect(s.winners).toEqual(['P', 'Q', 'R'])
  })

  it('нейтральна держава (без гравця й бота) не заважає', () => {
    const s = checkDraw(testMap, voteDraw(testMap, fresh(), 'P'), ['P'])
    expect(s.drawn).toBe(true)
  })

  it('голоси вибулих відкидаються, і решта може завершити гру', () => {
    const base = voteDraw(testMap, fresh(), 'P')
    const s = checkDraw(testMap, { ...base, drawVotes: ['P', 'R'], eliminated: ['Q', 'R'] }, ['P', 'Q', 'R'])
    expect(s.drawn).toBe(true)
    expect(s.winners).toEqual(['P'])
    expect(s.drawVotes).toEqual(['P'])
  })

  it('без жодного власника держави нічия неможлива', () => {
    expect(checkDraw(testMap, fresh(), []).winners).toEqual([])
  })

  it('вибула держава голосувати не може, а після кінця гри голосів не приймаємо', () => {
    const s = { ...fresh(), eliminated: ['R'] }
    expect(() => voteDraw(testMap, s, 'R')).toThrow(/Вибула/)
    expect(() => voteDraw(testMap, endInDraw(testMap, fresh()), 'P')).toThrow(/завершено/)
    expect(() => withdrawDraw(testMap, endInDraw(testMap, fresh()), 'P')).toThrow(/завершено/)
    expect(() => voteDraw(testMap, fresh(), 'Z')).toThrow(/немає/)
  })

  it('endInDraw завершує гру одразу', () => {
    const s = endInDraw(testMap, { ...fresh(), eliminated: ['R'] })
    expect(s).toMatchObject({ drawn: true, winners: ['P', 'Q'] })
  })

  it('лічильник рахує лише живі держави з гравцем чи ботом', () => {
    const s = { ...voteDraw(testMap, voteDraw(testMap, fresh(), 'P'), 'R'), eliminated: ['R'] }
    expect(drawTally(testMap, s, ['P', 'Q', 'R'])).toEqual({ votes: ['P'], total: 2 })
    expect(drawTally(testMap, fresh(), [])).toEqual({ votes: [], total: 0 })
  })
})
