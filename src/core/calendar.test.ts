import { describe, expect, it } from 'vitest'
import { weekOfTurn } from './calendar'

describe('календар: один хід = один тиждень', () => {
  it('хід 1 це перший тиждень війни, 28 липня – 3 серпня 1914', () => {
    expect(weekOfTurn(1)).toEqual({ week: 1, start: { year: 1914, month: 6, day: 28 }, end: { year: 1914, month: 7, day: 3 } })
  })

  it('кожен наступний хід зсуває дату на 7 днів', () => {
    expect(weekOfTurn(2).start).toEqual({ year: 1914, month: 7, day: 4 })
    expect(weekOfTurn(3).end).toEqual({ year: 1914, month: 7, day: 17 })
  })

  it('тиждень може перейти через Новий рік', () => {
    expect(weekOfTurn(23)).toEqual({ week: 23, start: { year: 1914, month: 11, day: 29 }, end: { year: 1915, month: 0, day: 4 } })
  })

  it('річниця: хід 53 припадає на 27 липня 1915', () => {
    expect(weekOfTurn(53).start).toEqual({ year: 1915, month: 6, day: 27 })
  })
})

describe('календар: зсув старту', () => {
  it('без startWeek хід 1 це тиждень 1', () => {
    expect(weekOfTurn(1, 1)).toEqual(weekOfTurn(1))
  })

  it('startWeek 53: хід 1 припадає на 27 липня 1915, хід 2 на тиждень 54', () => {
    expect(weekOfTurn(1, 53).start).toEqual({ year: 1915, month: 6, day: 27 })
    expect(weekOfTurn(2, 53).week).toBe(54)
  })
})
