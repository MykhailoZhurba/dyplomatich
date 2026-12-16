import { describe, expect, it } from 'vitest'
import { SCENARIOS } from '../core'
import { testMap } from '../core/testkit'
import { DEFAULT_DRAFT, applyScenario, draftScenario, draftToSetup } from './setupDraft'

const scenario = (id: string) => SCENARIOS.find((s) => s.id === id)!

describe('налаштування партії в UI', () => {
  it('типова чернетка це повна гра без options', () => {
    expect(draftToSetup(testMap, DEFAULT_DRAFT)).toEqual({ ok: true, setup: { victoryMode: 'majority' } })
    expect(draftScenario(testMap, DEFAULT_DRAFT)?.id).toBe('full')
  })

  it('сценарій «Швидка гра» ставить ліміт 10 і зберігає режим перемоги', () => {
    const d = applyScenario({ ...DEFAULT_DRAFT, victoryMode: 'last', startWeek: 5 }, scenario('quick'))
    expect(d).toMatchObject({ victoryMode: 'last', turnLimit: 10, startWeek: 1, removed: [] })
    expect(draftToSetup(testMap, d)).toEqual({ ok: true, setup: { victoryMode: 'last', options: { turnLimit: 10 } } })
    expect(draftScenario(testMap, d)?.id).toBe('quick')
  })

  it('правка після сценарію робить налаштування власними', () => {
    const d = { ...applyScenario(DEFAULT_DRAFT, scenario('quick')), turnLimit: 20 }
    expect(draftScenario(testMap, d)).toBeUndefined()
  })

  it('зайняті держави не прибираються', () => {
    const d = { ...DEFAULT_DRAFT, removed: ['Q', 'R'] }
    expect(draftToSetup(testMap, d, ['Q'])).toEqual({ ok: true, setup: { victoryMode: 'majority', options: { removed: ['R'] } } })
  })

  it('некоректне повертає помилку: непарний ліміт, замало держав', () => {
    expect(draftToSetup(testMap, { ...DEFAULT_DRAFT, turnLimit: 9 }).ok).toBe(false)
    expect(draftToSetup(testMap, { ...DEFAULT_DRAFT, removed: ['P', 'Q'] }).ok).toBe(false)
  })
})

describe('туман війни в налаштуваннях', () => {
  it('типово вимкнений і в налаштування не потрапляє', () => {
    expect(draftToSetup(testMap, DEFAULT_DRAFT)).toEqual({ ok: true, setup: { victoryMode: 'majority' } })
    const r = draftToSetup(testMap, DEFAULT_DRAFT)
    expect(r.ok && r.setup.options).toBeFalsy()
  })

  it('увімкнений іде в налаштування партії', () => {
    const r = draftToSetup(testMap, { ...DEFAULT_DRAFT, fog: true })
    expect(r.ok && r.setup.options).toEqual({ fog: true })
  })

  it('сценарій не скидає туман', () => {
    const quick = scenario('quick')
    expect(applyScenario({ ...DEFAULT_DRAFT, fog: true }, quick).fog).toBe(true)
  })
})
