import { describe, expect, it } from 'vitest'
import { proposeAlliance, acceptAlliance } from './alliance'
import { applyMovePhase, createGame } from './game'
import { isGameState } from './stateCheck'
import { testMap } from './testkit'
import { proposeTreaty } from './treaty'
import type { GameState } from './types'

/** Стан з усіма необов'язковими частинами: союз, пропозиція, договір, вибитий юніт, голос за нічию, налаштування */
function full(): GameState {
  let s = createGame(testMap)
  s = acceptAlliance(proposeAlliance(s, 'P', 'Q'), 'Q', 'P')
  s = proposeTreaty(testMap, proposeAlliance(s, 'R', 'P'), 'P', 'Q', [{ t: 'nonAggression', until: 5 }])
  return { ...s, drawVotes: ['P'], options: { fog: true, turnLimit: 10 }, retreats: [{ unit: { ...s.units[0]!, id: 'u99' }, attackFrom: 'p3' }] }
}
/** Як після запису на диск і читання назад */
const saved = (patch: object): unknown => JSON.parse(JSON.stringify({ ...full(), ...patch }))

describe('стан зі збереження', () => {
  it('приймає справжні стани партії', () => {
    const start = createGame(testMap)
    for (const s of [start, applyMovePhase(testMap, start, []).state, full()]) expect(isGameState(JSON.parse(JSON.stringify(s)), testMap)).toBe(true)
  })

  it('відкидає зовсім не те', () => {
    for (const raw of [{}, null, [], 'стан', 5]) expect(isGameState(raw)).toBe(false)
  })

  it.each([
    ['без юнітів', { units: null }], ['фаза сміття', { phase: 'zzz' }], ['фаза з прототипу', { phase: 'toString' }], ['без пропозицій', { proposals: undefined }],
    ['союз без сторін', { alliances: [{}] }], ['вибитий без юніта', { retreats: [{ attackFrom: 'p1' }] }], ['договір без пунктів', { treaties: [{ id: 1, a: 'P', b: 'Q' }] }],
    ['ліміт юнітів рядком', { scSnapshot: { P: '2' } }], ['без номера юніта', { nextUnitId: null }], ['режим перемоги', { victoryMode: 'x' }]
  ])('відкидає зламану форму: %s', (_, patch) => expect(isGameState(saved(patch))).toBe(false))

  it.each([
    ['юніт у невідомій провінції', { units: [{ id: 'u1', type: 'army', owner: 'P', at: 'nowhere' }] }],
    ['провінція з назвою з прототипу', { units: [{ id: 'u1', type: 'army', owner: 'P', at: 'constructor' }] }],
    ['юніт невідомої держави', { units: [{ id: 'u1', type: 'army', owner: 'Z', at: 'p1' }] }],
    ['невідомий власник', { owners: { p1: 'Z' } }], ['непарний ліміт ходів', { options: { turnLimit: 5 } }]
  ])('з картою відкидає те, чого на ній немає: %s', (_, patch) => {
    expect(isGameState(saved(patch))).toBe(true)
    expect(isGameState(saved(patch), testMap)).toBe(false)
  })
})
