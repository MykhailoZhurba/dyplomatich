// Будує чернетку карти maps/europe/ за растром еталона 1914 (tools/data/ref-1914.bin.gz, його робить tools/ref-raster.py
// з tools/data/reference-1914.png), поділ на провінції наш (tools/europe-seeds.mjs).
// Запуск: python3 tools/ref-raster.py && node tools/gen-europe-map.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { URL } from 'node:url'
import console from 'node:console'
import { POWERS, CLASS_OF, LAND, SEA, EXTRA_ARMY_EDGES, EXTRA_FLEET_EDGES, IMPASSABLE, EN_NAMES, COAST_NAMES } from './europe-seeds.mjs'

const W = 1700
const REF_W = 1280
const SCALE = W / REF_W
const raw = gunzipSync(readFileSync(new URL('./data/ref-1914.bin.gz', import.meta.url)))
const H = raw.length / W
const cls = new Uint8Array(W * H)
const isLine = new Uint8Array(W * H)
for (let i = 0; i < W * H; i++) {
  cls[i] = raw[i] & 15
  isLine[i] = raw[i] >> 7
}
const LINE_COST = 300
const nb4 = (i) => {
  const x = i % W
  return [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1]
}
function components(inside) {
  const seen = new Uint8Array(W * H)
  const out = []
  for (let s0 = 0; s0 < W * H; s0++) {
    if (seen[s0] || !inside(s0)) continue
    const comp = []
    const stack = [s0]
    seen[s0] = 1
    while (stack.length) {
      const i = stack.pop()
      comp.push(i)
      for (const j of nb4(i))
        if (j >= 0 && !seen[j] && inside(j)) {
          seen[j] = 1
          stack.push(j)
        }
    }
    out.push(comp)
  }
  return out
}

// 1б. Острови. Берегова лінія еталона товста, тож у растрі дрібні острови (Данія, Егейське море) майже зникають:
// половина контуру йде морю, а острів, увесь залитий контуром, стає морем цілком. Повертаємо їм суходіл.
// Ходи це не змінює: суміжність і береги рахуються за cls, а drawCls лише для малюнка (крок 4б).
const ISLAND_PX = 3000
const ISLAND_GROW = 3
const BLOB_R = 2
const drawCls = cls.slice()
const anyClass = new Uint8Array(W * H)
const grownFrom = new Int32Array(W * H).fill(-1)
{
  // а) малий острів забирає собі лінію свого берега
  for (const comp of components((i) => drawCls[i] !== 0)) {
    if (comp.length >= ISLAND_PX) continue
    const c = drawCls[comp[0]]
    let frontier = comp
    for (let d = 0; d < ISLAND_GROW; d++) {
      const next = []
      for (const i of frontier)
        for (const j of nb4(i))
          if (j >= 0 && drawCls[j] === 0 && isLine[j]) {
            drawCls[j] = c
            grownFrom[j] = grownFrom[i] >= 0 ? grownFrom[i] : i
            next.push(j)
          }
      frontier = next
    }
  }
  // б) товста пляма лінії посеред моря це острів. Тонкі межі морських зон і береги материка після звуження зникають
  const seaLine = (i) => drawCls[i] === 0 && isLine[i] === 1
  const core = new Uint8Array(W * H)
  const R = BLOB_R
  for (let y = R; y < H - R; y++)
    for (let x = R; x < W - R; x++) {
      let ok = true
      for (let dy = -R; dy <= R && ok; dy++) for (let dx = -R; dx <= R && ok; dx++) ok = seaLine((y + dy) * W + x + dx)
      if (ok) core[y * W + x] = 1
    }
  for (const comp of components((i) => core[i] === 1)) {
    if (comp.length < 3 || comp.length >= ISLAND_PX) continue
    // Розширюємо ядро назад до контуру. Пляма, що торкається суходолу, це товстий берег, а не острів
    const blob = new Set(comp)
    let frontier = comp
    let coast = false
    for (let d = 0; d < R + 2 && !coast; d++) {
      const next = []
      for (const i of frontier)
        for (const j of nb4(i)) {
          if (j < 0 || blob.has(j)) continue
          if (drawCls[j] !== 0 && !anyClass[j]) coast = true
          else if (seaLine(j)) {
            blob.add(j)
            next.push(j)
          }
        }
      frontier = next
    }
    if (coast) continue
    // Довга смуга це межа морських зон, а не острів
    let x0 = W
    let x1 = 0
    let y0 = H
    let y1 = 0
    for (const i of blob) {
      const x = i % W
      const y = (i - x) / W
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
    const bw = x1 - x0 + 1
    const bh = y1 - y0 + 1
    if (Math.max(bw, bh) > 3 * Math.min(bw, bh)) continue
    for (const i of blob) {
      drawCls[i] = 1
      anyClass[i] = 1
    }
  }
}
const at = ([x, y]) => [Math.round(x * SCALE), Math.round(y * SCALE)]
const warn = []
// Опорні точки, що трохи не влучили в потрібний клас, зсуваємо до найближчого пікселя цього класу
function snap([px, py], want, id) {
  if (cls[py * W + px] === want) return [px, py]
  for (let r = 1; r <= 80; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
        const x = px + dx
        const y = py + dy
        if (x >= 0 && y >= 0 && x < W && y < H && cls[y * W + x] === want) return [x, y]
      }
  warn.push(`опорна точка ${id} не знайшла пікселя класу ${want}`)
  return [px, py]
}

// Бінарна купа для пошуку найкоротших шляхів (Дейкстра)
class Heap {
  constructor() {
    this.k = []
    this.v = []
  }
  push(key, val) {
    const { k, v } = this
    let i = k.length
    k.push(key)
    v.push(val)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (k[p] <= key) break
      k[i] = k[p]
      v[i] = v[p]
      i = p
    }
    k[i] = key
    v[i] = val
  }
  pop() {
    const { k, v } = this
    const key = k[0]
    const val = v[0]
    const lk = k.pop()
    const lv = v.pop()
    const n = k.length
    if (n) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= n) break
        if (c + 1 < n && k[c + 1] < k[c]) c++
        if (k[c] >= lk) break
        k[i] = k[c]
        v[i] = v[c]
        i = c
      }
      k[i] = lk
      v[i] = lv
    }
    return [key, val]
  }
  get size() {
    return this.k.length
  }
}

// Потік від опорних точок: крок 1, через піксель-лінію +LINE_COST, між класами (державами) не проходить
function flood(starts, canEnter, sameGroup) {
  const out = new Int16Array(W * H).fill(-1)
  const dist = new Float64Array(W * H).fill(Infinity)
  const heap = new Heap()
  for (const [i, l] of starts) {
    dist[i] = 0
    out[i] = l
    heap.push(0, i)
  }
  while (heap.size) {
    const [d, i] = heap.pop()
    if (d > dist[i]) continue
    const x = i % W
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1]) {
      if (j < 0 || !canEnter(j) || !sameGroup(i, j)) continue
      const nd = d + 1 + (isLine[j] ? LINE_COST : 0)
      if (nd < dist[j]) {
        dist[j] = nd
        out[j] = out[i]
        heap.push(nd, j)
      }
    }
  }
  return out
}

// 2. Суходіл
const byId = new Map()
for (const [id, name, x, y, sc, owner, unit, coast, scx, scy] of LAND) {
  const want = owner ? CLASS_OF[owner] : id === 'bern' ? 9 : 1
  const [px, py] = snap(at([x, y]), want, id)
  const rec = byId.get(id) ?? { id, name, pts: [], sc: !!sc, owner, unit, coast, scAt: scx === undefined ? undefined : at([scx, scy]) }
  rec.pts.push([px, py])
  byId.set(id, rec)
}
const seeds = [...byId.values()]
const NL = seeds.length
const landStarts = seeds.flatMap((s, k) => s.pts.map(([x, y]) => [y * W + x, k]))
const landLabel = flood(landStarts, (j) => cls[j] !== 0, (i, j) => cls[i] === cls[j])

// 3. Моря: суходіл без опорної точки (дрібні острови) стає водою
const seas = SEA.map(([id, name, x, y]) => {
  const [px, py] = snap(at([x, y]), 0, id)
  return { id, name, x: px, y: py }
})
const isWater = (j) => cls[j] === 0 || landLabel[j] < 0
const seaLabel = flood(seas.map((s, k) => [s.y * W + s.x, NL + k]), isWater, () => true)
const label = new Int16Array(W * H).fill(-1)
for (let i = 0; i < W * H; i++) label[i] = landLabel[i] >= 0 ? landLabel[i] : seaLabel[i]
// Вода без моря (озера, Каспій): малі водойми стають частиною сусіднього суходолу, велике озеро лишається діркою
{
  const MAX_LAKE = 20000
  const seen = new Uint8Array(W * H)
  for (let s0 = 0; s0 < W * H; s0++) {
    if (seen[s0] || label[s0] !== -1 || cls[s0] !== 0) continue
    const comp = []
    const stack = [s0]
    seen[s0] = 1
    while (stack.length) {
      const i = stack.pop()
      comp.push(i)
      const x = i % W
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1])
        if (j >= 0 && !seen[j] && label[j] === -1 && cls[j] === 0) {
          seen[j] = 1
          stack.push(j)
        }
    }
    if (comp.length > MAX_LAKE) continue
    let frontier = comp
    for (let guard = 0; guard < 400 && frontier.length; guard++) {
      const next = []
      const assign = []
      for (const i of frontier) {
        const x = i % W
        const l = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1].map((j) => (j >= 0 ? label[j] : -1)).find((v) => v >= 0 && v < NL)
        if (l !== undefined) assign.push([i, l])
        else next.push(i)
      }
      for (const [i, l] of assign) label[i] = l
      frontier = next
    }
  }
}

// 4. Дрібні шматки провінцій відходять до сусіда (напр. Калінінград)
const total = NL + seas.length
function fixPieces() {
  for (let l = 0; l < total; l++) {
    const pieces = new Map()
    const seen = new Uint8Array(W * H)
    const pix = []
    for (let i = 0; i < W * H; i++) if (label[i] === l) pix.push(i)
    for (const s of pix) {
      if (seen[s]) continue
      const stack = [s]
      const piece = []
      seen[s] = 1
      while (stack.length) {
        const i = stack.pop()
        piece.push(i)
        const x = i % W
        const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1]
        for (const j of nb) {
          if (j >= 0 && !seen[j] && label[j] === l) {
            seen[j] = 1
            stack.push(j)
          }
        }
      }
      pieces.set(s, piece)
    }
    if (pieces.size <= 1) continue
    const sorted = [...pieces.values()].sort((a, b) => b.length - a.length)
    for (const piece of sorted.slice(1)) {
      const cnt = new Map()
      for (const i of piece) {
        const x = i % W
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1]) {
          if (j >= 0 && label[j] !== l && label[j] >= 0 && (label[j] < NL) === (l < NL)) cnt.set(label[j], (cnt.get(label[j]) ?? 0) + 1)
        }
      }
      const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]
      if (best && piece.length < 4000) for (const i of piece) label[i] = best[0]
    }
  }
}
fixPieces()

// 4б. Дрібні острови без опорної точки малюються як частина найближчої провінції (спершу тієї ж держави).
// Далі (перед кроком 5) вони стають частиною провінції і для ходів: суміжність і береги рахуються разом з ними.
const MAX_ISLAND_GAP = 45
const MAX_ISLAND = 3000
const drawLabel = label.slice()
// Берег, що наріс на острів-провінцію (Зеландія, Сицилія), лишається за нею, а не за найближчим сусідом
for (let i = 0; i < W * H; i++) {
  const src = grownFrom[i]
  if (src >= 0 && !(label[i] >= 0 && label[i] < NL) && label[src] >= 0 && label[src] < NL) drawLabel[i] = label[src]
}
const isDrawLand = (i) => drawLabel[i] >= 0 && drawLabel[i] < NL
const islands = []
{
  const seen = new Uint8Array(W * H)
  for (let s0 = 0; s0 < W * H; s0++) {
    if (seen[s0] || drawCls[s0] === 0 || isDrawLand(s0)) continue
    const comp = []
    const stack = [s0]
    seen[s0] = 1
    while (stack.length) {
      const i = stack.pop()
      comp.push(i)
      const x = i % W
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1])
        if (j >= 0 && !seen[j] && drawCls[j] !== 0 && !isDrawLand(j)) {
          seen[j] = 1
          stack.push(j)
        }
    }
    if (comp.length <= MAX_ISLAND) islands.push({ comp, cls: anyClass[s0] ? -1 : drawCls[s0] })
  }
}
// Відстань (у пікселях, хвилею) від суходолу провінцій класу `want` (або будь-якого, якщо want < 0)
function nearestLand(want) {
  const dist = new Int32Array(W * H).fill(-1)
  const near = new Int16Array(W * H).fill(-1)
  let frontier = []
  for (let i = 0; i < W * H; i++)
    if (label[i] >= 0 && label[i] < NL && (want < 0 || cls[i] === want)) {
      dist[i] = 0
      near[i] = label[i]
      frontier.push(i)
    }
  for (let d = 1; d <= MAX_ISLAND_GAP && frontier.length; d++) {
    const next = []
    for (const i of frontier) {
      const x = i % W
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1])
        if (j >= 0 && dist[j] < 0) {
          dist[j] = d
          near[j] = near[i]
          next.push(j)
        }
    }
    frontier = next
  }
  return { dist, near }
}
{
  const byClass = new Map()
  const pick = (want, comp) => {
    if (!byClass.has(want)) byClass.set(want, nearestLand(want))
    const { dist, near } = byClass.get(want)
    let best = -1
    for (const i of comp) if (dist[i] >= 0 && (best < 0 || dist[i] < dist[best])) best = i
    return best < 0 ? -1 : near[best]
  }
  const attached = new Map()
  for (const { comp, cls: c } of islands) {
    let l = pick(c, comp)
    if (l < 0) l = pick(-1, comp)
    if (l < 0) continue
    for (const i of comp) drawLabel[i] = l
    attached.set(l, (attached.get(l) ?? 0) + 1)
  }
  // Вода, яку острів оточив з усіх боків (контур еталона без середини), малюється як острів
  for (const comp of components((i) => !isDrawLand(i))) {
    if (comp.length >= 300) continue
    const inSet = new Set(comp)
    const around = new Set(comp.flatMap(nb4).filter((j) => j >= 0 && !inSet.has(j)).map((j) => drawLabel[j]))
    if (around.size !== 1 || comp.some((i) => label[i] >= 0 && label[i] < NL)) continue
    const [l] = around
    for (const i of comp) drawLabel[i] = l
  }
  console.log('острови:', [...attached].map(([l, n]) => `${seeds[l].id} ${n}`).join(', '))
}

// Острови стають частиною провінцій і для ходів: суміжність, береги, площа й підписи рахуються разом з ними
for (let i = 0; i < W * H; i++) if (isDrawLand(i) && !(label[i] >= 0 && label[i] < NL)) label[i] = drawLabel[i]

// 5. Суміжність за пікселями
const counts = new Map()
const bump = (a, b) => {
  if (a < 0 || b < 0 || a === b) return
  const k = a < b ? a * 1000 + b : b * 1000 + a
  counts.set(k, (counts.get(k) ?? 0) + 1)
}
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (x + 1 < W) bump(label[i], label[i + 1])
    if (y + 1 < H) bump(label[i], label[i + W])
  }
const cnt = (a, b) => counts.get(a < b ? a * 1000 + b : b * 1000 + a) ?? 0
const isSea = (l) => l >= NL
const idOf = (l) => (isSea(l) ? seas[l - NL].id : seeds[l].id)
const area = new Int32Array(total)
for (let i = 0; i < W * H; i++) if (label[i] >= 0) area[label[i]]++

// 6. Контури: ребра пікселів (із міткою сусіда по той бік) у цикли
function traceLoops(lab) {
  const edgesBy = Array.from({ length: total }, () => new Map())
  {
    const add = (l, ax, ay, bx, by, nb) => {
      const m = edgesBy[l]
      const key = ay * (W + 1) + ax
      const arr = m.get(key)
      if (arr) arr.push([bx, by, nb])
      else m.set(key, [[bx, by, nb]])
    }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const l = lab[y * W + x]
        if (l < 0) continue
        const up = y === 0 ? -1 : lab[(y - 1) * W + x]
        const right = x === W - 1 ? -1 : lab[y * W + x + 1]
        const down = y === H - 1 ? -1 : lab[(y + 1) * W + x]
        const left = x === 0 ? -1 : lab[y * W + x - 1]
        if (up !== l) add(l, x, y, x + 1, y, up)
        if (right !== l) add(l, x + 1, y, x + 1, y + 1, right)
        if (down !== l) add(l, x + 1, y + 1, x, y + 1, down)
        if (left !== l) add(l, x, y + 1, x, y, left)
      }
  }
  return edgesBy.map((m) => {
    const loops = []
    for (const [key0] of m) {
      while (m.get(key0)?.length) {
        const x0 = key0 % (W + 1)
        const y0 = (key0 - x0) / (W + 1)
        const pts = []
        const nbs = []
        let cx = x0
        let cy = y0
        for (;;) {
          const outs = m.get(cy * (W + 1) + cx)
          if (!outs || !outs.length) break
          const [nx, ny, nb] = outs.pop()
          pts.push([cx, cy])
          nbs.push(nb)
          cx = nx
          cy = ny
          if (cx === x0 && cy === y0) break
        }
        loops.push({ pts, nbs })
      }
    }
    return loops
  })
}
// Береги рахуються за ігровими мітками, малюнок контурів — з островами
const loopsRaw = traceLoops(label)
const drawLoops = traceLoops(drawLabel)

// 7. Берега: ділянки узбережжя провінції, відокремлені сушею, і які з них межують із різними морями
const GAP = 18
const MIN_ARC = 10
function coastsOf(l) {
  const loops = loopsRaw[l]
  if (!loops.length) return []
  const main = loops.reduce((a, b) => (b.nbs.length > a.nbs.length ? b : a))
  const n = main.nbs.length
  const sea = main.nbs.map((v) => v >= NL)
  let start = sea.indexOf(false)
  if (start < 0) start = 0
  const runs = []
  let cur = null
  let gap = 0
  let lead = -1
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n
    if (!sea[i]) {
      gap++
      continue
    }
    if (lead < 0) lead = gap
    if (cur && gap < GAP) cur.idx.push(i)
    else {
      cur = { idx: [i] }
      runs.push(cur)
    }
    gap = 0
  }
  if (runs.length > 1 && lead + gap < GAP) {
    const last = runs.pop()
    runs[0].idx.push(...last.idx)
  }
  const arcs = runs
    .filter((r) => r.idx.length >= MIN_ARC)
    .map((r) => {
      const seasHere = new Map()
      let sx = 0
      let sy = 0
      for (const i of r.idx) {
        seasHere.set(main.nbs[i], (seasHere.get(main.nbs[i]) ?? 0) + 1)
        sx += main.pts[i][0]
        sy += main.pts[i][1]
      }
      return { seas: new Set([...seasHere].filter(([, c]) => c >= 3).map(([k]) => k)), sx, sy, n: r.idx.length }
    })
  // Ділянки з однаковим морем це один берег
  const groups = []
  for (const a of arcs) {
    const g = groups.find((x) => [...a.seas].some((v) => x.seas.has(v)))
    if (g) {
      for (const v of a.seas) g.seas.add(v)
      g.sx += a.sx
      g.sy += a.sy
      g.n += a.n
    } else groups.push({ seas: new Set(a.seas), sx: a.sx, sy: a.sy, n: a.n })
  }
  return groups.map((g) => ({ seas: g.seas, mid: [g.sx / g.n, g.sy / g.n] }))
}

// 8. Точка в середині провінції (найдальша від краю)
function innerPoint(l) {
  let x0 = W
  let y0 = H
  let x1 = 0
  let y1 = 0
  for (let i = 0; i < W * H; i++)
    if (label[i] === l) {
      const x = i % W
      const y = (i - x) / W
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  const w = x1 - x0 + 3
  const h = y1 - y0 + 3
  const d = new Int32Array(w * h)
  const INF = 1e6
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const gx = x0 - 1 + x
      const gy = y0 - 1 + y
      const inside = gx >= 0 && gy >= 0 && gx < W && gy < H && label[gy * W + gx] === l
      d[y * w + x] = inside ? INF : 0
    }
  for (let y = 1; y < h; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      d[i] = Math.min(d[i], d[i - 1] + 3, d[i - w] + 3, d[i - w - 1] + 4, d[i - w + 1] + 4)
    }
  for (let y = h - 2; y >= 0; y--)
    for (let x = w - 2; x >= 1; x--) {
      const i = y * w + x
      d[i] = Math.min(d[i], d[i + 1] + 3, d[i + w] + 3, d[i + w + 1] + 4, d[i + w - 1] + 4)
    }
  let best = 0
  let bi = 0
  for (let i = 0; i < d.length; i++) {
    if (d[i] > best) {
      best = d[i]
      bi = i
    }
  }
  return [x0 - 1 + (bi % w), y0 - 1 + Math.floor(bi / w), best / 3]
}
// Підпис у стилі стратегій: вздовж головної осі провінції, великими розрідженими літерами
const pixelsOf = Array.from({ length: total }, () => [])
for (let i = 0; i < W * H; i++) if (label[i] >= 0) pixelsOf[label[i]].push(i)
function labelFit(l, name, px, py, r) {
  const pts = pixelsOf[l]
  let mx = 0
  let my = 0
  for (const i of pts) {
    mx += i % W
    my += Math.floor(i / W)
  }
  mx /= pts.length
  my /= pts.length
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const i of pts) {
    const dx = (i % W) - mx
    const dy = Math.floor(i / W) - my
    sxx += dx * dx
    syy += dy * dy
    sxy += dx * dy
  }
  const half = Math.atan2(2 * sxy, sxx - syy) / 2
  const root = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy ** 2)
  const l1 = (sxx + syy) / 2 + root
  const l2 = (sxx + syy) / 2 - root
  const elong = Math.sqrt(l1 / Math.max(l2, 1))
  const MAX_ANG = (40 * Math.PI) / 180
  const ang = elong < 1.4 ? 0 : Math.max(-MAX_ANG, Math.min(MAX_ANG, half))
  const attempt = (ang) => {
  const ux = Math.cos(ang)
  const uy = Math.sin(ang)
  const run = (sign) => {
    let t = 0
    for (; t < 400; t++) {
      const x = Math.round(px + sign * ux * (t + 1))
      const y = Math.round(py + sign * uy * (t + 1))
      if (x < 0 || y < 0 || x >= W || y >= H || label[y * W + x] !== l) break
    }
    return t
  }
  const a = run(1)
  const b = run(-1)
  const len = (a + b) * 0.92
  const shift = (a - b) / 2
  const n = name.length
  const cx = px + ux * shift
  const cy = py + uy * shift
  // Прямокутник тексту (з відступом від межі) має цілком лежати в провінції
  const MARGIN = 3
  const fits = (fs, tl) => {
    const hh = fs * 0.4 + MARGIN
    const hw = tl / 2 + MARGIN
    for (let t = -hw; t <= hw + 0.01; t += 2)
      for (const v of [-hh, -hh / 2, 0, hh / 2, hh]) {
        const x = Math.round(cx + ux * t - uy * v)
        const y = Math.round(cy + uy * t + ux * v)
        if (x < 0 || y < 0 || x >= W || y >= H || label[y * W + x] !== l) return false
      }
    return true
  }
  let fs = Math.max(8, Math.min(19, Math.min(r * 1.5, len / (n * 0.62))))
  let tl = Math.max(n * fs * 0.62, Math.min(len, n * fs * 1.3))
  while (!fits(fs, tl) && fs > 4) {
    fs *= 0.94
    tl *= 0.94
  }
  return { x: Math.round(cx), y: Math.round(cy), rot: Math.round((ang * 180) / Math.PI), tl: Math.round(tl), fs: Math.round(fs * 10) / 10 }
  }
  // Пробуємо кілька нахилів і беремо той, де підпис найбільший
  const deg = Math.PI / 180
  const tries = [ang, 0, -45 * deg, -30 * deg, -15 * deg, 15 * deg, 30 * deg, 45 * deg]
  let best = null
  for (const a of tries) {
    const c = attempt(a)
    if (!best || c.fs > best.fs + 0.5) best = c
  }
  return best
}
const inner = Array.from({ length: total }, (_, l) => (area[l] >= 30 ? innerPoint(l) : [0, 0, 0]))

// Вузли флоту: звичайна провінція це один вузол, а з кількома берегами (id/nc, id/sc...) по вузлу на берег
const nodes = new Map()
for (let l = 0; l < NL; l++) {
  if (area[l] < 30) continue
  const seaSet = new Set()
  for (let o = NL; o < total; o++) if (cnt(l, o) >= 3) seaSet.add(o)
  if (!seaSet.size) continue
  const coasts = coastsOf(l)
  if (coasts.length < 2) {
    nodes.set(l, [{ node: idOf(l), seas: seaSet }])
    continue
  }
  const used = new Map()
  const list = coasts.map((c) => {
    const dx = c.mid[0] - inner[l][0]
    const dy = c.mid[1] - inner[l][1]
    const base = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ec' : 'wc') : dy > 0 ? 'sc' : 'nc'
    const k = (used.get(base) ?? 0) + 1
    used.set(base, k)
    return { node: `${idOf(l)}/${k > 1 ? base[0] + k + 'c' : base}`, seas: new Set([...c.seas].filter((v) => seaSet.has(v))) }
  })
  nodes.set(l, list)
  console.log(`розділені береги ${idOf(l)}: ${list.map((c) => `${c.node} (${[...c.seas].map(idOf).join(', ')})`).join(' | ')}`)
}

const armyEdges = []
const fleetEdges = []
for (const [k, c] of counts) {
  const a = Math.floor(k / 1000)
  const b = k % 1000
  if (!isSea(a) && !isSea(b) && c >= 4) {
    armyEdges.push([idOf(a), idOf(b)])
    for (const na of nodes.get(a) ?? [])
      for (const nb of nodes.get(b) ?? []) if ([...na.seas].some((v) => nb.seas.has(v))) fleetEdges.push([na.node, nb.node])
  }
  if (isSea(a) && isSea(b) && c >= 6) fleetEdges.push([idOf(a), idOf(b)])
}
for (const list of nodes.values()) for (const n of list) for (const sea of n.seas) fleetEdges.push([n.node, idOf(sea)])
const coastal = new Set(nodes.keys())

// Протоки: суходіл через вузьку воду (до ~7 пікселів) стає суміжним для армій
const SPAN = 7
const strait = new Map()
for (let y = SPAN; y < H - SPAN; y += 2)
  for (let x = SPAN; x < W - SPAN; x += 2) {
    const i = y * W + x
    const l = label[i]
    if (l < 0 || l >= NL) continue
    if (!(label[i - 1] >= NL || label[i + 1] >= NL || label[i - W] >= NL || label[i + W] >= NL)) continue
    for (let dy = -SPAN; dy <= SPAN; dy++)
      for (let dx = -SPAN; dx <= SPAN; dx++) {
        const o = label[(y + dy) * W + x + dx]
        if (o < 0 || o >= NL || o === l || cnt(l, o) >= 4) continue
        const n = Math.max(Math.abs(dx), Math.abs(dy))
        let ok = n > 1
        for (let t = 1; t < n && ok; t++) if (label[(y + Math.round((dy * t) / n)) * W + x + Math.round((dx * t) / n)] < NL) ok = false
        if (ok) strait.set(l < o ? l * 1000 + o : o * 1000 + l, (strait.get(l < o ? l * 1000 + o : o * 1000 + l) ?? 0) + 1)
      }
  }
const straits = []
for (const [k, c] of strait) {
  if (c < 6) continue
  const a = Math.floor(k / 1000)
  const b = k % 1000
  armyEdges.push([idOf(a), idOf(b)])
  straits.push(`${idOf(a)}–${idOf(b)}`)
}
console.log('протоки (армія):', straits.join(', ') || 'немає')
const idToLabel = new Map([...seeds.map((s, k) => [s.id, k]), ...seas.map((s, k) => [s.id, NL + k])])
for (const [a, b] of EXTRA_ARMY_EDGES) if (idToLabel.has(a) && idToLabel.has(b)) armyEdges.push([a, b])
for (const [a, b] of EXTRA_FLEET_EDGES) if (idToLabel.has(a) && idToLabel.has(b)) fleetEdges.push([a, b])

// 9. Спрощення контурів (Дуглас-Пекер)
function dp(pts, eps) {
  if (pts.length < 3) return pts
  const [ax, ay] = pts[0]
  const [bx, by] = pts[pts.length - 1]
  const dx = bx - ax
  const dy = by - ay
  const len = Math.hypot(dx, dy) || 1
  let mi = 0
  let md = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / len
    if (d > md) {
      md = d
      mi = i
    }
  }
  if (md <= eps) return [pts[0], pts[pts.length - 1]]
  return [...dp(pts.slice(0, mi + 1), eps).slice(0, -1), ...dp(pts.slice(mi), eps)]
}
function simplifyLoop(pts) {
  if (pts.length < 8) return pts
  let j = 0
  let md = 0
  for (let i = 1; i < pts.length; i++) {
    const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2
    if (d > md) {
      md = d
      j = i
    }
  }
  const a = dp(pts.slice(0, j + 1), 1.2)
  const b = dp([...pts.slice(j), pts[0]], 1.2)
  return [...a.slice(0, -1), ...b.slice(0, -1)]
}
const pathD = (l) =>
  drawLoops[l]
    .map((lp) => simplifyLoop(lp.pts))
    .filter((p) => p.length >= 3)
    .map((p) => 'M' + p.map(([x, y]) => `${x} ${y}`).join('L') + 'Z')
    .join('')

// 10. Вихідні файли
const provinces = []
const geometry = {}
const startUnits = []
for (let l = 0; l < total; l++) {
  const sea = isSea(l)
  const s = sea ? seas[l - NL] : seeds[l]
  if (area[l] < 30) {
    warn.push(`${s.id}: замала (${area[l]} пікселів), пропущено`)
    continue
  }
  const [px, py, r] = inner[l]
  const lf = labelFit(l, s.name, px, py, r)
  provinces.push({
    id: s.id,
    name: s.name,
    nameEn: EN_NAMES[s.id] ?? (() => { throw new Error(`Немає англійської назви для ${s.id}`) })(),
    type: sea ? 'water' : coastal.has(l) ? 'coast' : 'land',
    supplyCenter: !sea && s.sc && !IMPASSABLE.includes(s.id),
    ...(!sea && s.owner && !IMPASSABLE.includes(s.id) ? { initialOwner: s.owner } : {}),
    ...(IMPASSABLE.includes(s.id) ? { impassable: true } : {}),
    ...(COAST_NAMES[s.id] ? { coastNames: COAST_NAMES[s.id] } : {})
  })
  geometry[s.id] = {
    path: pathD(l),
    label: [lf.x, lf.y],
    rot: lf.rot,
    tl: lf.tl,
    unit: [px, Math.round(py + Math.min(8, r * 0.3))],
    sc: !sea && s.scAt ? s.scAt : [Math.round(px + Math.min(16, r * 0.7)), Math.round(py + Math.min(14, r * 0.6))],
    fs: lf.fs
  }
  if (!sea && s.unit) {
    const list = nodes.get(l) ?? []
    if (s.unit === 'fleet' && list.length > 1 && !s.coast) warn.push(`${s.id}: флот на старті в провінції з кількома берегами, взято ${list[0].node}`)
    const wanted = s.coast ? list.find((c) => [...c.seas].some((v) => idOf(v) === s.coast)) : undefined
    startUnits.push({ owner: s.owner, type: s.unit, at: s.unit === 'fleet' ? (wanted ?? list[0])?.node ?? s.id : s.id })
  }
}
const known = new Set(provinces.filter((p) => !p.impassable).map((p) => p.id))
const provOf = (n) => n.split('/')[0]
const uniq = (es) => {
  const seen = new Set()
  return es.filter(([a, b]) => known.has(provOf(a)) && known.has(provOf(b)) && !seen.has(a + '|' + b) && !seen.has(b + '|' + a) && seen.add(a + '|' + b))
}
const fleetFiltered = uniq(fleetEdges)
const map = {
  id: 'europe',
  powers: Object.keys(POWERS),
  provinces,
  armyEdges: uniq(armyEdges),
  fleetEdges: fleetFiltered,
  startUnits
}
mkdirSync(new URL('../maps/europe/', import.meta.url), { recursive: true })
writeFileSync(new URL('../maps/europe/map.json', import.meta.url), JSON.stringify(map, null, 1) + '\n')
const viewText =
  '{\n"width":' + W + ',\n"height":' + H + ',\n"powers":' + JSON.stringify(POWERS) + ',\n"geometry":{\n' +
  Object.entries(geometry).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}\n}\n'
writeFileSync(new URL('../maps/europe/view.json', import.meta.url), viewText)

{
  const seaIds = provinces.filter((p) => p.type === 'water').map((p) => p.id)
  const adj = new Map(seaIds.map((id) => [id, new Set()]))
  for (const [a, b] of fleetFiltered) if (adj.has(a) && adj.has(b)) {
      adj.get(a).add(b)
      adj.get(b).add(a)
    }
  const seen = new Set()
  const comps = []
  for (const id of seaIds) {
    if (seen.has(id)) continue
    const st = [id]
    const c = []
    seen.add(id)
    while (st.length) {
      const v = st.pop()
      c.push(v)
      for (const w of adj.get(v)) {
        if (seen.has(w)) continue
        seen.add(w)
        st.push(w)
      }
    }
    comps.push(c)
  }
  console.log('морські компоненти:', comps.map((c) => c.length > 4 ? `${c.length} морів` : c.join('+')).join(' | '))
}
const sc = provinces.filter((p) => p.supplyCenter).length
console.log(`карта ${W}x${H}: провінцій ${provinces.length} (суходіл ${seeds.length}, моря ${seas.length}), ЦС ${sc}, юнітів ${startUnits.length}`)
console.log(`ребра: армія ${map.armyEdges.length}, флот ${fleetFiltered.length}`)
const lonely = provinces.filter((p) => !map.armyEdges.some((e) => e.includes(p.id)) && !fleetFiltered.some((e) => e.some((n) => provOf(n) === p.id)))
console.log('без сусідів:', lonely.map((p) => p.id).join(', ') || 'немає')
for (const w of warn) console.log('УВАГА:', w)
