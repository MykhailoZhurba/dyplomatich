import { describe, expect, it } from 'vitest'
import { MAPS } from './mapData'
import { cityImage, cityStyle } from './cityStyles'

const { map } = MAPS['europe']!
const scs = Object.values(map.provinces).filter((p) => p.supplyCenter)

describe('архітектура міст', () => {
  it('кожен ТЦК карти Європи має картинку', () => {
    expect(scs.filter((p) => !cityImage(map, p)).map((p) => p.id)).toEqual([])
  })

  it('міста різних держав не мають спільного стилю', () => {
    const owners = new Map<string, Set<string>>()
    for (const p of scs) {
      const style = cityStyle(map, p)
      owners.set(style, (owners.get(style) ?? new Set()).add(p.initialOwner ?? p.id))
    }
    expect([...owners].filter(([, who]) => who.size > 1)).toEqual([])
  })

  it('місто власної карти бере стиль рідної держави, а нейтральне має сталий вигляд', () => {
    const custom = { ...map, powers: ['AAA', 'BBB'] }
    const city = (id: string, initialOwner?: string) => ({ ...scs[0]!, id, initialOwner })
    expect(cityStyle(custom, city('x', 'AAA'))).not.toBe(cityStyle(custom, city('x', 'BBB')))
    expect(cityImage(custom, city('constructor'))).toMatch(/^data:image/)
    expect(cityStyle(custom, city('x'))).toBe(cityStyle(custom, city('x')))
  })
})
