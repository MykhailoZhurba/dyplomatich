/** Прості операції над картинкою, спільні для розумного олівця й пошуку меж */
import type { Pixels } from './types'

/** Три канали, згладжені ядром 3x3 (1-2-1), щоб зерно й артефакти стискання не були «межами» */
export function smoothChannels(px: Pixels): Float32Array[] {
  const { width: w, height: h, data } = px
  return [0, 1, 2].map((k) => {
    const row = new Float32Array(w * h)
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const left = data[(x ? i - 1 : i) * 4 + k]!
        const right = data[(x < w - 1 ? i + 1 : i) * 4 + k]!
        row[i] = (left + 2 * data[i * 4 + k]! + right) / 4
      }
    }
    const out = new Float32Array(w * h)
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) out[i] = (row[y ? i - w : i]! + 2 * row[i]! + row[y < h - 1 ? i + w : i]!) / 4
    }
    return out
  })
}

/** Просте середнє, а не яскравість для ока: інакше чорна лінія на чисто синьому тлі майже невидима */
export function brightness([r, g, b]: Float32Array[]): Float32Array {
  const out = new Float32Array(r!.length)
  for (let i = 0; i < out.length; i++) out[i] = (r![i]! + g![i]! + b![i]!) / 3
  return out
}

/** Найбільший за каналами перепад кольору: ловить і межу двох кольорів однакової яскравості */
export function colorGradient(channels: Float32Array[], w: number, h: number): Float32Array {
  const out = new Float32Array(w * h)
  for (const c of channels) {
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const dx = c[x < w - 1 ? i + 1 : i]! - c[x ? i - 1 : i]!
        const dy = c[y < h - 1 ? i + w : i]! - c[y ? i - w : i]!
        const g = Math.sqrt(dx * dx + dy * dy)
        if (g > out[i]!) out[i] = g
      }
    }
  }
  return out
}

/** Максимум (чи мінімум) трьох пікселів на відстані reach уздовж рядка (stride 1) чи стовпця */
function pick(src: Float32Array, w: number, reach: number, max: boolean, vertical: boolean): Float32Array {
  const out = new Float32Array(src.length)
  const stride = vertical ? w : 1
  const length = vertical ? src.length / w : w
  for (let i = 0; i < src.length; i++) {
    const p = vertical ? (i / w) | 0 : i % w
    const a = src[i - Math.min(p, reach) * stride]!
    const b = src[i + Math.min(length - 1 - p, reach) * stride]!
    const c = src[i]!
    out[i] = max ? (a > b ? (a > c ? a : c) : b > c ? b : c) : a < b ? (a < c ? a : c) : b < c ? b : c
  }
  return out
}

/** Радіус морфології: max розширює світле, min темне. Лінії, тонші за подвійний радіус, так зникають */
export const MORPH_RADIUS = 4

/** Квадрат 9x9 за вісім коротких проходів: радіус 1, а потім крок 3 дають разом 4 */
export function morph(src: Float32Array, w: number, max: boolean): Float32Array {
  const rows = pick(pick(src, w, 1, max, false), w, MORPH_RADIUS - 1, max, false)
  return pick(pick(rows, w, 1, max, true), w, MORPH_RADIUS - 1, max, true)
}

/** Чи є одиниця в квадраті радіуса r навколо пікселя: два проходи з лічильником, по рядках і стовпцях */
export function spread(mask: Uint8Array, w: number, r: number): Uint8Array {
  const h = mask.length / w
  const pass = (src: Uint8Array, lines: number, length: number, line: number, step: number): Uint8Array => {
    const out = new Uint8Array(src.length)
    for (let l = 0; l < lines; l++) {
      let until = -1
      let sum = 0
      for (let k = 0; k < length; k++) {
        while (until < Math.min(length - 1, k + r)) sum += src[l * line + ++until * step]!
        if (k - r - 1 >= 0) sum -= src[l * line + (k - r - 1) * step]!
        if (sum) out[l * line + k * step] = 1
      }
    }
    return out
  }
  return pass(pass(mask, h, w, w, 1), w, h, 1, w)
}
