import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createGame } from '../core'
import { MAPS } from './mapData'
import { MapView } from './MapView'

const { map, view } = MAPS.europe!
const labelCount = (markup: string) => (markup.match(/<text\b/g) ?? []).length

describe('MapView province labels', () => {
  it('hides sea labels at overview and restores them when zoomed', () => {
    const state = createGame(map)
    const overview = renderToStaticMarkup(createElement(MapView, { map, view, state }))
    const zoomed = renderToStaticMarkup(createElement(MapView, { map, view, state, initialBox: { x: 0, y: 0, w: view.width / 2, h: view.height / 2 } }))
    const withGeometry = Object.values(map.provinces).filter((p) => view.geometry[p.id])
    const withoutSeaLabels = withGeometry.filter((p) => p.type !== 'water')

    expect(labelCount(overview)).toBe(withoutSeaLabels.length)
    expect(labelCount(zoomed)).toBe(withGeometry.length)
  })
})

describe('MapView move animation markup', () => {
  it('positions units via CSS transform and always renders the owner overlay', () => {
    const state = createGame(map)
    const markup = renderToStaticMarkup(createElement(MapView, { map, view, state }))
    const u = state.units[0]!
    expect(markup).toMatch(new RegExp(`class="unit"[^>]*style="transform:translate\\([-\\d.]+px, [-\\d.]+px\\)"[^>]*data-unit="${u.id}"`))
    expect(markup).toContain('class="owner-fill"')
    expect(markup).toMatch(/class="owner-fill"[^>]*style="fill:#e6d8b0;fill-opacity:0"/)
  })
})

describe('MapView unit art', () => {
  it('кладе кожну смугу кадрів у документ один раз, а солдатики на неї посилаються', () => {
    const state = createGame(map)
    const markup = renderToStaticMarkup(createElement(MapView, { map, view, state }))
    const armies = state.units.filter((u) => u.type === 'army')
    expect(markup.match(/id="sheet-army-AUH"/g)).toHaveLength(1)
    expect(markup.match(/href="#sheet-army-/g)).toHaveLength(armies.length * 6)
  })
})

describe('MapView units layer', () => {
  it('тримає юніти в окремому шарі над картою, щоб їхній рух не перемальовував її', () => {
    const state = createGame(map)
    const markup = renderToStaticMarkup(createElement(MapView, { map, view, state }))
    const at = markup.indexOf('<svg class="units"')
    expect(at).toBeGreaterThan(0)
    expect(markup.slice(0, at)).not.toContain('data-unit=')
    expect(markup.slice(at).match(/data-unit=/g)).toHaveLength(state.units.length)
    // Обидва шари показують ту саму ділянку карти
    const boxes = [...markup.matchAll(/<svg[^>]*viewBox="(0 0 [^"]+)"[^>]*>/g)].map((m) => m[1]).filter((b) => b === `0 0 ${view.width} ${view.height}`)
    expect(boxes).toHaveLength(2)
  })
})
