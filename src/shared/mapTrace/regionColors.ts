/** Колір ділянок на картинці: щоб одним кліком пофарбувати все море чи всю державу */
import type { Pixels, Regions } from './types'

/** Кошик гістограми: по 16 рівнів на канал */
const BINS = 4096
const bin = (r: number, g: number, b: number): number => ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
/** Пікселі, далі від переважного кольору, це написи, значки й тіні */
const NEAR = 28
/** Найбільша різниця каналу, за якої дві ділянки «одного кольору» */
const SAME = 18

/**
 * Переважний колір кожної ділянки (r, g, b підряд). Не середній: фішка чи напис зсунули б його.
 * Стіни не рахуються, бо це лінії, а не заливка.
 */
export function regionColors({ labels, count }: Regions, wall: Uint8Array, { data }: Pixels): Float32Array {
  const hist = new Uint32Array(count * BINS)
  const best = new Int32Array(count).fill(-1)
  for (let i = 0; i < labels.length; i++) {
    if (wall[i]) continue
    const l = labels[i]!
    const b = bin(data[4 * i]!, data[4 * i + 1]!, data[4 * i + 2]!)
    const n = ++hist[l * BINS + b]!
    if (best[l] === -1 || n > hist[l * BINS + best[l]!]!) best[l] = b
  }
  const sum = new Float64Array(count * 3)
  const area = new Uint32Array(count)
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i]!
    const b = best[l]!
    if (wall[i] || b < 0) continue
    const mid = [(b >> 8) * 16 + 8, ((b >> 4) & 15) * 16 + 8, (b & 15) * 16 + 8] as const
    if (mid.some((m, k) => Math.abs(data[4 * i + k]! - m) > NEAR)) continue
    area[l]!++
    for (let k = 0; k < 3; k++) sum[3 * l + k]! += data[4 * i + k]!
  }
  return Float32Array.from(sum, (v, i) => v / (area[Math.floor(i / 3)] || 1))
}

/** Номери ділянок того ж кольору, що й `region` (вона теж у списку) */
export function sameColor(colors: Float32Array, region: number): number[] {
  const same: number[] = []
  for (let l = 0; l < colors.length / 3; l++) {
    if ([0, 1, 2].every((k) => Math.abs(colors[3 * l + k]! - colors[3 * region + k]!) <= SAME)) same.push(l)
  }
  return same
}
