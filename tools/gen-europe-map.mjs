// Будує чернетку карти maps/europe/ з даних Natural Earth (суспільне надбання), поділ на провінції наш (tools/europe-seeds.mjs).
// Запуск: node tools/gen-europe-map.mjs  (сам завантажує Natural Earth 50m у tools/.cache, там він не комітиться)
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { URL } from 'node:url'
import console from 'node:console'
import { Buffer } from 'node:buffer'
import { POWERS, LAND, SEA, EXTRA_ARMY_EDGES, EXTRA_FLEET_EDGES, IMPASSABLE } from './europe-seeds.mjs'

const W = 1700
const LON = [-13, 46]
const LAT = [34, 67.5]
const rad = Math.PI / 180

// Рівнопроміжна проєкція (прямокутна), довготу стискаємо на cos(50°)
const COS = Math.cos(50 * rad)
const maxX = (LON[1] - LON[0]) * COS
const maxY = LAT[1] - LAT[0]
const S = W / maxX
const H = Math.ceil(maxY * S)
const toPx = (lon, lat) => [(lon - LON[0]) * COS * S, (LAT[1] - lat) * S]

// 1. Растр країн
const SRC = new URL('./.cache/countries.geojson', import.meta.url)
if (!existsSync(SRC)) {
  mkdirSync(new URL('./.cache/', import.meta.url), { recursive: true })
  const url = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson'
  writeFileSync(SRC, Buffer.from(await (await globalThis.fetch(url)).arrayBuffer()))
}
const geo = JSON.parse(readFileSync(SRC, 'utf8'))
const country = new Int16Array(W * H).fill(-1)
const countryNames = []
for (const f of geo.features) {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []
  const cid = countryNames.push(f.properties.NAME) - 1
  for (const poly of polys) {
    const rings = poly.map((ring) => ring.map(([lo, la]) => toPx(lo, la)))
    const ys = rings.flat().map((p) => p[1])
    const xs = rings.flat().map((p) => p[0])
    if (Math.max(...ys) < 0 || Math.min(...ys) > H || Math.max(...xs) < 0 || Math.min(...xs) > W) continue
    const y0 = Math.max(0, Math.floor(Math.min(...ys)))
    const y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)))
    for (let y = y0; y <= y1; y++) {
      const cy = y + 0.5
      const xsCross = []
      for (const ring of rings) {
        for (let i = 0; i < ring.length - 1; i++) {
          const [ax, ay] = ring[i]
          const [bx, by] = ring[i + 1]
          if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xsCross.push(ax + ((cy - ay) / (by - ay)) * (bx - ax))
        }
      }
      xsCross.sort((a, b) => a - b)
      for (let i = 0; i + 1 < xsCross.length; i += 2) {
        const xa = Math.max(0, Math.ceil(xsCross[i] - 0.5))
        const xb = Math.min(W - 1, Math.floor(xsCross[i + 1] - 0.5))
        for (let x = xa; x <= xb; x++) country[y * W + x] = cid
      }
    }
  }
}
// Закриваємо вузькі щілини між країнами (по 1 пікселю)
for (let pass = 0; pass < 2; pass++) {
  const snap = country.slice()
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x
      if (snap[i] !== -1) continue
      if (snap[i - 1] !== -1 && snap[i + 1] !== -1) country[i] = snap[i - 1]
      else if (snap[i - W] !== -1 && snap[i + W] !== -1) country[i] = snap[i - W]
    }
}

// Допоміжне: зв'язні компоненти (4-зв'язність) за предикатом
function components(pred) {
  const comp = new Int32Array(W * H).fill(-1)
  let n = 0
  const stack = []
  for (let s = 0; s < W * H; s++) {
    if (comp[s] !== -1 || !pred(s)) continue
    comp[s] = n
    stack.push(s)
    while (stack.length) {
      const i = stack.pop()
      const x = i % W
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1]
      for (const j of nb) {
        if (j >= 0 && comp[j] === -1 && pred(j)) {
          comp[j] = n
          stack.push(j)
        }
      }
    }
    n++
  }
  return comp
}

const at = ([lon, lat]) => {
  const [x, y] = toPx(lon, lat)
  return [Math.round(x), Math.round(y)]
}
const warn = []
let isLand = (i) => country[i] >= 0
let landComp = components(isLand)

// 2. Опорні точки суходолу
const seeds = LAND.map(([id, name, lon, lat, sc, owner, unit, coast]) => {
  const [x, y] = at([lon, lat])
  const i = y * W + x
  if (x < 0 || y < 0 || x >= W || y >= H || !isLand(i)) {
    warn.push(`опорна точка ${id} не на суходолі (${lon}, ${lat})`)
    return null
  }
  return { id, name, x, y, sc: !!sc, owner, unit, coast, country: country[i], comp: landComp[i] }
}).filter(Boolean)

// Суходіл без опорних точок у своїй компоненті зникає (дрібні острови)
const compHasSeed = new Set(seeds.map((s) => s.comp))
const landLabel = new Int16Array(W * H).fill(-1)
const water = new Uint8Array(W * H)
for (let i = 0; i < W * H; i++) {
  if (country[i] === -2) continue
  if (country[i] === -1) {
    water[i] = 1
    continue
  }
  if (!compHasSeed.has(landComp[i])) {
    water[i] = 1
    continue
  }
  const cands = seeds.map((s, k) => [s, k]).filter(([s]) => s.comp === landComp[i])
  const same = cands.filter(([s]) => s.country === country[i])
  const pool = same.length ? same : cands
  const x = i % W
  const y = (i - x) / W
  let best = 0
  let bd = Infinity
  for (const [s, k] of pool) {
    const d = (s.x - x) ** 2 + (s.y - y) ** 2
    if (d < bd) {
      bd = d
      best = k
    }
  }
  landLabel[i] = best
}

// 3. Моря: найближча морська точка в межах тієї ж водної компоненти
const waterComp = components((i) => water[i] === 1)
const seas = SEA.map(([id, name, lon, lat]) => {
  const [x, y] = at([lon, lat])
  const i = y * W + x
  if (!water[i]) {
    warn.push(`морська точка ${id} не у воді (${lon}, ${lat})`)
    return null
  }
  return { id, name, x, y, comp: waterComp[i] }
}).filter(Boolean)
const label = new Int16Array(W * H).fill(-1)
const NL = seeds.length
for (let i = 0; i < W * H; i++) {
  if (!water[i]) {
    label[i] = landLabel[i]
    continue
  }
  const x = i % W
  const y = (i - x) / W
  let best = -1
  let bd = Infinity
  for (let k = 0; k < seas.length; k++) {
    const s = seas[k]
    if (s.comp !== waterComp[i]) continue
    const d = (s.x - x) ** 2 + (s.y - y) ** 2
    if (d < bd) {
      bd = d
      best = k
    }
  }
  if (best >= 0) label[i] = NL + best
}
// Вода без моря (озера, Каспій) стає частиною сусіднього суходолу
{
  let frontier = []
  for (let i = 0; i < W * H; i++) if (label[i] === -1 && country[i] !== -2) frontier.push(i)
  for (let guard = 0; guard < 400 && frontier.length; guard++) {
    const next = []
    const assign = []
    for (const i of frontier) {
      const x = i % W
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < W * (H - 1) ? i + W : -1]
      const l = nb.map((j) => (j >= 0 ? label[j] : -1)).find((v) => v >= 0 && v < NL)
      if (l !== undefined) assign.push([i, l])
      else next.push(i)
    }
    for (const [i, l] of assign) label[i] = l
    frontier = next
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
      const l = label[y * W + x]
      if (l < 0) continue
      const up = y === 0 ? -1 : label[(y - 1) * W + x]
      const right = x === W - 1 ? -1 : label[y * W + x + 1]
      const down = y === H - 1 ? -1 : label[(y + 1) * W + x]
      const left = x === 0 ? -1 : label[y * W + x - 1]
      if (up !== l) add(l, x, y, x + 1, y, up)
      if (right !== l) add(l, x + 1, y, x + 1, y + 1, right)
      if (down !== l) add(l, x + 1, y + 1, x, y + 1, down)
      if (left !== l) add(l, x, y + 1, x, y, left)
    }
}
const loopsRaw = edgesBy.map((m) => {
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
  loopsRaw[l]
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
    type: sea ? 'water' : coastal.has(l) ? 'coast' : 'land',
    supplyCenter: !sea && s.sc && !IMPASSABLE.includes(s.id),
    ...(!sea && s.owner && !IMPASSABLE.includes(s.id) ? { initialOwner: s.owner } : {}),
    ...(IMPASSABLE.includes(s.id) ? { impassable: true } : {})
  })
  geometry[s.id] = {
    path: pathD(l),
    label: [lf.x, lf.y],
    rot: lf.rot,
    tl: lf.tl,
    unit: [px, Math.round(py + Math.min(8, r * 0.3))],
    sc: [Math.round(px + Math.min(16, r * 0.7)), Math.round(py + Math.min(14, r * 0.6))],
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
