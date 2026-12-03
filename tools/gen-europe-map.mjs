// Будує чернетку карти maps/europe/ з даних Natural Earth (суспільне надбання), поділ на провінції наш (tools/europe-seeds.mjs).
// Запуск: node tools/gen-europe-map.mjs  (сам завантажує Natural Earth 50m у tools/.cache, там він не комітиться)
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { URL } from 'node:url'
import console from 'node:console'
import { Buffer } from 'node:buffer'
import { POWERS, LAND, SEA, EXTRA_ARMY_EDGES } from './europe-seeds.mjs'

const W = 1700
const LON = [-13, 46]
const LAT = [29, 71]
const rad = Math.PI / 180

// Конічна конформна проєкція Ламберта
const P1 = 40 * rad
const P2 = 60 * rad
const N = Math.log(Math.cos(P1) / Math.cos(P2)) / Math.log(Math.tan(Math.PI / 4 + P2 / 2) / Math.tan(Math.PI / 4 + P1 / 2))
const F = (Math.cos(P1) * Math.tan(Math.PI / 4 + P1 / 2) ** N) / N
const rho = (lat) => F / Math.tan(Math.PI / 4 + (lat * rad) / 2) ** N
const RHO0 = rho(52)
const proj = (lon, lat) => {
  const r = rho(lat)
  const t = N * (lon - 15) * rad
  return [r * Math.sin(t), RHO0 - r * Math.cos(t)]
}
// Межі полотна за периметром прямокутника в градусах
const per = []
for (let i = 0; i <= 60; i++) {
  const lo = LON[0] + ((LON[1] - LON[0]) * i) / 60
  const la = LAT[0] + ((LAT[1] - LAT[0]) * i) / 60
  per.push(proj(lo, LAT[0]), proj(lo, LAT[1]), proj(LON[0], la), proj(LON[1], la))
}
const minX = Math.min(...per.map((p) => p[0]))
const maxX = Math.max(...per.map((p) => p[0]))
const minY = Math.min(...per.map((p) => p[1]))
const maxY = Math.max(...per.map((p) => p[1]))
const S = W / (maxX - minX)
const H = Math.ceil((maxY - minY) * S)
const toPx = (lon, lat) => {
  const [x, y] = proj(lon, lat)
  return [(x - minX) * S, (maxY - y) * S]
}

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

// Усе поза прямокутником у градусах (кути проєкції) вилучаємо з карти
const fromPx = (px, py) => {
  const x = px / S + minX
  const y = maxY - py / S
  const d = RHO0 - y
  const r = Math.sign(N) * Math.hypot(x, d)
  return [15 + Math.atan2(x, d) / N / rad, (2 * Math.atan((F / r) ** (1 / N)) - Math.PI / 2) / rad]
}
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const [lo, la] = fromPx(x + 0.5, y + 0.5)
    if (lo < LON[0] || lo > LON[1] || la < LAT[0] || la > LAT[1]) country[y * W + x] = -2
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
const seeds = LAND.map(([id, name, lon, lat, sc, owner, unit]) => {
  const [x, y] = at([lon, lat])
  const i = y * W + x
  if (x < 0 || y < 0 || x >= W || y >= H || !isLand(i)) {
    warn.push(`опорна точка ${id} не на суходолі (${lon}, ${lat})`)
    return null
  }
  return { id, name, x, y, sc: !!sc, owner, unit, country: country[i], comp: landComp[i] }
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
const isSea = (l) => l >= NL
const idOf = (l) => (isSea(l) ? seas[l - NL].id : seeds[l].id)
const area = new Int32Array(total)
for (let i = 0; i < W * H; i++) if (label[i] >= 0) area[label[i]]++
const coastal = new Set()
for (const [k, c] of counts) {
  const a = Math.floor(k / 1000)
  const b = k % 1000
  if (c >= 3 && isSea(a) !== isSea(b)) coastal.add(isSea(a) ? b : a)
}
const armyEdges = []
const fleetEdges = []
const seaNb = new Map()
for (const [k, c] of counts) {
  const a = Math.floor(k / 1000)
  const b = k % 1000
  if (!isSea(a) && !isSea(b) && c >= 4) armyEdges.push([idOf(a), idOf(b)])
  if (isSea(a) && isSea(b) && c >= 6) fleetEdges.push([idOf(a), idOf(b)])
  if (isSea(a) !== isSea(b) && c >= 3) {
    const [land, sea] = isSea(a) ? [b, a] : [a, b]
    fleetEdges.push([idOf(land), idOf(sea)])
    seaNb.set(land, [...(seaNb.get(land) ?? []), sea])
  }
}
for (const [k, c] of counts) {
  const a = Math.floor(k / 1000)
  const b = k % 1000
  if (isSea(a) || isSea(b) || c < 4) continue
  const sa = seaNb.get(a) ?? []
  const sb = seaNb.get(b) ?? []
  if (sa.some((s) => sb.includes(s))) fleetEdges.push([idOf(a), idOf(b)])
}
const idToLabel = new Map([...seeds.map((s, k) => [s.id, k]), ...seas.map((s, k) => [s.id, NL + k])])
for (const [a, b] of EXTRA_ARMY_EDGES) if (idToLabel.has(a) && idToLabel.has(b)) armyEdges.push([a, b])

// 6. Контури: ребра пікселів, у цикли, спрощення Дугласа-Пекера
function tracePaths() {
  const edges = Array.from({ length: total }, () => new Map())
  const add = (l, ax, ay, bx, by) => {
    const m = edges[l]
    const key = ay * (W + 1) + ax
    const arr = m.get(key)
    if (arr) arr.push([bx, by])
    else m.set(key, [[bx, by]])
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const l = label[y * W + x]
      if (l < 0) continue
      if (y === 0 || label[(y - 1) * W + x] !== l) add(l, x, y, x + 1, y)
      if (x === W - 1 || label[y * W + x + 1] !== l) add(l, x + 1, y, x + 1, y + 1)
      if (y === H - 1 || label[(y + 1) * W + x] !== l) add(l, x + 1, y + 1, x, y + 1)
      if (x === 0 || label[y * W + x - 1] !== l) add(l, x, y + 1, x, y)
    }
  const paths = []
  for (let l = 0; l < total; l++) {
    const m = edges[l]
    const loops = []
    for (const [key0] of m) {
      while (m.get(key0)?.length) {
        const x0 = key0 % (W + 1)
        const y0 = (key0 - x0) / (W + 1)
        const pts = [[x0, y0]]
        let [cx, cy] = [x0, y0]
        for (;;) {
          const k = cy * (W + 1) + cx
          const outs = m.get(k)
          if (!outs || !outs.length) break
          const nxt = outs.pop()
          cx = nxt[0]
          cy = nxt[1]
          if (cx === x0 && cy === y0) break
          pts.push([cx, cy])
        }
        loops.push(pts)
      }
    }
    paths.push(loops.map(simplifyLoop).filter((p) => p.length >= 3))
  }
  return paths
}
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
  // Ділимо цикл у двох найвіддаленіших точках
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
const loopsByLabel = tracePaths()
const pathD = (loops) => loops.map((p) => 'M' + p.map(([x, y]) => `${x} ${y}`).join('L') + 'Z').join('')

// 7. Точка в середині провінції (найдальша від краю)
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

// 8. Вихідні файли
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
  const [px, py, r] = innerPoint(l)
  provinces.push({
    id: s.id,
    name: s.name,
    type: sea ? 'water' : coastal.has(l) ? 'coast' : 'land',
    supplyCenter: !sea && s.sc,
    ...(!sea && s.owner ? { initialOwner: s.owner } : {})
  })
  geometry[s.id] = {
    path: pathD(loopsByLabel[l]),
    label: [px, Math.round(py - Math.min(14, r * 0.6))],
    unit: [px, Math.round(py + Math.min(8, r * 0.3))],
    sc: [Math.round(px + Math.min(16, r * 0.7)), Math.round(py + Math.min(14, r * 0.6))]
  }
  if (!sea && s.unit) startUnits.push({ owner: s.owner, type: s.unit, at: s.id })
}
const known = new Set(provinces.map((p) => p.id))
const uniq = (es) => {
  const seen = new Set()
  return es.filter(([a, b]) => known.has(a) && known.has(b) && !seen.has(a + '|' + b) && !seen.has(b + '|' + a) && seen.add(a + '|' + b))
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

const sc = provinces.filter((p) => p.supplyCenter).length
console.log(`карта ${W}x${H}: провінцій ${provinces.length} (суходіл ${seeds.length}, моря ${seas.length}), ЦС ${sc}, юнітів ${startUnits.length}`)
console.log(`ребра: армія ${map.armyEdges.length}, флот ${fleetFiltered.length}`)
const lonely = provinces.filter((p) => !map.armyEdges.some((e) => e.includes(p.id)) && !fleetFiltered.some((e) => e.includes(p.id)))
console.log('без сусідів:', lonely.map((p) => p.id).join(', ') || 'немає')
for (const w of warn) console.log('УВАГА:', w)
