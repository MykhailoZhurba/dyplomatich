import { describe, expect, it } from 'vitest'
import { stepTab } from './sideTabKeys'

describe('stepTab', () => {
  const ids = ['orders', 'units', 'log'] as const

  it('стрілки ходять по колу, Home і End ведуть на краї', () => {
    expect(stepTab(ids, 'orders', 'ArrowRight')).toBe('units')
    expect(stepTab(ids, 'log', 'ArrowRight')).toBe('orders')
    expect(stepTab(ids, 'orders', 'ArrowLeft')).toBe('log')
    expect(stepTab(ids, 'units', 'Home')).toBe('orders')
    expect(stepTab(ids, 'units', 'End')).toBe('log')
  })

  it('інші клавіші не чіпає, щоб гарячі клавіші наказів працювали', () => {
    expect(stepTab(ids, 'orders', 'm')).toBeNull()
    expect(stepTab(ids, 'orders', 'Tab')).toBeNull()
  })
})
