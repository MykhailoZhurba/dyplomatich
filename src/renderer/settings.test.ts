import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, parseSettings } from './settings'

describe('parseSettings', () => {
  it('без запису чи зі зіпсованим записом дає типові', () => {
    for (const raw of [null, '', '{', '[]', '"x"', 'null']) expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS)
  })
  it('читає збережені значення', () => {
    const s = { ...DEFAULT_SETTINGS, fullscreen: true, moveSpeed: 'fast' as const, idleUnits: false, legend: false, volume: 30 }
    expect(parseSettings(JSON.stringify(s))).toEqual(s)
  })
  it('неправильні типи стають типовими, гучність лишається в межах, зайві поля відкидаються', () => {
    const s = parseSettings(JSON.stringify({ fullscreen: 'yes', moveSpeed: 'warp', volume: 400, extra: 1 }))
    expect(s).toEqual({ ...DEFAULT_SETTINGS, volume: 100 })
    expect(parseSettings('{"volume":-5}').volume).toBe(0)
    expect(parseSettings('{"volume":"loud"}').volume).toBe(DEFAULT_SETTINGS.volume)
  })
})
