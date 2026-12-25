/** Написи й фішки поверх карти: темні плями, схожі на межі, які насправді нічого не ділять */
import { findBlobs, largestHole, type Blob } from './blobs'
import type { Circle } from './circles'

/** Довша пляма це вже шматок межі */
const LETTER_SIDE = 110
/** Тонша впоперек це риска пунктирної межі */
const LETTER_ACROSS = 5
/** Штрих літери «зав'язаний у вузол»: він щонайменше у стільки разів довший за саму літеру, а шматок межі кудись веде */
const KNOT = 1.5
/** На блідому фото межа розсипається на плями, тому літера має бути помітно контрастнішою за поріг */
const LETTER_CONTRAST = 2
/** З більшою діркою це контур острова чи провінції, а не літера */
const LETTER_HOLE = 400
/** Запас навколо кола: край фішки буває розмитим */
const TOKEN_EDGE = 3

export interface Clutter {
  /** Літери й фішки, які нічого не торкаються: їх треба стерти */
  junk: Uint8Array
  /** Решта штрихів: межі й усе, що до них приросло */
  rest: Uint8Array
}

const inCircle = (b: Blob, c: Circle): boolean =>
  b.x0 >= c.x - c.r - TOKEN_EDGE && b.x1 <= c.x + c.r + TOKEN_EDGE && b.y0 >= c.y - c.r - TOKEN_EDGE && b.y1 <= c.y + c.r + TOKEN_EDGE

const letterSized = (b: Blob): boolean => Math.max(b.x1 - b.x0, b.y1 - b.y0) < LETTER_SIDE && b.across >= LETTER_ACROSS

/** `strokes` це темні штрихи без розмитого ореолу, `contrast` каже, наскільки кожен піксель темніший за тло */
export function findClutter(strokes: Uint8Array, contrast: Float32Array, w: number, threshold: number, circles: Circle[]): Clutter {
  const h = strokes.length / w
  const { labels, list } = findBlobs(strokes, w)
  const sum = new Float64Array(list.length + 1)
  for (let i = 0; i < labels.length; i++) if (labels[i]) sum[labels[i]!]! += contrast[i]!
  const isJunk = list.map((b, n) => {
    // пляма біля краю може бути кінцем межі, що виходить за картинку
    if (b.x0 === 0 || b.y0 === 0 || b.x1 === w - 1 || b.y1 === h - 1) return false
    if (circles.some((c) => inCircle(b, c))) return true
    return letterSized(b) && b.stroke >= KNOT * b.along && sum[n + 1]! >= LETTER_CONTRAST * threshold * b.size && largestHole(labels, w, n + 1, b) < LETTER_HOLE
  })
  const junk = new Uint8Array(labels.length)
  const rest = new Uint8Array(labels.length)
  for (let i = 0; i < labels.length; i++) if (labels[i]) (isJunk[labels[i]! - 1] ? junk : rest)[i] = 1
  return { junk, rest }
}
