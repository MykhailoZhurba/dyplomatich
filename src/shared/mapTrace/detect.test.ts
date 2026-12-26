import { describe, expect, it } from 'vitest'
import { detectWalls, wallThreshold } from './detect'
import { morph, MORPH_RADIUS } from './imageOps'
import { regionAt, regionsOf } from './regions'
import { blurred, noisy, paint, random, unevenLight, type Rgb } from './testPictures'
import type { Pixels, Pt } from './types'

const W = 300
const H = 200
const CENTERS: Pt[] = [[75, 50], [225, 50], [75, 150], [225, 150]]
const BEIGE: Rgb = [236, 220, 170]

/** Чотири плоскі ділянки, розділені лініями заданої яскравості */
function cross(line: Rgb, half = 1): Pixels {
  return paint(W, H, (x, y) => (Math.abs(x - 150) <= half || Math.abs(y - 100) <= half ? line : BEIGE))
}

function split(px: Pixels, sensitivity = 0.5): number {
  const regions = regionsOf(detectWalls(px, sensitivity), px.width, px.height)
  expect(new Set(CENTERS.map((c) => regionAt(regions, c))).size).toBe(4)
  return regions.count
}

/** Літери 5x7, збільшені вчетверо: «НОВАЯ» */
const GLYPHS = {
  Н: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  О: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  В: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  А: ['..#..', '.#.#.', '.#.#.', '#...#', '#####', '#...#', '#...#'],
  Я: ['.####', '#...#', '#...#', '.####', '..#.#', '.#..#', '#...#']
}
const inText = (text: string, left: number, top: number, x: number, y: number): boolean => {
  const at = Math.floor((x - left) / 24)
  const glyph = GLYPHS[text[at] as keyof typeof GLYPHS]
  return x >= left && y >= top && !!glyph && glyph[Math.floor((y - top) / 4)]?.[Math.floor(((x - left) % 24) / 4)] === '#'
}
/** Ділянки з тим самим порогом площі, що й у застосунку */
const regionsIn = (px: Pixels) => regionsOf(detectWalls(px, 0.5), px.width, px.height, { minArea: 400 })

describe('автоматичні межі', () => {
  it('поріг спадає від чутливості', () => {
    expect(wallThreshold(0)).toBeCloseTo(40)
    expect(wallThreshold(0.5)).toBeCloseTo(18)
    expect(wallThreshold(1)).toBeCloseTo(5)
  })
  it('морфологія дорівнює квадрату з радіусом, і біля країв теж', () => {
    const w = 23
    const h = 17
    const rnd = random(5)
    const src = Float32Array.from({ length: w * h }, () => Math.floor(rnd() * 1000))
    const naive = Array.from({ length: w * h }, (_, i) => {
      const near = [...src].filter((_v, j) => Math.abs((j % w) - (i % w)) <= MORPH_RADIUS && Math.abs(Math.floor(j / w) - Math.floor(i / w)) <= MORPH_RADIUS)
      return Math.max(...near)
    })
    expect([...morph(src, w, true)]).toEqual(naive)
  })
  it('знаходить темні лінії на плоских кольорах', () => {
    expect(split(cross([20, 20, 20]))).toBe(4)
  })
  it('витримує шум, як у JPEG', () => {
    expect(split(noisy(cross([20, 20, 20]), 14))).toBe(4)
  })
  it('витримує розмиття і нерівне освітлення', () => {
    expect(split(noisy(unevenLight(blurred(cross([20, 20, 20]), 2)), 8))).toBe(4)
  })
  it('знаходить тонку бліду лінію', () => {
    expect(split(cross([196, 184, 140], 0))).toBe(4)
  })
  it('розділяє два кольори без лінії між ними', () => {
    const colors: Rgb[] = [BEIGE, [150, 190, 225], [210, 140, 140], [160, 200, 150]]
    const px = paint(W, H, (x, y) => colors[(x < 150 ? 0 : 1) + (y < 100 ? 0 : 2)]!)
    expect(split(px)).toBe(4)
  })
  it('знаходить світлі лінії на темному тлі', () => {
    const px = paint(W, H, (x, y) => (Math.abs(x - 150) <= 1 || Math.abs(y - 100) <= 1 ? [210, 210, 210] : [25, 30, 45]))
    expect(split(px)).toBe(4)
  })
  it('прибирає дрібні плями, але не короткі відрізки довгих ліній', () => {
    const px = paint(W, H, (x, y) => (Math.abs(x - 150) <= 1 || (x >= 40 && x < 48 && y >= 40 && y < 48) ? [20, 20, 20] : BEIGE))
    const walls = detectWalls(px, 0.5)
    expect(walls[44 * W + 40]).toBe(0)
    expect(walls[44 * W + 150]).toBe(1)
  })
  it('чорна країна це ділянка, а не товста межа', () => {
    const px = paint(W, H, (x, y) => (x < 100 ? [5, 5, 5] : Math.abs(x - 200) <= 5 || Math.abs(y - 100) <= 1 ? [20, 20, 20] : BEIGE))
    const regions = regionsIn(px)
    expect(regions.count).toBe(5)
    expect(detectWalls(px, 0.5)[100 * W + 50]).toBe(0)
  })
  it('бачить чорну межу всередині чисто синьої країни', () => {
    const blue = (x: number, y: number) => x > 100 && x < 200 && y > 40 && y < 160
    const px = paint(W, H, (x, y) => (blue(x, y) ? (Math.abs(x - 150) <= 1 ? [0, 0, 0] : [0, 0, 255]) : BEIGE))
    const regions = regionsIn(px)
    expect(regions.count).toBe(3)
    expect(regionAt(regions, [120, 100])).not.toBe(regionAt(regions, [180, 100]))
  })
  it('напис від межі до межі не ділить провінцію', () => {
    const px = paint(W, H, (x, y) => (Math.abs(x - 150) <= 1 || Math.abs(y - 100) <= 1 || inText('НОВАЯНО', -10, 36, x, y) ? [15, 15, 15] : BEIGE))
    const regions = regionsIn(px)
    expect(regions.count).toBe(4)
    expect(regionAt(regions, [75, 10])).toBe(regionAt(regions, [75, 90]))
  })
  it('пунктирна межа лишається межею', () => {
    const px = paint(W, H, (x, y) => ((Math.abs(x - 150) <= 1 && y % 10 < 6) || (Math.abs(y - 100) <= 1 && x % 14 < 9) || inText('ОВА', 40, 36, x, y) ? [30, 30, 30] : BEIGE))
    expect(regionsIn(px).count).toBe(4)
  })
  it('шматок межі, що перервалась, не літера', () => {
    // хвиляста лінія з щілинами: кожен шматок довгий і тонкий, хоч і вигнутий
    const px = paint(W, H, (x, y) => (Math.abs(x - 150 - 12 * Math.sin(y / 12)) <= 1.6 && y % 60 > 1 ? [40, 40, 40] : BEIGE))
    expect(regionsIn(px).count).toBe(2)
  })
  /** Перехід між двома кольорами завширшки `width` пікселів посеред картинки */
  const fade = (from: Rgb, to: Rgb, width: number) =>
    paint(W, H, (x) => {
      const t = Math.min(1, Math.max(0, (x - 150) / width + 0.5))
      return from.map((v, k) => v + (to[k]! - v) * t) as Rgb
    })
  it('розмитий берег без лінії теж межа', () => {
    expect(regionsIn(fade([198, 235, 255], [240, 241, 227], 14)).count).toBe(2)
  })
  it('плавна тінь на заливці не межа', () => {
    expect(regionsIn(fade([150, 200, 240], [118, 172, 220], 40)).count).toBe(1)
  })
  it('покручений берег між різними кольорами не літера, хоч і рветься', () => {
    const coast = (y: number) => 150 + 16 * Math.sin(y / 4)
    const px = paint(W, H, (x, y) => {
      // відстань до звивистої лінії впоперек неї, а не по рядку
      const slope = 4 * Math.cos(y / 4)
      const d = Math.abs(x - coast(y)) / Math.hypot(1, slope)
      if (d <= 1.5 && y % 50 > 2) return [20, 20, 20]
      return x < coast(y) ? BEIGE : [255, 255, 255]
    })
    expect(regionsIn(px).count).toBe(2)
  })
  const token = (cx: number, x: number, y: number): Rgb | null => {
    const d = Math.hypot(x - cx, y - 100)
    if (d > 34) return null
    return d > 32 || (Math.abs(x - cx) < 6 && Math.abs(y - 100) < 18) ? [10, 10, 10] : [190, 40, 40]
  }
  it('фішка посеред провінції зникає', () => {
    const px = paint(W, H, (x, y) => token(75, x, y) ?? (Math.abs(x - 150) <= 1 ? [20, 20, 20] : BEIGE))
    const regions = regionsIn(px)
    expect(regions.count).toBe(2)
    expect(regionAt(regions, [75, 100])).toBe(regionAt(regions, [5, 5]))
  })
  it('під фішкою на межі сама межа триває', () => {
    const px = paint(W, H, (x, y) => token(150, x, y) ?? (Math.abs(x - 150) <= 1 ? [20, 20, 20] : BEIGE))
    const regions = regionsIn(px)
    expect(regions.count).toBe(2)
    expect(regionAt(regions, [140, 100])).toBe(regionAt(regions, [5, 5]))
    expect(regionAt(regions, [160, 100])).toBe(regionAt(regions, [295, 5]))
  })
  it('пунктирна межа повз саму фішку лишається межею', () => {
    // лінія навскіс проходить повз коло, але зачіпає кут квадрата, у який воно вписане
    const line = (x: number, y: number) => Math.abs((x - 75 - (y - 100)) / Math.SQRT2 - 42) <= 1 && (x + y) % 14 < 9
    const px = paint(W, H, (x, y) => token(75, x, y) ?? (line(x, y) ? [20, 20, 20] : BEIGE))
    const regions = regionsIn(px)
    expect(regions.count).toBe(2)
    expect(regionAt(regions, [75, 100])).not.toBe(regionAt(regions, [200, 50]))
  })
  it('дві країни не зливаються по обідку фішки, у яку впирається тонка межа', () => {
    const brown: Rgb = [170, 92, 10]
    const green: Rgb = [20, 165, 0]
    // межа навскіс, тож замість суцільного штриха від неї лишаються окремі крапки
    const side = (x: number, y: number) => (x - 150 + 0.55 * (y - 100)) / Math.hypot(1, 0.55)
    const px = paint(W, H, (x, y) => {
      const d = Math.hypot(x - 150, y - 100)
      if (d <= 34) return d > 32.6 ? [10, 80, 5] : Math.abs(x - 150) < 6 && Math.abs(y - 100) < 18 ? [90, 90, 60] : green
      return Math.abs(side(x, y)) <= 0.5 ? [70, 60, 10] : side(x, y) < 0 ? brown : green
    })
    const regions = regionsIn(px)
    expect(regions.count).toBe(2)
    expect(regionAt(regions, [20, 100])).not.toBe(regionAt(regions, [280, 100]))
  })
  it('кружечок ТЦК не роз\'їдає вузьку провінцію, у якій стоїть', () => {
    const colors: Rgb[] = [[230, 210, 155], [250, 250, 20], [60, 60, 60]]
    const px = paint(W, H, (x, y) => {
      const d = Math.hypot(x - 150, y - 100)
      if (d <= 15) return d > 10 ? [5, 5, 5] : [255, 255, 255]
      return Math.abs(x - 128) <= 1 || Math.abs(x - 172) <= 1 ? [30, 30, 30] : colors[x < 128 ? 0 : x < 172 ? 1 : 2]!
    })
    const regions = regionsIn(px)
    expect(regions.count).toBe(3)
    const middle = regionAt(regions, [150, 30])
    for (const at of [[150, 100], [135, 100], [165, 100], [150, 170]] as Pt[]) expect(regionAt(regions, at)).toBe(middle)
  })
  it('літера, наполовину накрита фішкою, зникає разом із нею', () => {
    const letter = (x: number, y: number) => x >= 43 && x < 53 && y >= 66 && y < 80 && GLYPHS.Н[Math.floor((y - 66) / 2)]![Math.floor((x - 43) / 2)] === '#'
    const px = paint(W, H, (x, y) => token(75, x, y) ?? (letter(x, y) || Math.abs(x - 150) <= 1 ? [15, 15, 15] : BEIGE))
    const walls = detectWalls(px, 0.5)
    expect(walls[70 * W + 44]).toBe(0)
    expect(regionsIn(px).count).toBe(2)
  })
  it('не змінює картинку', () => {
    const px = cross([20, 20, 20])
    const before = Uint8ClampedArray.from(px.data)
    detectWalls(px, 1)
    expect(px.data).toEqual(before)
  })
})
