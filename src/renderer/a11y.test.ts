import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyUiScale, getColourblind, getUiScale, setColourblind, setUiScale } from './a11y'

afterEach(() => {
  setColourblind(false)
  setUiScale(1)
  vi.unstubAllGlobals()
})

describe('налаштування доступності', () => {
  it('режим дальтоніка вимкнений за замовчуванням і перемикається', () => {
    expect(getColourblind()).toBe(false)
    setColourblind(true)
    expect(getColourblind()).toBe(true)
  })

  it('масштаб приймає лише дозволені значення', () => {
    setUiScale(1.3)
    expect(getUiScale()).toBe(1.3)
    setUiScale(2.5)
    setUiScale(NaN)
    expect(getUiScale()).toBe(1.3)
  })

  it('у Electron масштаб іде через міст, у браузері через CSS zoom', () => {
    const set = vi.fn()
    const style = { setProperty: vi.fn(), removeProperty: vi.fn() }
    vi.stubGlobal('document', { documentElement: { style } })
    vi.stubGlobal('window', { uiZoom: { set } })
    applyUiScale(1.15)
    expect(set).toHaveBeenCalledWith(1.15)
    expect(style.removeProperty).toHaveBeenCalledWith('zoom')
    vi.stubGlobal('window', {})
    applyUiScale(1.5)
    expect(style.setProperty).toHaveBeenCalledWith('zoom', '1.5')
  })
})
