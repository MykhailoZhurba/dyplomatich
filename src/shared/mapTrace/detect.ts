/** «Знайти межі»: темні лінії, світлі лінії на темному тлі та межі кольорів без лінії, але не написи й фішки */
import { findBlobs } from './blobs'
import { findCircles, type Circle } from './circles'
import { findClutter } from './clutter'
import { brightness, colorGradient, morph, smoothChannels, spread } from './imageOps'
import type { Pixels } from './types'

/** Чорне: жоден канал не яскравіший за це */
const INK = 40
/** Чорна лінія не товща за подвійне це число; ширше чорне це заливка країни чи тло */
const INK_REACH = 10
/** Світлі лінії шукаємо лише на темному тлі: на світлому ними здаються проміжки між темними */
const DARK_GROUND = 90
/** Межа кольорів потребує помітного перепаду навіть на найбільшій чутливості: інакше кожне зерно межа */
const MIN_COLOR_STEP = 12
/** Плями, не довші за це по жодній осі: крапки й шум. Довгі лінії значно більші */
const SPECK_SIDE = 18
/** Розмитий ореол навколо літери чи фішки, який зникає разом з нею */
const HALO = 3
/** Наскільки нутрощі фішки менші за її коло: сам обідок і так межа */
const RIM = 2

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

/** Пікселі кола, меншого чи більшого за дане на `grow` */
function disc({ x, y, r }: Circle, grow: number, w: number, h: number): number[] {
  const R = r + grow
  const out: number[] = []
  for (let Y = Math.max(0, Math.ceil(y - R)); Y <= Math.min(h - 1, y + R); Y++) {
    for (let X = Math.max(0, Math.ceil(x - R)); X <= Math.min(w - 1, x + R); X++) {
      if ((X - x) ** 2 + (Y - y) ** 2 <= R * R) out.push(Y * w + X)
    }
  }
  return out
}

/** Прибирає (на місці) дрібні окремі плями; усе, що з'єднане з довгою лінією, лишається */
function dropSpecks(wall: Uint8Array, w: number, h: number): void {
  const { labels, list } = findBlobs(wall, w)
  // пляма біля краю може бути кінцем межі, що виходить за картинку
  const speck = list.map((b) => b.x0 > 0 && b.y0 > 0 && b.x1 < w - 1 && b.y1 < h - 1 && b.x1 - b.x0 < SPECK_SIDE && b.y1 - b.y0 < SPECK_SIDE)
  for (let i = 0; i < wall.length; i++) if (labels[i] && speck[labels[i]! - 1]) wall[i] = 0
}

export function detectWalls(px: Pixels, sensitivity: number): Uint8Array {
  const { width: w, height: h } = px
  const threshold = wallThreshold(sensitivity)
  const step = Math.max(MIN_COLOR_STEP, threshold)
  const channels = smoothChannels(px)
  const light = brightness(channels)
  const grad = colorGradient(channels, w, h)
  // закриття стирає темні тонкі лінії, відкриття світлі: різниця з картинкою і є лініями
  const closed = morph(morph(light, w, true), w, false)
  const low = morph(light, w, false)
  const opened = morph(low, w, true)
  const contrast = closed.map((v, i) => v - light[i]!)

  const wall = inkLines(channels, w)
  const strokes = new Uint8Array(w * h)
  for (let i = 0; i < wall.length; i++) {
    const lightLine = opened[i]! < DARK_GROUND && light[i]! - opened[i]! > threshold
    if (contrast[i]! > threshold || lightLine || grad[i]! > step) wall[i] = 1
    // на половині контрасту штрих має справжню форму: сусідні літери не злипаються
    if (contrast[i]! > threshold && contrast[i]! > (closed[i]! - low[i]!) / 2) strokes[i] = 1
  }

  const circles = findCircles(light, w)
  const { junk, rest } = findClutter(strokes, contrast, channels, w, threshold, circles)
  const halo = spread(junk, w, HALO)
  for (let i = 0; i < wall.length; i++) if (halo[i] && !rest[i]) wall[i] = 0

  const out = spread(wall, w, 1) // закриває щілинки в пунктирі й блідих лініях
  dropSpecks(out, w, h)
  for (const c of circles) {
    // фішка на межі: нутрощі стають стіною, і сусідні ділянки продовжують межу крізь неї
    if (disc(c, RIM, w, h).some((i) => rest[i])) for (const i of disc(c, -RIM, w, h)) out[i] = 1
  }
  return out
}
