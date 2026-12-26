/** Кольори ділянок на полотні: чиста робота з пікселями */
import { spread } from '../../../shared/mapTrace/imageOps'
import type { Regions, TracePower, TracedProvince } from '../../../shared/mapTrace/types'

/** Приглушені кольори ділянок на кроці «Межі» */
const TINTS = ['#b5655a', '#5b86a8', '#7d9a5a', '#c09a48', '#8a6f9e', '#4f9a93', '#b9785a', '#8c8c6a']
const SEA = '#5f93b0'
const NEUTRAL = '#d9c99a'
/** Той самий сірий, що й у непрохідних провінцій у грі */
const BLOCKED = '#a9a79c'
// ABGR: темне чорнило #2b1a10, воно ж прозоре і червоне #b3200f
const SEAM = 0xff101a2b
const FAINT = 0x50101a2b
const GAP = 0xe00f20b3
/** Прозорість у кінці кольору (#rrggbbaa). Неторкнута земля ледь тонована, щоб на картинці було видно, де море */
const SHADE = { region: '73', untouched: '33', painted: 'c4' }

/** Сусідні ділянки мають різні кольори; бажаний колір залежить від місця, тож після правки майже не стрибає */
export function regionTints({ labels, width, count }: Regions): string[] {
  const near: Set<number>[] = Array.from({ length: count }, () => new Set())
  const first = new Int32Array(count).fill(-1)
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i]!
    if (first[a] === -1) first[a] = i
    const right = i % width < width - 1 ? labels[i + 1]! : a
    const down = i + width < labels.length ? labels[i + width]! : a
    for (const b of [right, down]) {
      if (b === a) continue
      near[a]!.add(b)
      near[b]!.add(a)
    }
  }
  const used: number[] = []
  return near.map((nbs, i) => {
    const want = (Math.imul(first[i]!, 2654435761) >>> 0) % TINTS.length
    const taken = new Set([...nbs].map((n) => used[n]))
    let pick = want
    for (let k = 0; k < TINTS.length && taken.has(pick); k++) pick = (want + k + 1) % TINTS.length
    used[i] = pick
    return TINTS[pick]! + SHADE.region
  })
}

export function paintedColors(provinces: TracedProvince[], powers: TracePower[]): string[] {
  const byId = new Map(powers.map((p) => [p.id, p.color]))
  return provinces.map((p) => {
    const paint = p.water ? SEA : p.impassable ? BLOCKED : byId.get(p.owner ?? '')
    return paint ? paint + SHADE.painted : NEUTRAL + SHADE.untouched
  })
}

/** Шов: пікселі по обидва боки місця, де сходяться різні ділянки */
function seams({ labels, width }: Regions): Uint8Array {
  const seam = new Uint8Array(labels.length)
  for (let i = 0; i < labels.length; i++) {
    if (i % width < width - 1 && labels[i] !== labels[i + 1]) seam[i] = seam[i + 1] = 1
    if (i + width < labels.length && labels[i] !== labels[i + width]) seam[i] = seam[i + width] = 1
  }
  return seam
}

/** Половина товщини знайденої межі: ближче до шва це сама межа, далі вона вже нічого не ділить */
const SEAM_REACH = 5

/**
 * Пікселі накладки (порядок байтів little-endian: ABGR): напівпрозорий колір ділянки й тонкий шов між ділянками.
 * Лінії, які нічого не відділяють, видно окремо: намальовані гравцем червоні (десь щілина), знайдені ледь помітні.
 */
export function paintOverlay(regions: Regions, colors: string[], loose?: { wall: Uint8Array; drawn: Uint8Array }): Uint32Array<ArrayBuffer> {
  const lut = Uint32Array.from(colors, (c) => {
    const [r, g, b, a] = [1, 3, 5, 7].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number, number]
    return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
  })
  const { labels, width } = regions
  const seam = seams(regions)
  const near = loose ? spread(seam, width, SEAM_REACH) : null
  const out = new Uint32Array(labels.length)
  for (let i = 0; i < out.length; i++) {
    if (seam[i]) out[i] = SEAM
    else if (loose && !near![i] && loose.wall[i]) out[i] = loose.drawn[i] ? GAP : FAINT
    else out[i] = lut[labels[i]!]!
  }
  return out
}
