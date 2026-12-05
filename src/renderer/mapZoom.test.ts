import { describe, expect, it } from 'vitest'
import { clampBox, MAX_ZOOM, panBox, zoomAt } from './mapZoom'

const full = { x: 0, y: 0, w: 1000, h: 500 }

describe('mapZoom', () => {
  it('наближення тримає точку під курсором на місці', () => {
    const b = zoomAt(full, full, [400, 200], 2)
    expect(b.w).toBe(500)
    expect(b.h).toBe(250)
    // частка точки у вікні не змінилась
    expect((400 - b.x) / b.w).toBeCloseTo(0.4)
    expect((200 - b.y) / b.h).toBeCloseTo(0.4)
  })

  it('масштаб обмежений між 1x і MAX_ZOOM', () => {
    expect(zoomAt(full, full, [500, 250], 0.5)).toEqual(full)
    expect(zoomAt(full, full, [500, 250], 100).w).toBeCloseTo(full.w / MAX_ZOOM)
  })

  it('зсув не виводить вікно за карту', () => {
    const z = zoomAt(full, full, [0, 0], 2)
    expect(panBox(z, full, -50, -50)).toMatchObject({ x: 0, y: 0 })
    expect(panBox(z, full, 5000, 5000)).toMatchObject({ x: 500, y: 250 })
    expect(clampBox({ x: 900, y: 0, w: 500, h: 250 }, full).x).toBe(500)
  })

  it('на 1x зсувати нікуди', () => {
    expect(panBox(full, full, 100, 100)).toEqual(full)
  })
})
