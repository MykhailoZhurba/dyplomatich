import { describe, expect, it } from 'vitest'
import { createGame } from '../core'
import { testMap } from '../core/testkit'
import { MAX_SOLO_RECORDS, type GameRecord } from '../shared/stats'
import { addSoloStats, clearSoloStats, loadSoloStats, soloHolders } from './soloStats'

const fake = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
const rec = (id: string): GameRecord => ({
  id, endedAt: 1, mapId: 'europe', turns: 8, mode: 'solo', drawn: false, winners: ['P'],
  powers: [{ power: 'P', holder: { kind: 'human', name: 'Я' }, scEnd: 5, scMax: 5, betrayals: 1, bestGain: 2 }]
})

describe('статистика одиночних партій', () => {
  it('записує, читає й очищає', () => {
    const s = fake()
    addSoloStats(s, rec('a'))
    expect(loadSoloStats(s)).toEqual([rec('a')])
    clearSoloStats(s)
    expect(loadSoloStats(s)).toEqual([])
  })
  it('не дублює партію й тримає не більше 200', () => {
    const s = fake()
    addSoloStats(s, rec('a'))
    addSoloStats(s, rec('a'))
    expect(loadSoloStats(s)).toHaveLength(1)
    for (let i = 0; i < MAX_SOLO_RECORDS + 3; i++) addSoloStats(s, rec(`g${i}`))
    expect(loadSoloStats(s)).toHaveLength(MAX_SOLO_RECORDS)
  })
  it('зіпсоване сховище дає порожній список', () => {
    const s = fake()
    s.setItem('solo-stats', '{ не json')
    expect(loadSoloStats(s)).toEqual([])
    s.setItem('solo-stats', JSON.stringify([rec('a'), { id: 1 }]))
    expect(loadSoloStats(s)).toEqual([rec('a')])
  })
  it('переповнене сховище гру не ламає', () => {
    const s = { ...fake(), setItem: () => { throw new Error('quota') } }
    expect(() => addSoloStats(s, rec('a'))).not.toThrow()
  })
  it('людина, боти й прибрані держави', () => {
    const state = createGame(testMap, 'majority', { removed: ['R'] })
    expect(soloHolders(testMap, state, 'P', 'Я', 'medium')).toEqual({
      P: { kind: 'human', name: 'Я' }, Q: { kind: 'bot', level: 'medium' }, R: { kind: 'none' }
    })
  })
})
