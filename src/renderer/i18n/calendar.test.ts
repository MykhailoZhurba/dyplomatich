import { afterEach, describe, expect, it } from 'vitest'
import { setLang } from './index'
import { weekLabel, weekRange } from './calendar'

describe('підпис тижня ходу', () => {
  afterEach(() => setLang('uk'))

  it('українською: тиждень у межах місяця, через місяць і через рік', () => {
    setLang('uk')
    expect(weekLabel(1)).toBe('Тиждень 1 · 28 липня – 3 серпня 1914')
    expect(weekRange(2)).toBe('4–10 серпня 1914')
    expect(weekRange(23)).toBe('29 грудня 1914 – 4 січня 1915')
  })

  it('англійською', () => {
    setLang('en')
    expect(weekLabel(2)).toBe('Week 2 · 4–10 August 1914')
    expect(weekRange(1)).toBe('28 July – 3 August 1914')
  })

  it('зсув старту: хід 1 з тижня 53', () => {
    setLang('uk')
    expect(weekLabel(1, 53)).toBe('Тиждень 53 · 27 липня – 2 серпня 1915')
  })
})
