import { describe, expect, it } from 'vitest'
import { centerOn, clampBox, fitClear, fitPoints, FOCUS_ZOOM, MAX_ZOOM, panBox, zoomAt } from './mapZoom'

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

describe('centerOn', () => {
  it('наближає всю карту до FOCUS_ZOOM і ставить точку в центр', () => {
    const b = centerOn(full, full, [500, 250])
    expect(b.w).toBeCloseTo(full.w / FOCUS_ZOOM)
    expect(b.x + b.w / 2).toBeCloseTo(500)
    expect(b.y + b.h / 2).toBeCloseTo(250)
  })

  it('вже наближене вікно не віддаляє', () => {
    const near = { x: 100, y: 50, w: 100, h: 50 }
    expect(centerOn(near, full, [600, 300]).w).toBe(100)
  })

  it('біля краю карти лишається в її межах', () => {
    expect(centerOn(full, full, [10, 10])).toMatchObject({ x: 0, y: 0 })
    const b = centerOn(full, full, [995, 495])
    expect(b.x + b.w).toBeCloseTo(1000)
    expect(b.y + b.h).toBeCloseTo(500)
  })
})

describe('fitPoints', () => {
  it('одна точка: як centerOn', () => {
    const b = fitPoints(full, full, [[500, 250]])
    expect(b.w).toBeCloseTo(full.w / FOCUS_ZOOM)
    expect(b.x + b.w / 2).toBeCloseTo(500)
  })

  it('далекі точки віддаляють вікно, щоб було видно обидві', () => {
    const b = fitPoints(full, full, [[100, 250], [900, 250]])
    expect(b.x).toBeLessThanOrEqual(100)
    expect(b.x + b.w).toBeGreaterThanOrEqual(900)
  })

  it('зсув ставить ціль правіше від центру вікна', () => {
    const plain = fitPoints(full, full, [[500, 250]])
    const shifted = fitPoints(full, full, [[500, 250]], 0.15)
    expect(shifted.x).toBeLessThan(plain.x)
  })

  it('без точок вікно не змінюється', () => {
    expect(fitPoints(full, full, [])).toBe(full)
  })
})

describe('fitClear', () => {
  const chat = { left: 0, top: 0, right: 0.6, bottom: 0.65 }
  const spot = (at: [number, number]) => {
    const b = fitClear(full, full, at, chat)
    expect(clampBox(b, full)).toEqual(b)
    return [(at[0] - b.x) / b.w, (at[1] - b.y) / b.h] as const
  }

  it('без чату просто центрує', () => {
    expect(fitClear(full, full, [500, 250], null)).toEqual(fitPoints(full, full, [[500, 250]]))
  })

  it('чат закриває центр: ціль стає праворуч від нього', () => {
    expect(spot([500, 250])[0]).toBeGreaterThan(0.6)
  })

  it('біля лівого краю карти праворуч не вийде, тож ціль стає під чатом', () => {
    const [x, y] = spot([140, 300])
    expect(x).toBeLessThan(0.6)
    expect(y).toBeGreaterThan(0.65)
  })
})
