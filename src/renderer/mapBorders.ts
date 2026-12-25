import type { GameMap, PowerId } from '../core'
import { parsePath, type Pt } from '../shared/svgPath'
import type { MapView } from './mapData'

/** Спільний відрізок двох суходільних провінцій */
interface SharedEdge {
  a: string
  b: string
  d: string
}

const cache = new WeakMap<MapView, SharedEdge[]>()

const pointKey = (p: Pt): string => `${p[0]},${p[1]}`

/** Відрізки, спільні для двох суходільних провінцій. Рахуються один раз на карту: геометрія під час гри не змінюється */
export function sharedEdges(map: GameMap, view: MapView): SharedEdge[] {
  const known = cache.get(view)
  if (known) return known
  const first = new Map<string, string>()
  const edges: SharedEdge[] = []
  for (const p of Object.values(map.provinces)) {
    const path = view.geometry[p.id]?.path
    if (!path || p.type === 'water') continue
    for (const ring of parsePath(path) ?? []) {
      ring.forEach((from, i) => {
        const to = ring[(i + 1) % ring.length]!
        const [k1, k2] = [pointKey(from), pointKey(to)].sort()
        if (k1 === k2) return
        const key = `${k1} ${k2}`
        const other = first.get(key)
        if (other === undefined) first.set(key, p.id)
        else if (other !== p.id) edges.push({ a: other, b: p.id, d: `M${from[0]} ${from[1]}L${to[0]} ${to[1]}` })
      })
    }
  }
  cache.set(view, edges)
  return edges
}

/** Контур державних кордонів: де сусідні провінції мають різних власників (або лише одна з них нейтральна) */
export function nationalBorders(map: GameMap, view: MapView, owners: Readonly<Record<string, PowerId | null | undefined>>): string {
  return sharedEdges(map, view).filter((e) => (owners[e.a] ?? null) !== (owners[e.b] ?? null)).map((e) => e.d).join('')
}

/** Викидає точки, ближчі за `step` до попередньої залишеної: для широких ліній води дрібні вигини не видно */
function thin(points: Pt[], step: number): Pt[] {
  const kept: Pt[] = []
  points.forEach((p, i) => {
    const last = kept.at(-1)
    if (!last || i === points.length - 1 || Math.hypot(p[0] - last[0], p[1] - last[1]) >= step) kept.push(p)
  })
  return kept
}

const lineTo = (points: Pt[]): string => (points.length < 2 ? '' : `M${points.map((p) => `${p[0]} ${p[1]}`).join('L')}`)

/** Берегова лінія: контури суходолу без внутрішніх меж провінцій. `step` спрощує її */
export function coastPath(map: GameMap, view: MapView, step = 0): string {
  const inner = new Set(sharedEdges(map, view).map((e) => e.d))
  const isInner = (a: Pt, b: Pt) => inner.has(`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`) || inner.has(`M${b[0]} ${b[1]}L${a[0]} ${a[1]}`)
  const lines: string[] = []
  for (const p of Object.values(map.provinces)) {
    const path = view.geometry[p.id]?.path
    if (!path || p.type === 'water') continue
    for (const ring of parsePath(path) ?? []) {
      let run: Pt[] = [ring[0]!]
      ring.forEach((from, i) => {
        const to = ring[(i + 1) % ring.length]!
        if (!isInner(from, to)) return void run.push(to)
        lines.push(lineTo(thin(run, step)))
        run = [to]
      })
      lines.push(lineTo(thin(run, step)))
    }
  }
  return lines.join('')
}
