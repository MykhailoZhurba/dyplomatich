import { describe, expect, it } from 'vitest'
import { MAPS } from './mapData'
import { CITY_STYLE, cityImage } from './cityStyles'

describe('архітектура міст', () => {
  it('кожен ТЦК карти Європи має свій стиль міста', () => {
    const missing = Object.values(MAPS['europe']!.map.provinces).filter((p) => p.supplyCenter && !CITY_STYLE[p.id]).map((p) => p.id)
    expect(missing).toEqual([])
  })

  it('невідома провінція отримує запасний стиль', () => {
    expect(cityImage('nowhere')).toBe(cityImage('berlin'))
  })
})
