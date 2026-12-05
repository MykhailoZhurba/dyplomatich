export type Pt = [number, number]
/** Контур: послідовність вершин (остання з'єднується з першою) */
export type Ring = Pt[]

const NUM = /-?\d+(?:\.\d+)?/g

const CMD = /([MLHV])([^MLHV]*)/g

function parseRing(chunk: string): Ring | null {
  const ring: Ring = []
  let last: Pt = [0, 0]
  for (const [, cmd, args] of chunk.matchAll(CMD)) {
    const nums = (args!.match(NUM) ?? []).map(Number)
    if (cmd === 'H' || cmd === 'V') {
      if (nums.length !== 1) return null
      last = cmd === 'H' ? [nums[0]!, last[1]] : [last[0], nums[0]!]
    } else {
      if (nums.length !== 2) return null
      last = [nums[0]!, nums[1]!]
    }
    ring.push(last)
  }
  return ring.length >= 3 ? ring : null
}

/** Розбирає абсолютні шляхи з командами M, L, H, V і Z (кілька підшляхів дозволено). Інше дає null. */
export function parsePath(d: string): Ring[] | null {
  const rings: Ring[] = []
  for (const chunk of d.split(/Z/i)) {
    if (!chunk.trim()) continue
    if (/[^MLHV\d.\s,-]/.test(chunk)) return null
    const ring = parseRing(chunk)
    if (!ring) return null
    rings.push(ring)
  }
  return rings.length ? rings : null
}

/** Записує контури в тому ж компактному вигляді, що й у view.json */
export function serializePath(rings: Ring[]): string {
  return rings.map((r) => `M${r.map((p) => `${p[0]} ${p[1]}`).join('L')}Z`).join('')
}

export const samePt = (a: Pt, b: Pt): boolean => a[0] === b[0] && a[1] === b[1]

/** Площа зі знаком (формула шнурівки) */
export function ringArea(ring: Ring): number {
  let s = 0
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!
    s += p[0] * q[1] - q[0] * p[1]
  })
  return s / 2
}

/** Центр ваги многокутника; для виродженого контуру середина вершин */
export function centroid(ring: Ring): Pt {
  const a = ringArea(ring)
  if (Math.abs(a) < 1e-6) {
    return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length]
  }
  let cx = 0
  let cy = 0
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!
    const f = p[0] * q[1] - q[0] * p[1]
    cx += (p[0] + q[0]) * f
    cy += (p[1] + q[1]) * f
  })
  return [Math.round(cx / (6 * a)), Math.round(cy / (6 * a))]
}
