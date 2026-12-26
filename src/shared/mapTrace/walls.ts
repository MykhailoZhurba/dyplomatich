/** Малює межі заново: автоматичні, а поверх них штрихи олівця й гумки по черзі */
import type { Pt, Stroke, TraceDoc } from './types'

interface Canvas {
  mask: Uint8Array
  width: number
  height: number
}

/** Смуга з круглими кінцями: усі пікселі не далі r від відрізка, рядок за рядком */
function band({ mask, width, height }: Canvas, a: Pt, b: Pt, r: number, value: number): void {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const top = Math.max(0, Math.ceil(Math.min(a[1], b[1]) - r))
  const bottom = Math.min(height - 1, Math.floor(Math.max(a[1], b[1]) + r))
  for (let y = top; y <= bottom; y++) {
    // лише та частина відрізка, що досягає цього рядка, щоб не перебирати весь прямокутник
    const t0 = dy ? Math.max(0, Math.min(1, (y - r - a[1]) / dy)) : 0
    const t1 = dy ? Math.max(0, Math.min(1, (y + r - a[1]) / dy)) : 1
    const left = Math.max(0, Math.ceil(Math.min(a[0] + t0 * dx, a[0] + t1 * dx) - r))
    const right = Math.min(width - 1, Math.floor(Math.max(a[0] + t0 * dx, a[0] + t1 * dx) + r))
    for (let x = left; x <= right; x++) {
      const t = len2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2)) : 0
      const ex = x - a[0] - t * dx
      const ey = y - a[1] - t * dy
      if (ex * ex + ey * ey <= r * r) mask[y * width + x] = value
    }
  }
}

function apply(canvas: Canvas, { kind, pts, width }: Stroke): void {
  const value = kind === 'wall' ? 1 : 0
  for (let i = 0; i < pts.length; i++) band(canvas, pts[Math.max(0, i - 1)]!, pts[i]!, width / 2, value)
}

export function rasterWalls(doc: Pick<TraceDoc, 'width' | 'height' | 'strokes'>, auto: Uint8Array | null): Uint8Array {
  const { width, height, strokes } = doc
  const mask = auto ? Uint8Array.from(auto) : new Uint8Array(width * height)
  for (const stroke of strokes) apply({ mask, width, height }, stroke)
  return mask
}
