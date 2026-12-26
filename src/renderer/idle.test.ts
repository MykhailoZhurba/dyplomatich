import { describe, expect, it } from 'vitest'
import { idleFrame } from './idle'

const cycle = (type: 'army' | 'fleet', phase = 0) => Array.from({ length: 16 }, (_, tick) => idleFrame(type, tick, phase))

describe('кадри спокою', () => {
  it('без поділки (рух вимкнено) юніт стоїть у першому кадрі, хоч який у нього зсув', () => {
    expect([0, 5, 11].map((phase) => idleFrame('army', null, phase))).toEqual([0, 0, 0])
    expect([0, 1, 2, 3].map((phase) => idleFrame('fleet', null, phase))).toEqual([0, 0, 0, 0])
  })

  it('солдат здебільшого стоїть рівно, а за цикл показує всі кадри спокою й жодного кадру маршу', () => {
    const frames = cycle('army')
    expect(new Set(frames)).toEqual(new Set([0, 1, 2, 3]))
    expect(frames.filter((f) => f === 0).length).toBeGreaterThan(8)
  })

  it('корабель гойдається по колу', () => {
    expect(cycle('fleet').slice(0, 5)).toEqual([0, 1, 2, 3, 0])
  })

  it('зсув розводить юніти в часі, а цикл повторюється без кінця', () => {
    expect(idleFrame('army', 3, 2)).toBe(idleFrame('army', 5, 0))
    expect(idleFrame('army', 16 * 1000 + 5, 0)).toBe(idleFrame('army', 5, 0))
  })
})
