import type { Loop } from './contours'
import type { Pt, Regions } from './types'

/** Берег: вузол флоту, його моря і довжина берегової лінії */
export interface Coast {
  node: string
  seas: Set<number>
  length: number
}

/** Суходіл між двома відрізками берега, коротший за це, берегів не розділяє */
const GAP = 18
/** Коротший відрізок берега не рахується */
const MIN_ARC = 10
/** Найменший дотик до моря (ребер пікселів), що дає узбережжя */
export const MIN_SEA_BORDER = 3
/** Ширина протоки в пікселях, яку армія переходить */
const SPAN = 7
/** Скільки разів треба «побачити» протоку, щоб це не був випадковий кутик */
const MIN_STRAIT_HITS = 6

interface Run {
  seas: Set<number>
  sx: number
  sy: number
  length: number
}

/** Відрізки берега одного обходу (коло: кінець і початок можуть бути одним відрізком) */
function seaRuns(loop: Loop, isSea: (l: number) => boolean): number[][] {
  const n = loop.nbs.length
  const sea = loop.nbs.map((v) => v >= 0 && isSea(v))
  const start = Math.max(0, sea.indexOf(false))
  const runs: number[][] = []
  let gap = 0
  let lead = -1
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n
    if (!sea[i]) {
      gap++
      continue
    }
    if (lead < 0) lead = gap
    if (runs.length && gap < GAP) runs[runs.length - 1]!.push(i)
    else runs.push([i])
    gap = 0
  }
  if (runs.length > 1 && lead + gap < GAP) runs[0]!.push(...runs.pop()!)
  return runs
}

function describeRun(loop: Loop, idx: number[], stride: number): Run {
  const hits = new Map<number, number>()
  let sx = 0
  let sy = 0
  for (const i of idx) {
    hits.set(loop.nbs[i]!, (hits.get(loop.nbs[i]!) ?? 0) + 1)
    sx += loop.corners[i]! % stride
    sy += Math.floor(loop.corners[i]! / stride)
  }
  const seas = new Set([...hits].filter(([, c]) => c >= MIN_SEA_BORDER).map(([k]) => k))
  return { seas, sx, sy, length: idx.length }
}

/** Відрізки зі спільним морем (зокрема через ланцюжок) це один берег */
function mergeRuns(runs: Run[]): Run[] {
  return runs.reduce<Run[]>((groups, run) => {
    const same = groups.filter((g) => [...run.seas].some((s) => g.seas.has(s)))
    const merged = [...same, run].reduce((a, b) => ({ seas: new Set([...a.seas, ...b.seas]), sx: a.sx + b.sx, sy: a.sy + b.sy, length: a.length + b.length }))
    return [...groups.filter((g) => !same.includes(g)), merged]
  }, [])
}

function suffixes(groups: Run[], center: Pt): string[] {
  const used = new Map<string, number>()
  return groups.map((g) => {
    const dx = g.sx / g.length - center[0]
    const dy = g.sy / g.length - center[1]
    const base = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ec' : 'wc') : dy > 0 ? 'sc' : 'nc'
    const k = (used.get(base) ?? 0) + 1
    used.set(base, k)
    return k > 1 ? `${base[0]}${k}c` : base
  })
}

/**
 * Вузли флоту прибережної провінції: один простий, а з кількома відокремленими берегами по вузлу на берег.
 * Рахуються всі обходи, тож і острови тієї ж провінції: острів у тому самому морі належить до того ж берега,
 * острів, що омивається лише іншим морем, стає окремим берегом (з материка до того моря флотом не вийти).
 */
export function coastsOf(id: string, loops: Loop[], seas: number[], isSea: (l: number) => boolean, center: Pt, stride: number): Coast[] {
  if (!seas.length) return []
  const runs = loops.flatMap((loop) => seaRuns(loop, isSea).filter((r) => r.length >= MIN_ARC).map((idx) => describeRun(loop, idx, stride)))
  const groups = mergeRuns(runs.filter((r) => seas.some((s) => r.seas.has(s))))
  if (groups.length < 2) return [{ node: id, seas: new Set(seas), length: groups[0]?.length ?? 0 }]
  const names = suffixes(groups, center)
  const list = groups.map((g, i) => ({ node: `${id}/${names[i]}`, seas: new Set(seas.filter((s) => g.seas.has(s))), length: g.length }))
  // море, чий берег розсипався на дрібні шматки, дістається найдовшому берегу
  const main = list.reduce((a, b) => (b.length > a.length ? b : a))
  for (const s of seas) if (!list.some((c) => c.seas.has(s))) main.seas.add(s)
  return list
}

/** Чи між двома точками лише вода */
function onlyWater(r: Regions, isSea: (l: number) => boolean, x: number, y: number, dx: number, dy: number): boolean {
  const n = Math.max(Math.abs(dx), Math.abs(dy))
  for (let t = 1; t < n; t++) if (!isSea(r.labels[(y + Math.round((dy * t) / n)) * r.width + x + Math.round((dx * t) / n)]!)) return false
  return n > 1
}

function touchesSea(r: Regions, isSea: (l: number) => boolean, x: number, y: number): boolean {
  const i = y * r.width + x
  return (x > 0 && isSea(r.labels[i - 1]!)) || (x < r.width - 1 && isSea(r.labels[i + 1]!)) || (y > 0 && isSea(r.labels[i - r.width]!)) || (y < r.height - 1 && isSea(r.labels[i + r.width]!))
}

/** Пари сухопутних ділянок по різні боки вузької води: ключ a * count + b, a < b */
export function straits(r: Regions, isSea: (l: number) => boolean, isNeighbour: (a: number, b: number) => boolean): [number, number][] {
  const hits = new Map<number, number>()
  const look = (x: number, y: number, l: number): void => {
    for (let dy = Math.max(-SPAN, -y); dy <= Math.min(SPAN, r.height - 1 - y); dy++) {
      for (let dx = Math.max(-SPAN, -x); dx <= Math.min(SPAN, r.width - 1 - x); dx++) {
        const o = r.labels[(y + dy) * r.width + x + dx]!
        if (o === l || isSea(o) || isNeighbour(l, o) || !onlyWater(r, isSea, x, y, dx, dy)) continue
        const key = Math.min(l, o) * r.count + Math.max(l, o)
        hits.set(key, (hits.get(key) ?? 0) + 1)
      }
    }
  }
  for (let y = 0; y < r.height; y += 2) {
    for (let x = 0; x < r.width; x += 2) {
      const l = r.labels[y * r.width + x]!
      if (!isSea(l) && touchesSea(r, isSea, x, y)) look(x, y, l)
    }
  }
  return [...hits].filter(([, c]) => c >= MIN_STRAIT_HITS).map(([k]) => [Math.floor(k / r.count), k % r.count])
}
