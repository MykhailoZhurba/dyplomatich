import { describe, expect, it } from 'vitest'
import { buildChoices } from './formInfo'
import { buildMap, type MapDef } from './map'
import { testMap } from './testkit'
import europeDef from '../../maps/europe/map.json'

const europe = buildMap(europeDef as MapDef)

describe('buildChoices', () => {
  it('на суходолі дає лише армію', () => {
    expect(buildChoices(testMap, 'p0')).toEqual({ army: true, fleet: [] })
  })

  it('на звичайному узбережжі дає армію й один флотський вузол', () => {
    expect(buildChoices(testMap, 'p1')).toEqual({ army: true, fleet: ['p1'] })
  })

  it('на узбережжі з двома берегами дає по вузлу на берег', () => {
    expect(buildChoices(testMap, 'x')).toEqual({ army: true, fleet: ['x/nc', 'x/sc'] })
    expect(buildChoices(europe, 'petersburg')).toEqual({ army: true, fleet: ['petersburg/w2c', 'petersburg/wc'] })
  })

  it('у морі не дає нічого', () => {
    expect(buildChoices(testMap, 'sA')).toEqual({ army: false, fleet: [] })
  })
})
