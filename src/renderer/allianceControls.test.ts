import { describe, expect, it } from 'vitest'
import { allianceControls, betrayalPairs } from './allianceControls'

describe('allianceControls', () => {
  it('в одиночній грі кнопки лише в рядках з людиною', () => {
    expect(allianceControls('A', { a: 'A', b: 'B' })).toBe(true)
    expect(allianceControls('A', { a: 'B', b: 'A' })).toBe(true)
    expect(allianceControls('A', { a: 'B', b: 'C' })).toBe(false)
  })
  it('у локальній грі на одному ПК кнопки в усіх рядках', () => {
    expect(allianceControls(undefined, { a: 'B', b: 'C' })).toBe(true)
  })
  it('зрада в одиночній грі відкидає чужі пари', () => {
    expect(betrayalPairs('A', [['A', 'B'], ['B', 'C'], ['C', 'A']] as const)).toEqual([['A', 'B'], ['C', 'A']])
    expect(betrayalPairs(undefined, [['B', 'C']] as const)).toEqual([['B', 'C']])
  })
})
