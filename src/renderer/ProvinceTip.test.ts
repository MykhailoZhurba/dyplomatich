import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGame } from '../core'
import { setLang, setStreamer } from './i18n'
import { MAPS } from './mapData'
import { MapView } from './MapView'
import { provinceInfo } from './provinceInfo'
import { ProvinceTip, tipPosition } from './ProvinceTip'

const { map, view } = MAPS.europe!

afterEach(() => {
  setLang('uk')
  setStreamer(false)
  vi.unstubAllGlobals()
})

describe('позиція підказки', () => {
  it('за замовчуванням праворуч-нижче курсора, біля краю вікна перекидається', () => {
    expect(tipPosition(100, 100, 1920, 1080)).toEqual({ left: 114, top: 114 })
    const flipped = tipPosition(1900, 1070, 1920, 1080)
    expect(flipped.left).toBeLessThan(1900)
    expect(flipped.top).toBeLessThan(1070)
    expect(tipPosition(5, 5, 100, 100)).toEqual({ left: 4, top: 4 })
  })
})

describe('підказка над провінцією', () => {
  const state = createGame(map)
  const home = Object.values(map.provinces).find((p) => p.supplyCenter && p.initialOwner && state.units.some((u) => u.at === p.id))!
  const render = () => {
    vi.stubGlobal('window', { innerWidth: 1920, innerHeight: 1080 })
    return renderToStaticMarkup(createElement(ProvinceTip, { info: provinceInfo(map, state, home.id)!, view, x: 10, y: 10, note: 'сюди!' }))
  }

  it('показує назву, власника, рідний ТЦК, юніт і мітку', () => {
    const html = render()
    expect(html).toContain(home.name)
    expect(html).toContain(view.powers[home.initialOwner!]!.name)
    expect(html).toContain('ТЦК, рідний для')
    expect(html).toContain('Стоїть:')
    expect(html).toContain('сюди!')
  })

  it('англійською: назва провінції, власник і ТЦК англійською', () => {
    setLang('en')
    const html = render()
    expect(html).toContain('TRC, home of')
    expect(html).toContain(home.nameEn ?? home.name)
  })

  it('у режимі стрімера текст мітки проходить фільтр', () => {
    setStreamer(true)
    vi.stubGlobal('window', { innerWidth: 1920, innerHeight: 1080 })
    const html = renderToStaticMarkup(createElement(ProvinceTip, { info: provinceInfo(map, state, home.id)!, view, x: 0, y: 0, note: 'ти nigga' }))
    expect(html).not.toContain('nigga')
  })
})

describe('мітки на карті', () => {
  const state = createGame(map)
  const [id] = Object.keys(view.geometry)

  it('шпилька малюється лише для наявної мітки', () => {
    const none = renderToStaticMarkup(createElement(MapView, { map, view, state }))
    expect(none).not.toContain('note-pin')
    const one = renderToStaticMarkup(createElement(MapView, { map, view, state, notes: [{ prov: id!, text: 'підступи' }], onPinClick: () => undefined }))
    expect(one.match(/note-pin/g)).toHaveLength(1)
    expect(one).toContain('підступи')
  })

  it('підказка в розмітці з\'являється лише з прапорцем tooltip (не дублює рідний title юніта)', () => {
    const plain = renderToStaticMarkup(createElement(MapView, { map, view, state }))
    const withTip = renderToStaticMarkup(createElement(MapView, { map, view, state, tooltip: true }))
    expect(plain).toContain('<title>')
    expect(withTip).not.toContain('<title>')
    expect(withTip).toContain('data-prov=')
  })
})
