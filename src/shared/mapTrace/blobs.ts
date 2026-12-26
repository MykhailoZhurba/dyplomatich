/** З'єднані плями маски (по 8 сусідах): літери, фішки, риски пунктиру, цілі межі */

export interface Blob {
  size: number
  x0: number
  y0: number
  x1: number
  y1: number
  /** Розмір уздовж головної осі й упоперек неї, як у прямокутника з тими самими моментами */
  along: number
  across: number
  /** Довжина штриха: половина обводу. У шматка межі вона близька до `along`, у літери значно більша */
  stroke: number
}

export interface Blobs {
  /** Номер плями плюс один; 0: пікселя в масці немає */
  labels: Int32Array
  list: Blob[]
}

/** Сторони прямокутника, у якого ті самі дисперсії координат */
function extent(n: number, x: number, y: number, xx: number, yy: number, xy: number): { along: number; across: number } {
  const a = xx / n - (x / n) ** 2
  const b = yy / n - (y / n) ** 2
  const c = xy / n - (x / n) * (y / n)
  const root = Math.sqrt(((a - b) / 2) ** 2 + c * c)
  return { along: Math.sqrt(12 * ((a + b) / 2 + root)), across: Math.sqrt(12 * Math.max(0, (a + b) / 2 - root)) }
}

export function findBlobs(mask: Uint8Array, w: number): Blobs {
  const h = mask.length / w
  const labels = new Int32Array(mask.length)
  const queue = new Int32Array(mask.length)
  const list: Blob[] = []
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || labels[s]) continue
    const id = list.length + 1
    queue[0] = s
    labels[s] = id
    let size = 1
    let x0 = w, x1 = 0, y0 = h, y1 = 0
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0
    let sides = 0
    let rim = 0
    for (let at = 0; at < size; at++) {
      const x = queue[at]! % w
      const y = (queue[at]! / w) | 0
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      sx += x
      sy += y
      sxx += x * x
      syy += y * y
      sxy += x * y
      const open = Number(!x || !mask[y * w + x - 1]) + Number(x === w - 1 || !mask[y * w + x + 1]) +
        Number(!y || !mask[(y - 1) * w + x]) + Number(y === h - 1 || !mask[(y + 1) * w + x])
      sides += open
      if (open) rim++
      for (let Y = Math.max(0, y - 1); Y <= Math.min(h - 1, y + 1); Y++) {
        for (let X = Math.max(0, x - 1); X <= Math.min(w - 1, x + 1); X++) {
          const j = Y * w + X
          if (!mask[j] || labels[j]) continue
          labels[j] = id
          queue[size++] = j
        }
      }
    }
    // навскіс сторони пікселів завищують обвід, а самі пікселі занижують: середнє близьке до правди
    list.push({ size, x0, y0, x1, y1, ...extent(size, sx, sy, sxx, syy, sxy), stroke: (sides + rim) / 4 })
  }
  return { labels, list }
}

/** Найбільша площа, яку пляма `id` замикає в собі (дірка в літері чи земля в контурі острова) */
export function largestHole(labels: Int32Array, w: number, id: number, { x0, y0, x1, y1 }: Blob): number {
  const W = x1 - x0 + 3
  const H = y1 - y0 + 3
  const seen = new Uint8Array(W * H)
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (labels[y * w + x] === id) seen[(y - y0 + 1) * W + x - x0 + 1] = 1
  const flood = (from: number): number => {
    const queue = [from]
    seen[from] = 1
    const visit = (i: number): void => {
      if (seen[i]) return
      seen[i] = 1
      queue.push(i)
    }
    for (let at = 0; at < queue.length; at++) {
      const i = queue[at]!
      if (i % W > 0) visit(i - 1)
      if (i % W < W - 1) visit(i + 1)
      if (i >= W) visit(i - W)
      if (i + W < seen.length) visit(i + W)
    }
    return queue.length
  }
  flood(0) // усе зовні плями: рамка на піксель ширша за неї
  let best = 0
  for (let i = 0; i < seen.length; i++) if (!seen[i]) best = Math.max(best, flood(i))
  return best
}
