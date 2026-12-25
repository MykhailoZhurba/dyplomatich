/** «Знайти межі»: темні лінії, світлі лінії на темному тлі та межі кольорів без лінії */
import { colorGradient, luminance, morph, smoothChannels } from './imageOps'
import type { Pixels } from './types'

/** Темніший за це піксель є межею, хоч би яке було тло */
const INK = 40
/** На темній картинці «чорне» це тло, а не чорнило */
const INK_SHARE = 0.25
const DARK_GROUND = 90
/** Межа кольорів потребує помітного перепаду навіть на найбільшій чутливості: інакше кожне зерно межа */
const MIN_COLOR_STEP = 12
/** Плями, не довші за це по жодній осі: літери, крапки, шум. Довгі лінії значно більші */
const SPECK_SIDE = 18

/** Поріг контрасту: 40 при чутливості 0, 18 при 0.5, 5 при 1 */
export function wallThreshold(sensitivity: number): number {
  const s = Math.max(0, Math.min(1, sensitivity))
  return 40 - 53 * s + 18 * s * s
}

function rawWalls(px: Pixels, threshold: number): Uint8Array {
  const { width: w, height: h } = px
  const channels = smoothChannels(px)
  const lum = luminance(channels)
  const grad = colorGradient(channels, w, h)
  // закриття стирає темні тонкі лінії, відкриття світлі: різниця з картинкою і є лініями
  const closed = morph(morph(lum, w, true), w, false)
  const opened = morph(morph(lum, w, false), w, true)
  let black = 0
  for (const v of lum) if (v < INK) black++
  const ink = black < lum.length * INK_SHARE ? INK : 0
  const step = Math.max(MIN_COLOR_STEP, threshold)
  const wall = new Uint8Array(w * h)
  for (let i = 0; i < wall.length; i++) {
    const darkLine = closed[i]! - lum[i]! > threshold
    const lightLine = opened[i]! < DARK_GROUND && lum[i]! - opened[i]! > threshold
    wall[i] = darkLine || lightLine || lum[i]! < ink || grad[i]! > step ? 1 : 0
  }
  return wall
}

/** Розширення на піксель у всі боки: закриває щілинки в пунктирі й блідих лініях */
function thicken(wall: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(wall.length)
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      if (!wall[i]) continue
      for (let Y = Math.max(0, y - 1); Y <= Math.min(h - 1, y + 1); Y++) {
        out.fill(1, Y * w + Math.max(0, x - 1), Y * w + Math.min(w - 1, x + 1) + 1)
      }
    }
  }
  return out
}

/** Прибирає (на місці) дрібні окремі плями; усе, що з'єднане з довгою лінією, лишається */
function dropSpecks(wall: Uint8Array, w: number, h: number): void {
  const seen = new Uint8Array(wall.length)
  const queue = new Int32Array(wall.length)
  for (let s = 0; s < wall.length; s++) {
    if (!wall[s] || seen[s]) continue
    queue[0] = s
    seen[s] = 1
    let size = 1
    let minX = w, maxX = 0, minY = h, maxY = 0
    for (let at = 0; at < size; at++) {
      const x = queue[at]! % w
      const y = (queue[at]! / w) | 0
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      for (let Y = Math.max(0, y - 1); Y <= Math.min(h - 1, y + 1); Y++) {
        for (let X = Math.max(0, x - 1); X <= Math.min(w - 1, x + 1); X++) {
          const j = Y * w + X
          if (!wall[j] || seen[j]) continue
          seen[j] = 1
          queue[size++] = j
        }
      }
    }
    // пляма біля краю може бути кінцем межі, що виходить за картинку
    const inside = minX > 0 && minY > 0 && maxX < w - 1 && maxY < h - 1
    if (inside && maxX - minX < SPECK_SIDE && maxY - minY < SPECK_SIDE) {
      for (let at = 0; at < size; at++) wall[queue[at]!] = 0
    }
  }
}

export function detectWalls(px: Pixels, sensitivity: number): Uint8Array {
  const wall = thicken(rawWalls(px, wallThreshold(sensitivity)), px.width, px.height)
  dropSpecks(wall, px.width, px.height)
  return wall
}
