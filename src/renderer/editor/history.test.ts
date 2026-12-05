import { describe, expect, it } from 'vitest'
import { HISTORY_LIMIT, historyReducer, initHistory } from './history'

describe('history', () => {
  it('undo і redo повертають стани', () => {
    let h = initHistory(0)
    h = historyReducer(h, { type: 'set', doc: 1 })
    h = historyReducer(h, { type: 'set', doc: 2 })
    h = historyReducer(h, { type: 'undo' })
    expect(h.present).toBe(1)
    h = historyReducer(h, { type: 'redo' })
    expect(h.present).toBe(2)
  })
  it('нова правка стирає redo', () => {
    let h = historyReducer(initHistory(0), { type: 'set', doc: 1 })
    h = historyReducer(h, { type: 'undo' })
    h = historyReducer(h, { type: 'set', doc: 5 })
    expect(h.future).toEqual([])
  })
  it('перетягування з багатьох live-кроків це один крок скасування', () => {
    let h = initHistory(0)
    for (const v of [1, 2, 3]) h = historyReducer(h, { type: 'live', doc: v })
    h = historyReducer(h, { type: 'settle' })
    expect(h.past).toEqual([0])
    expect(historyReducer(h, { type: 'undo' }).present).toBe(0)
  })
  it('жест без змін не лишає кроку', () => {
    let h = historyReducer(initHistory(7), { type: 'live', doc: 7 })
    h = historyReducer(h, { type: 'settle' })
    expect(h.past).toEqual([])
  })
  it('пам’ятає щонайменше 50 кроків і не більше ліміту', () => {
    let h = initHistory(0)
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = historyReducer(h, { type: 'set', doc: i })
    expect(h.past).toHaveLength(HISTORY_LIMIT)
    expect(HISTORY_LIMIT).toBeGreaterThanOrEqual(50)
  })
})
