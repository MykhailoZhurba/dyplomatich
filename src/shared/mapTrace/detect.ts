/** «Знайти межі»: темні лінії, світлі лінії на темному тлі та межі кольорів без лінії, але не написи й фішки */
import { findBlobs } from './blobs'
import { findCircles, type Circle } from './circles'
import { findClutter } from './clutter'
import { brightness, colorGradient, morph, smoothChannels, spread } from './imageOps'
import { bridgeTokens } from './tokens'
import type { Pixels } from './types'

/** Чорне: жоден канал не яскравіший за це */
const INK = 40
/** Чорна лінія не товща за подвійне це число; ширше чорне це заливка країни чи тло */
const INK_REACH = 10
/** Світлі лінії шукаємо лише на темному тлі: на світлому ними здаються проміжки між темними */
const DARK_GROUND = 90
/** Межа кольорів потребує помітного перепаду навіть на найбільшій чутливості: інакше кожне зерно межа */
const MIN_COLOR_STEP = 12
/** Для розмитої межі порівнюємо заливки на такій відстані по обидва боки від неї */
const SOFT_REACH = 6
/** Наскільки більшим за поріг різкої межі має бути перепад між ними */
const SOFT_STEP = 1.5
/** Вужчий перепад це край риски чи літери, а не дві заливки */
const SOFT_RUN = 7
/** Плями, не довші за це по жодній осі: крапки й шум. Довгі лінії значно більші */
const SPECK_SIDE = 18
/** Розмитий ореол навколо літери чи фішки, який зникає разом з нею */
const HALO = 3

/** Поріг контрасту: 40 при чутливості 0, 18 при 0.5, 5 при 1 */
export function wallThreshold(sensitivity: number): number {
  const s = Math.max(0, Math.min(1, sensitivity))
  return 40 - 53 * s + 18 * s * s
}

const inverted = (mask: Uint8Array): Uint8Array => mask.map((v) => 1 - v)

/** Чорні лінії завтовшки до 2 * INK_REACH: чорне без тих місць, куди вміщається більший квадрат */
function inkLines([r, g, b]: Float32Array[], w: number): Uint8Array {
  const dark = Uint8Array.from(r!, (v, i) => (v < INK && g![i]! < INK && b![i]! < INK ? 1 : 0))
  const solid = spread(inverted(spread(inverted(dark), w, INK_REACH)), w, INK_REACH)
  return dark.map((v, i) => v & (1 - solid[i]!))
}

/**
 * Розмиті межі заливок: перепад розтягнутий на кілька пікселів, тож різкого краю немає ніде. У рядках і стовпцях
 * шукаємо відрізки, де кольори по боках різні, і лишаємо середину кожного.
 */
function softEdges([r, g, b]: Float32Array[], strokes: Uint8Array, w: number, limit: number): Uint8Array {
  const out = new Uint8Array(strokes.length)
  const far = (c: Float32Array, i: number, j: number): boolean => Math.abs(c[i]! - c[j]!) > limit
  const scan = (lines: number, length: number, line: number, step: number): void => {
    const reach = SOFT_REACH * step
    for (let l = 0; l < lines; l++) {
      let from = -1
      for (let k = SOFT_REACH; k <= length - SOFT_REACH; k++) {
        const i = l * line + k * step - reach
        const j = i + 2 * reach
        if (k < length - SOFT_REACH && !strokes[i] && !strokes[j] && (far(r!, i, j) || far(g!, i, j) || far(b!, i, j))) {
          if (from < 0) from = k
        } else if (from >= 0) {
          if (k - from >= SOFT_RUN) out[l * line + ((from + k - 1) >> 1) * step] = 1
          from = -1
        }
      }
    }
  }
  scan(strokes.length / w, w, w, 1)
  scan(w, strokes.length / w, 1, w)
  return out
}

/** Прибирає (на місці) дрібні окремі плями; усе, що з'єднане з довгою лінією, лишається */
function dropSpecks(wall: Uint8Array, w: number, h: number): void {
  const { labels, list } = findBlobs(wall, w)
  // пляма біля краю може бути кінцем межі, що виходить за картинку
  const speck = list.map((b) => b.x0 > 0 && b.y0 > 0 && b.x1 < w - 1 && b.y1 < h - 1 && b.x1 - b.x0 < SPECK_SIDE && b.y1 - b.y0 < SPECK_SIDE)
  for (let i = 0; i < wall.length; i++) if (labels[i] && speck[labels[i]! - 1]) wall[i] = 0
}

/** Усе, що від чутливості не залежить */
interface Layers {
  channels: Float32Array[]
  light: Float32Array
  grad: Float32Array
  closed: Float32Array
  low: Float32Array
  opened: Float32Array
  contrast: Float32Array
  ink: Uint8Array
  circles: Circle[]
}

/** Шари займають більшу частину пошуку, тож рахуються раз на картинку, а не на кожен рух повзунка чутливості */
const known = new WeakMap<Pixels, Layers>()

function layersOf(px: Pixels): Layers {
  const ready = known.get(px)
  if (ready) return ready
  const { width: w, height: h } = px
  const channels = smoothChannels(px)
  const light = brightness(channels)
  // закриття стирає темні тонкі лінії, відкриття світлі: різниця з картинкою і є лініями
  const closed = morph(morph(light, w, true), w, false)
  const low = morph(light, w, false)
  const layers: Layers = {
    channels, light, closed, low,
    opened: morph(low, w, true),
    contrast: closed.map((v, i) => v - light[i]!),
    grad: colorGradient(channels, w, h),
    ink: inkLines(channels, w),
    circles: findCircles(light, w)
  }
  known.set(px, layers)
  return layers
}

export function detectWalls(px: Pixels, sensitivity: number): Uint8Array {
  const { width: w, height: h } = px
  const threshold = wallThreshold(sensitivity)
  const step = Math.max(MIN_COLOR_STEP, threshold)
  const { channels, light, grad, closed, low, opened, contrast, ink, circles } = layersOf(px)

  const wall = ink.slice()
  const strokes = new Uint8Array(w * h)
  for (let i = 0; i < wall.length; i++) {
    const lightLine = opened[i]! < DARK_GROUND && light[i]! - opened[i]! > threshold
    if (contrast[i]! > threshold || lightLine || grad[i]! > step) wall[i] = 1
    // на половині контрасту штрих має справжню форму: сусідні літери не злипаються
    if (contrast[i]! > threshold && contrast[i]! > (closed[i]! - low[i]!) / 2) strokes[i] = 1
  }

  const clutter = findClutter(strokes, contrast, channels, w, threshold, circles)
  const halo = spread(clutter.junk, w, HALO)
  const soft = softEdges(channels, strokes, w, SOFT_STEP * step)
  for (let i = 0; i < wall.length; i++) {
    if (halo[i] && !clutter.rest[i]) wall[i] = 0
    else if (soft[i]) wall[i] = 1
  }

  const out = spread(wall, w, 1) // закриває щілинки в пунктирі й блідих лініях
  dropSpecks(out, w, h)
  bridgeTokens(out, circles, strokes, clutter, channels, w)
  return out
}
