/** Кола на картинці: фішки юнітів і кружечки ТЦК. Кожен піксель краю голосує за центри вздовж своєї нормалі */

/** У пікселях полотна */
export interface Circle {
  x: number
  y: number
  r: number
}

/** Шукаємо на вдвічі меншій картинці, тож ці радіуси вдвічі менші, ніж на полотні */
const MIN_R = 8
const MAX_R = 56
/** Уточнений радіус буває й меншим за MIN_R (кружечки ТЦК), але ще менші кола складаються з будь-яких плям */
const LEAST_R = 5
/** Радіуси від r до r * BAND голосують разом: в окремого радіуса замало голосів */
const BAND = 1.35
/** Найменший перепад яскравості на краю кола */
const MIN_STEP = 10
/** Край належить колу, якщо його нормаль дивиться в центр (косинус кута) */
const FACING = 0.9
/** Частка кола, яка має бути видною. Великі фішки перекриті стрілками, а мале коло легко складається з випадкових дуг */
const BIG_R = 15
const SEEN_BIG = 0.8
const SEEN_SMALL = 0.9
/** Край на піксель ближче чи далі від кола важить менше: тоді найкраще коло лягає точно на обідок */
const BESIDE_RIM = 0.9
/** Скільки найкращих центрів кожної смуги радіусів перевіряти: на строкатій карті тонкий обідок фішки далеко не перший */
const CANDIDATES = 500
/** Ближчі за це кола (центром і радіусом) це одна й та сама фішка */
const SAME = 2

interface Edges {
  w: number
  h: number
  /** Одиничні нормалі; 0 там, де краю немає */
  nx: Float32Array
  ny: Float32Array
  at: number[]
}

function findEdges(light: Float32Array, width: number): Edges {
  const w = width >> 1
  const h = (light.length / width) >> 1
  const half = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = 2 * (y * width + x)
      half[y * w + x] = (light[i]! + light[i + 1]! + light[i + width]! + light[i + width + 1]!) / 4
    }
  }
  const nx = new Float32Array(w * h)
  const ny = new Float32Array(w * h)
  const at: number[] = []
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const dx = half[i + 1]! - half[i - 1]!
      const dy = half[i + w]! - half[i - w]!
      const step = Math.sqrt(dx * dx + dy * dy)
      if (step < MIN_STEP) continue
      nx[i] = dx / step
      ny[i] = dy / step
      at.push(i)
    }
  }
  return { w, h, nx, ny, at }
}

/** Найімовірніші центри кіл з радіусами від a до b: місцеві вершини голосування */
function centres({ w, h, nx, ny, at }: Edges, a: number, b: number): [number, number][] {
  const votes = new Uint16Array(w * h)
  for (const i of at) {
    const x = i % w
    const y = (i / w) | 0
    for (let r = a; r <= b; r++) {
      for (const s of [r, -r]) {
        const X = Math.round(x + s * nx[i]!)
        const Y = Math.round(y + s * ny[i]!)
        if (X >= 0 && Y >= 0 && X < w && Y < h) votes[Y * w + X]!++
      }
    }
  }
  const peaks: { sum: number; at: [number, number] }[] = []
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const v = votes[i]!
      if (v < a || v < votes[i - 1]! || v < votes[i + 1]! || v < votes[i - w]! || v < votes[i + w]!) continue
      let sum = 0
      for (let dy = -w; dy <= w; dy += w) sum += votes[i + dy - 1]! + votes[i + dy]! + votes[i + dy + 1]!
      if (sum > 2.5 * a) peaks.push({ sum, at: [x, y] })
    }
  }
  return peaks.sort((p, q) => q.sum - p.sum).slice(0, CANDIDATES).map((p) => p.at)
}

/** Частка кола, на якій справді є край. Що точніше край дивиться в центр, то більше важить, тож у самому центрі вона найбільша */
function seen({ w, h, nx, ny }: Edges, { x, y, r }: Circle): number {
  const steps = Math.round(4 * r)
  let hits = 0
  for (let s = 0; s < steps; s++) {
    const ux = Math.cos((2 * Math.PI * s) / steps)
    const uy = Math.sin((2 * Math.PI * s) / steps)
    for (const d of [0, -1, 1]) {
      const X = Math.round(x + (r + d) * ux)
      const Y = Math.round(y + (r + d) * uy)
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue
      const i = Y * w + X
      const facing = Math.abs(nx[i]! * ux + ny[i]! * uy)
      if (facing <= FACING) continue
      hits += d ? BESIDE_RIM * facing : facing
      break
    }
  }
  return hits / steps
}

/** Підганяє радіус, а потім і центр на піксель у будь-який бік, доки коло видно краще */
function fit(edges: Edges, [x, y]: [number, number], a: number, b: number): { circle: Circle; share: number } {
  let circle: Circle = { x, y, r: a }
  let share = 0
  const attempt = (next: Circle): boolean => {
    if (next.r < LEAST_R) return false
    const s = seen(edges, next)
    if (s <= share) return false
    circle = next
    share = s
    return true
  }
  for (let r = a; r <= b; r++) attempt({ x, y, r })
  if (share < SEEN_BIG / 2) return { circle, share }
  for (let better = true; better; ) {
    const { x: cx, y: cy, r } = circle
    better = false
    for (let i = 0; i < 27; i++) if (attempt({ x: cx + (i % 3) - 1, y: cy + (((i / 3) | 0) % 3) - 1, r: r + ((i / 9) | 0) - 1 })) better = true
  }
  return { circle, share }
}

export function findCircles(light: Float32Array, width: number): Circle[] {
  const edges = findEdges(light, width)
  const found: Circle[] = []
  for (let a = MIN_R; a <= MAX_R; ) {
    const b = Math.min(MAX_R, Math.round(a * BAND))
    for (const centre of centres(edges, a, b)) {
      const { circle, share } = fit(edges, centre, a, b)
      const known = found.some((c) => Math.abs(c.x - circle.x) <= SAME && Math.abs(c.y - circle.y) <= SAME && Math.abs(c.r - circle.r) <= SAME)
      if (!known && share >= (circle.r < BIG_R ? SEEN_SMALL : SEEN_BIG)) found.push(circle)
    }
    a = b + 1
  }
  return found.map(({ x, y, r }) => ({ x: 2 * x + 0.5, y: 2 * y + 0.5, r: 2 * r + 1 }))
}

/** Пікселі кола, меншого чи більшого за дане на `grow` */
export function disc({ x, y, r }: Circle, grow: number, w: number, h: number): number[] {
  const R = r + grow
  const out: number[] = []
  for (let Y = Math.max(0, Math.ceil(y - R)); Y <= Math.min(h - 1, y + R); Y++) {
    for (let X = Math.max(0, Math.ceil(x - R)); X <= Math.min(w - 1, x + R); X++) {
      if ((X - x) ** 2 + (Y - y) ** 2 <= R * R) out.push(Y * w + X)
    }
  }
  return out
}
