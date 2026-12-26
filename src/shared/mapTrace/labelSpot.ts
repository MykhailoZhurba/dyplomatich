import type { ProvinceGeometry } from '../maps'
import type { Stats } from './stats'
import type { Pt, Regions } from './types'

/** Точка, найдальша від краю ділянки, і відстань до краю (двопрохідна відстань 3-4 у рамці ділянки) */
export function innerPoint(r: Regions, s: Stats, l: number): { at: Pt; radius: number } {
  const left = s.x0[l]! - 1
  const top = s.y0[l]! - 1
  const w = s.x1[l]! - left + 2
  const h = s.y1[l]! - top + 2
  const d = new Int32Array(w * h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (r.labels[(top + y) * r.width + left + x] === l) d[y * w + x] = 1e8
  for (let y = 1; y < h; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      d[i] = Math.min(d[i]!, d[i - 1]! + 3, d[i - w]! + 3, d[i - w - 1]! + 4, d[i - w + 1]! + 4)
    }
  }
  let best = 0
  let bi = 0
  for (let y = h - 2; y >= 0; y--) {
    for (let x = w - 2; x >= 1; x--) {
      const i = y * w + x
      d[i] = Math.min(d[i]!, d[i + 1]! + 3, d[i + w]! + 3, d[i + w + 1]! + 4, d[i + w - 1]! + 4)
      if (d[i]! > best) {
        best = d[i]!
        bi = i
      }
    }
  }
  return { at: [left + (bi % w), top + Math.floor(bi / w)], radius: best / 3 }
}

interface Fit {
  label: Pt
  rot: number
  tl: number
  fs: number
}

const inside = (r: Regions, l: number, x: number, y: number): boolean => {
  const px = Math.round(x)
  const py = Math.round(y)
  return px >= 0 && py >= 0 && px < r.width && py < r.height && r.labels[py * r.width + px] === l
}

/** Нахил головної осі ділянки (радіани), не крутіший за 40°; кругла ділянка: 0 */
function mainAxis(s: Stats, l: number): number {
  const n = s.area[l]!
  const xx = s.sxx[l]! - (s.sx[l]! * s.sx[l]!) / n
  const yy = s.syy[l]! - (s.sy[l]! * s.sy[l]!) / n
  const xy = s.sxy[l]! - (s.sx[l]! * s.sy[l]!) / n
  const root = Math.sqrt(((xx - yy) / 2) ** 2 + xy ** 2)
  const elong = Math.sqrt(((xx + yy) / 2 + root) / Math.max((xx + yy) / 2 - root, 1))
  const max = (40 * Math.PI) / 180
  return elong < 1.4 ? 0 : Math.max(-max, Math.min(max, Math.atan2(2 * xy, xx - yy) / 2))
}

/** Скільки пікселів ділянки тягнеться від точки в напрямку */
function reach(r: Regions, l: number, [px, py]: Pt, ux: number, uy: number): number {
  let t = 0
  while (t < 400 && inside(r, l, px + ux * (t + 1), py + uy * (t + 1))) t++
  return t
}

/** Найбільший підпис під заданим нахилом, увесь прямокутник тексту в межах ділянки */
function fitAt(r: Regions, l: number, chars: number, [px, py]: Pt, radius: number, ang: number): Fit {
  const ux = Math.cos(ang)
  const uy = Math.sin(ang)
  const a = reach(r, l, [px, py], ux, uy)
  const b = reach(r, l, [px, py], -ux, -uy)
  const len = (a + b) * 0.92
  const cx = px + (ux * (a - b)) / 2
  const cy = py + (uy * (a - b)) / 2
  const fits = (fs: number, tl: number): boolean => {
    const hh = fs * 0.4 + 3
    const hw = tl / 2 + 3
    for (let t = -hw; t <= hw + 0.01; t += 2)
      for (const v of [-hh, -hh / 2, 0, hh / 2, hh]) if (!inside(r, l, cx + ux * t - uy * v, cy + uy * t + ux * v)) return false
    return true
  }
  let fs = Math.max(8, Math.min(19, Math.min(radius * 1.5, len / (chars * 0.62))))
  let tl = Math.max(chars * fs * 0.62, Math.min(len, chars * fs * 1.3))
  while (!fits(fs, tl) && fs > 4) {
    fs *= 0.94
    tl *= 0.94
  }
  const label: Pt = inside(r, l, cx, cy) ? [Math.round(cx), Math.round(cy)] : [px, py]
  return { label, rot: Math.round((ang * 180) / Math.PI), tl: Math.round(tl), fs: Math.round(fs * 10) / 10 }
}

/** Підпис і точки юніта та ТЦК однієї ділянки */
export function geometryOf(r: Regions, s: Stats, l: number, name: string, spot: { at: Pt; radius: number }, path: string): ProvinceGeometry {
  const { at, radius } = spot
  const chars = Math.max(1, [...name].length)
  const tries = [mainAxis(s, l), ...[0, -45, -30, -15, 15, 30, 45].map((d) => (d * Math.PI) / 180)]
  // пробуємо кілька нахилів і беремо той, де підпис помітно більший
  const fit = tries.map((a) => fitAt(r, l, chars, at, radius, a)).reduce((best, c) => (c.fs > best.fs + 0.5 ? c : best))
  const within = (x: number, y: number): Pt => (inside(r, l, x, y) ? [Math.round(x), Math.round(y)] : [...at])
  return {
    path,
    ...fit,
    unit: within(at[0], at[1] + Math.min(8, radius * 0.3)),
    sc: within(at[0] + Math.min(16, radius * 0.7), at[1] + Math.min(14, radius * 0.6))
  }
}
