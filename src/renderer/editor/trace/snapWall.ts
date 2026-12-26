/** Приліплювання точки олівця до наявної межі чи краю полотна, щоб не лишати щілин */
import type { Pt } from '../../../shared/mapTrace/types'

export function snapToWall(mask: Uint8Array | null, width: number, height: number, at: Pt, radius: number): Pt {
  const x = Math.max(0, Math.min(width - 1, at[0]))
  const y = Math.max(0, Math.min(height - 1, at[1]))
  let best: Pt | null = null
  let dist = radius
  if (mask) {
    for (let Y = Math.max(0, Math.floor(y - radius)); Y <= Math.min(height - 1, Math.ceil(y + radius)); Y++) {
      for (let X = Math.max(0, Math.floor(x - radius)); X <= Math.min(width - 1, Math.ceil(x + radius)); X++) {
        if (!mask[Y * width + X]) continue
        const d = Math.hypot(X - x, Y - y)
        if (d <= dist) {
          dist = d
          best = [X, Y]
        }
      }
    }
  }
  if (best) return best
  // межі поруч немає: тягнемо до краю кожну вісь окремо, у куті обидві
  const edge = (v: number, max: number): number => (v <= radius ? 0 : max - v <= radius ? max : v)
  return [edge(x, width - 1), edge(y, height - 1)]
}
