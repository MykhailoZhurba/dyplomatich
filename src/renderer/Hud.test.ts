import { describe, expect, it } from 'vitest'
import { phaseSteps } from './Hud'

describe('phaseSteps', () => {
  it('веде чотири кроки циклу', () => {
    expect(phaseSteps({ phase: 'move', afterMove: 'paint' }).now).toBe(0)
    expect(phaseSteps({ phase: 'paint', afterMove: 'paint' }).now).toBe(1)
    expect(phaseSteps({ phase: 'move', afterMove: 'form' }).now).toBe(2)
    expect(phaseSteps({ phase: 'form', afterMove: 'form' }).now).toBe(3)
  })
  it('відступ стає на місце свого ходу', () => {
    expect(phaseSteps({ phase: 'retreat', afterMove: 'form' })).toEqual({ steps: ['move', 'paint', 'retreat', 'form'], now: 2 })
  })
})
