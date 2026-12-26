/** Написи й фішки поверх карти: темні плями, схожі на межі, які насправді нічого не ділять */
import { findBlobs, largestHole, type Blob } from './blobs'
import { disc, type Circle } from './circles'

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
/** На такій відстані від штриха вже чиста заливка, без розмитого краю */
const BESIDE = 4
/** Різниця каналу, за якої заливки по боках штриха вважаються різними */
const OTHER_FILL = 28
/** Пляма, що ділить різні заливки на такій частці своєї довжини, це межа чи берег */
const BORDER_SHARE = 0.5

export interface Clutter {
  /** Літери й фішки, які нічого не торкаються: їх треба стерти */
  junk: Uint8Array
  /** Решта штрихів: межі й усе, що до них приросло */
  rest: Uint8Array
  /** Усе під фішками: їхні кольори нічого не кажуть про заливку карти */
  covered: Uint8Array
}

/** Чи різні заливки в цих двох пікселях */
export const otherFill = (channels: Float32Array[], i: number, j: number): boolean => channels.some((c) => Math.abs(c[i]! - c[j]!) > OTHER_FILL)

const inSquare = (b: Blob, { x, y, r }: Circle): boolean =>
  b.x0 >= x - r - TOKEN_EDGE && b.x1 <= x + r + TOKEN_EDGE && b.y0 >= y - r - TOKEN_EDGE && b.y1 <= y + r + TOKEN_EDGE

/** Чи лежить у колі кожен піксель плями: у кутах квадрата навколо фішки проходять справжні межі */
function inCircle(labels: Int32Array, w: number, id: number, b: Blob, c: Circle): boolean {
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0; x <= b.x1; x++) if (labels[y * w + x] === id && Math.hypot(x - c.x, y - c.y) > c.r + TOKEN_EDGE) return false
  }
  return true
}

const letterSized = (b: Blob): boolean => Math.max(b.x1 - b.x0, b.y1 - b.y0) < LETTER_SIDE && b.across >= LETTER_ACROSS

/**
 * Яка частка кожної плями має різні заливки по боках (0..1). Літера лежить на одному кольорі, а межа держав чи
 * берег ділить два. Дивимось на кожен відрізок плями в рядку та стовпці: що перед ним і що за ним.
 */
function fillsDiffer(labels: Int32Array, count: number, channels: Float32Array[], covered: Uint8Array, w: number): Float64Array {
  const pairs = new Uint32Array(count + 1)
  const other = new Uint32Array(count + 1)
  const plain = (i: number): boolean => !labels[i] && !covered[i]
  const scan = (lines: number, length: number, line: number, step: number): void => {
    for (let l = 0; l < lines; l++) {
      for (let k = BESIDE; k < length; k++) {
        const id = labels[l * line + k * step]!
        if (!id || labels[l * line + (k - 1) * step] === id) continue
        const before = l * line + (k - BESIDE) * step
        while (k < length && labels[l * line + k * step] === id) k++
        const after = l * line + (k - 1 + BESIDE) * step
        if (k - 1 + BESIDE >= length || !plain(before) || !plain(after)) continue
        pairs[id]!++
        if (otherFill(channels, before, after)) other[id]!++
      }
    }
  }
  scan(labels.length / w, w, w, 1)
  scan(w, labels.length / w, 1, w)
  return Float64Array.from(other, (n, id) => n / (pairs[id] || 1))
}

/** `strokes` це темні штрихи без розмитого ореолу, `contrast` каже, наскільки кожен піксель темніший за тло */
export function findClutter(strokes: Uint8Array, contrast: Float32Array, channels: Float32Array[], w: number, threshold: number, circles: Circle[]): Clutter {
  const h = strokes.length / w
  const { labels, list } = findBlobs(strokes, w)
  const sum = new Float64Array(list.length + 1)
  for (let i = 0; i < labels.length; i++) if (labels[i]) sum[labels[i]!]! += contrast[i]!
  const covered = new Uint8Array(labels.length)
  for (const c of circles) for (const i of disc(c, TOKEN_EDGE, w, h)) covered[i] = 1
  const differ = fillsDiffer(labels, list.length, channels, covered, w)
  const isJunk = list.map((b, n) => {
    // пляма біля краю може бути кінцем межі, що виходить за картинку
    if (b.x0 === 0 || b.y0 === 0 || b.x1 === w - 1 || b.y1 === h - 1) return false
    const tokens = circles.filter((c) => inSquare(b, c))
    if (tokens.some((c) => inCircle(labels, w, n + 1, b, c))) return true
    if (!letterSized(b) || differ[n + 1]! >= BORDER_SHARE) return false
    // фішка накриває частину літери, тож поруч із нею форма вже нічого не каже
    if (tokens.length) return true
    return b.stroke >= KNOT * b.along && sum[n + 1]! >= LETTER_CONTRAST * threshold * b.size && largestHole(labels, w, n + 1, b) < LETTER_HOLE
  })
  const junk = new Uint8Array(labels.length)
  const rest = new Uint8Array(labels.length)
  for (let i = 0; i < labels.length; i++) if (labels[i]) (isJunk[labels[i]! - 1] ? junk : rest)[i] = 1
  return { junk, rest, covered }
}
