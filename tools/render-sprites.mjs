// Рендерить low-poly 3D моделі (three.js) у прозорі PNG-спрайти: піхотинець, флот, місто на ТЦК.
// Запуск: node tools/render-sprites.mjs  (потрібні devDependency three і Chromium Playwright)
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
import { createServer } from 'node:http'
const threeDir = join(root, 'node_modules/three/build')
const out = join(root, 'src/renderer/assets')
mkdirSync(out, { recursive: true })
const SIZE = 192
const STYLES = ['british', 'french', 'german', 'gabled', 'baroque', 'mediterranean', 'ottoman', 'russian', 'nordic']

/** Код, що виконується в браузері: будує сцену й повертає PNG (base64) */
function scene(kind, size) {
  const T = window.THREE
  const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  r.setSize(size, size)
  r.setClearColor(0x000000, 0)
  const sc = new T.Scene()
  const light = new T.DirectionalLight(0xffffff, 2.2)
  light.position.set(-4, 7, 5)
  sc.add(light, new T.AmbientLight(0xffffff, 0.9))
  const body = new T.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7, flatShading: true }) // тонується кольором держави
  const dark = new T.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.6, flatShading: true })
  const roof = new T.MeshStandardMaterial({ color: 0xa8482f, roughness: 0.8, flatShading: true })
  const wall = new T.MeshStandardMaterial({ color: 0xf1e6c8, roughness: 0.9, flatShading: true })
  const g = new T.Group()
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m }
  const box = (w, h, d) => new T.BoxGeometry(w, h, d)
  const cyl = (rt, rb, h, n = 12) => new T.CylinderGeometry(rt, rb, h, n)

  if (kind === 'soldier') {
    // піхотинець 1914: шинель (тонується), каска, гвинтівка
    const skin = new T.MeshStandardMaterial({ color: 0xe0b48f, roughness: 0.8, flatShading: true })
    for (const x of [-0.16, 0.16]) mesh(box(0.22, 0.55, 0.26), new T.MeshStandardMaterial({ color: 0x6b6b6b, flatShading: true }), x, 0.28, 0) // ноги
    mesh(cyl(0.3, 0.36, 0.85, 8), body, 0, 0.95, 0) // шинель
    mesh(box(0.7, 0.1, 0.36), dark, 0, 0.78, 0) // ремінь
    for (const x of [-0.36, 0.36]) mesh(box(0.14, 0.6, 0.18), body, x, 1.0, 0.05) // руки
    mesh(new T.SphereGeometry(0.24, 10, 8), skin, 0, 1.62, 0) // голова
    const helm = mesh(new T.SphereGeometry(0.29, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 1.68, 0) // каска
    helm.scale.y = 0.9
    const wood = new T.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8, flatShading: true })
    const rifle = mesh(cyl(0.05, 0.05, 1.5, 6), wood, 0.5, 1.0, 0.1) // гвинтівка
    rifle.rotation.z = -0.12
    g.rotation.y = -0.5
  } else if (kind === 'fleet') {
    // дредноут: корпус із носом, надбудова, труби, башти
    const hull = new T.Shape()
    hull.moveTo(-2.2, 0); hull.lineTo(1.6, 0); hull.lineTo(2.5, 0.35); hull.lineTo(1.6, 0.7); hull.lineTo(-2.2, 0.7); hull.lineTo(-2.2, 0)
    const hg = new T.ExtrudeGeometry(hull, { depth: 0.9, bevelEnabled: false })
    hg.translate(0, 0, -0.45)
    const h = mesh(hg, body, 0, 0.1, 0)
    h.position.y = 0.1
    mesh(box(4.6, 0.12, 0.96), dark, 0.15, 0.85, 0) // палуба
    mesh(box(1.2, 0.55, 0.6), body, -0.2, 1.2, 0)
    for (const x of [-0.7, 0.4]) mesh(cyl(0.2, 0.22, 0.9, 10), dark, x, 1.65, 0)
    mesh(cyl(0.05, 0.05, 1.4, 6), dark, 0.9, 1.7, 0) // щогла
    for (const x of [-1.7, 1.45]) {
      mesh(cyl(0.34, 0.38, 0.28, 12), body, x, 1.0, 0)
      for (const z of [-0.12, 0.12]) { const b = mesh(cyl(0.05, 0.05, 1.0, 8), dark, x + (x > 0 ? 0.7 : -0.7), 1.1, z); b.rotation.z = Math.PI / 2 }
    }
    g.rotation.y = 0.5
  } else {
    // місто: архітектура за регіоном (kind = city-<style>)
    const style = kind.slice(5)
    const M = (color, rough = 0.85) => new T.MeshStandardMaterial({ color, roughness: rough, flatShading: true })
    const P = {
      british: { ground: 0x7d8a6a, wall: 0xa4523a, roof: 0x4a4f58 },
      french: { ground: 0x9a9680, wall: 0xe8dcc0, roof: 0x5d6f86 },
      german: { ground: 0x8a8d62, wall: 0xf0e4c4, roof: 0xa8482f },
      gabled: { ground: 0x6f8aa0, wall: 0xa85a40, roof: 0x7a3a2a },
      baroque: { ground: 0x9a9680, wall: 0xf2dc8c, roof: 0xb4533a },
      mediterranean: { ground: 0xb8a77a, wall: 0xf0dcb0, roof: 0xc9663a },
      ottoman: { ground: 0xb8a77a, wall: 0xf6f1e6, roof: 0xe7e2d6 },
      russian: { ground: 0x8aa078, wall: 0xb88a5a, roof: 0x5b3a22 },
      nordic: { ground: 0x6f8a62, wall: 0xb5483a, roof: 0x2f2f33 }
    }[style]
    const gold = M(0xe3b341, 0.4)
    const wallM = M(P.wall)
    const roofM = M(P.roof)
    const beam = M(0x4a3524)
    const base = mesh(box(4.4, 0.2, 3.8), M(P.ground), 0, 0.1, 0)
    base.name = 'base'
    // дах-піраміда, що відповідає розмірам стін
    const pyramid = (x, z, w, d, y, h, mat = roofM) => {
      const m = new T.Mesh(new T.ConeGeometry(Math.max(w, d) * 0.74, h, 4), mat)
      m.rotation.y = Math.PI / 4
      m.scale.set(w >= d ? 1 : w / d, 1, w >= d ? d / w : 1)
      m.position.set(x, y + h / 2, z)
      g.add(m)
      return m
    }
    const house = (x, z, w, d, h, o = {}) => {
      mesh(box(w, h, d), o.wall ?? wallM, x, 0.2 + h / 2, z)
      if (o.flat) mesh(box(w + 0.1, 0.1, d + 0.1), o.roof ?? roofM, x, 0.2 + h + 0.05, z)
      else pyramid(x, z, w, d, 0.2 + h, o.rh ?? h * 0.6, o.roof ?? roofM)
      if (o.chimney) mesh(box(0.14, 0.4, 0.14), dark, x + w * 0.25, 0.2 + h + 0.35, z)
      if (o.timber) {
        for (const dx of [-w / 2, w / 2]) mesh(box(0.06, h, d + 0.04), beam, x + dx, 0.2 + h / 2, z)
        mesh(box(w + 0.04, 0.06, d + 0.04), beam, x, 0.2 + h * 0.55, z)
      }
    }
    const onion = (x, y, z, r, mat) => {
      const pts = [[0, 0], [r * 0.7, 0.05 * r], [r, 0.5 * r], [r * 0.75, 1.0 * r], [r * 0.25, 1.5 * r], [0.02, 2.1 * r]].map(([a, b]) => new T.Vector2(a, b))
      const m = new T.Mesh(new T.LatheGeometry(pts, 10), mat)
      m.position.set(x, y, z)
      g.add(m)
    }
    const dome = (x, y, z, r, mat) => {
      const m = new T.Mesh(new T.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat)
      m.position.set(x, y, z)
      g.add(m)
    }
    const tower = (x, z, w, h, cap, capH, y0 = 0.2) => {
      mesh(box(w, h, w), wallM, x, y0 + h / 2, z)
      if (cap === 'pyramid') pyramid(x, z, w, w, y0 + h, capH)
      else if (cap === 'gold') pyramid(x, z, w, w, y0 + h, capH, gold)
    }
    if (style === 'british') {
      house(-1.3, 0.9, 1.1, 1.0, 0.9, { chimney: true })
      house(1.3, 0.9, 1.2, 1.0, 1.0, { chimney: true })
      house(1.5, -0.9, 1.0, 1.1, 0.9, { chimney: true })
      house(-1.5, -0.8, 0.9, 1.0, 0.8, { chimney: true })
      mesh(box(1.5, 1.0, 1.0), wallM, 0, 0.7, -0.1)
      tower(0, -0.1, 0.75, 2.6, 'gold', 0.9, 1.2)
      mesh(cyl(0.26, 0.26, 0.08, 16), M(0xf4f1e6), 0, 3.0, 0.4).rotation.x = Math.PI / 2 // годинник
    } else if (style === 'french') {
      for (const [x, z] of [[-1.4, 0.9], [1.4, 0.9], [1.5, -0.9], [-1.5, -0.8]]) house(x, z, 1.0, 0.9, 0.9, { rh: 0.5 })
      mesh(box(1.9, 1.0, 1.1), wallM, 0, 0.7, -0.1) // неф
      tower(-0.6, -0.1, 0.6, 2.0, 'flat', 0, 0.2)
      tower(0.6, -0.1, 0.6, 2.0, 'flat', 0, 0.2)
      for (const x of [-0.6, 0.6]) mesh(box(0.7, 0.12, 0.7), wallM, x, 2.26, -0.1)
      pyramid(0, -0.1, 0.5, 0.5, 1.2, 1.1) // шпиль над перетином
    } else if (style === 'german') {
      for (const [x, z, w, d, h] of [[-1.3, 0.9, 1.1, 1.0, 0.9], [1.3, 0.9, 1.1, 1.0, 1.0], [1.4, -0.9, 1.0, 1.1, 1.1], [-1.5, -0.8, 0.9, 1.0, 0.8]]) house(x, z, w, d, h, { timber: true, rh: h * 0.9 })
      mesh(box(1.2, 1.0, 1.0), wallM, 0, 0.7, -0.1)
      pyramid(0, -0.1, 1.2, 1.0, 1.2, 0.8)
      tower(0.0, -0.1, 0.55, 1.2, 'pyramid', 1.6, 1.9)
    } else if (style === 'gabled') {
      mesh(box(4.4, 0.02, 0.9), M(0x4a7fb5, 0.3), 0, 0.22, 0.2) // канал
      for (let i = 0; i < 5; i++) {
        const h = 1.0 + (i % 3) * 0.35
        house(-1.7 + i * 0.85, -0.9, 0.72, 0.9, h, { flat: true, roof: M(0x6a3626) })
        mesh(box(0.5, 0.25, 0.8), wallM, -1.7 + i * 0.85, 0.2 + h + 0.22, -0.9) // східчастий фронтон
        mesh(box(0.28, 0.25, 0.8), wallM, -1.7 + i * 0.85, 0.2 + h + 0.46, -0.9)
        house(-1.7 + i * 0.85, 1.25, 0.72, 0.8, 0.8 + ((i + 1) % 3) * 0.3, { flat: true, roof: M(0x6a3626) })
      }
      tower(1.7, 0.2, 0.5, 1.8, 'pyramid', 0.9, 0.2)
    } else if (style === 'baroque') {
      for (const [x, z] of [[-1.5, 0.9], [1.5, 0.9], [1.5, -1.0], [-1.5, -0.9]]) house(x, z, 1.0, 0.9, 0.9, { rh: 0.5 })
      mesh(box(1.8, 1.0, 1.4), wallM, 0, 0.7, -0.1)
      mesh(cyl(0.5, 0.5, 0.5, 14), wallM, 0, 1.45, -0.1)
      dome(0, 1.7, -0.1, 0.62, M(0x4a9a7a, 0.4))
      mesh(cyl(0.07, 0.07, 0.4, 6), gold, 0, 2.5, -0.1)
      for (const x of [-0.85, 0.85]) { tower(x, 0.5, 0.4, 1.3, 'pyramid', 0.5); dome(x, 1.5, 0.5, 0.22, M(0x4a9a7a, 0.4)) }
    } else if (style === 'mediterranean') {
      for (const [x, z, w, d, h] of [[-1.4, 0.9, 1.1, 0.9, 0.7], [0.4, 1.2, 1.0, 0.8, 0.6], [1.5, 0.7, 0.9, 1.0, 0.8], [-1.5, -0.9, 1.0, 0.9, 0.7], [1.5, -1.0, 0.9, 0.9, 0.6]]) house(x, z, w, d, h, { rh: 0.3 })
      mesh(box(1.3, 0.9, 1.1), wallM, -0.2, 0.65, -0.3)
      dome(-0.2, 1.1, -0.3, 0.55, M(0xc9663a, 0.6))
      tower(1.0, -0.2, 0.45, 2.1, 'pyramid', 0.6) // кампаніла
      mesh(box(0.2, 0.3, 0.5), dark, 1.0, 2.1, -0.2 + 0.0)
    } else if (style === 'ottoman') {
      for (const [x, z, w, d, h] of [[-1.5, 0.9, 1.0, 0.9, 0.7], [1.5, 0.9, 1.0, 0.9, 0.8], [1.5, -1.0, 0.9, 0.9, 0.7], [-1.5, -0.9, 1.0, 0.9, 0.6]]) house(x, z, w, d, h, { flat: true })
      mesh(box(1.6, 0.9, 1.4), wallM, 0, 0.65, -0.1)
      dome(0, 1.1, -0.1, 0.85, M(0x9fb4c4, 0.5))
      for (const [x, z] of [[-0.9, 0.5], [0.9, 0.5]]) dome(x, 1.1, z, 0.28, M(0x9fb4c4, 0.5))
      for (const x of [-1.25, 1.25]) {
        mesh(cyl(0.1, 0.12, 2.3, 8), wallM, x, 1.35, -0.7)
        mesh(cyl(0.2, 0.2, 0.08, 8), wallM, x, 2.0, -0.7)
        const c = mesh(new T.ConeGeometry(0.14, 0.5, 8), M(0x9fb4c4, 0.5), x, 2.75, -0.7)
        c.name = 'cap'
      }
    } else if (style === 'russian') {
      for (const [x, z, w, d, h] of [[-1.5, 0.9, 1.0, 0.8, 0.7], [1.5, 0.9, 1.0, 0.8, 0.7], [1.5, -1.0, 0.9, 0.9, 0.7], [-1.5, -0.9, 0.9, 0.9, 0.6]]) house(x, z, w, d, h, { rh: 0.5 })
      mesh(box(1.4, 1.0, 1.2), M(0xf4efe4), 0, 0.7, -0.1)
      pyramid(0, -0.1, 1.4, 1.2, 1.2, 0.5, M(0x3d8a5a))
      mesh(cyl(0.3, 0.3, 0.5, 10), M(0xf4efe4), 0, 1.95, -0.1)
      onion(0, 2.2, -0.1, 0.34, gold)
      for (const [x, z, c] of [[-0.55, 0.3, 0x2f6fb5], [0.55, 0.3, 0xc0392b], [-0.55, -0.5, 0x3d8a5a], [0.55, -0.5, 0x2f6fb5]]) {
        mesh(cyl(0.16, 0.16, 0.4, 8), M(0xf4efe4), x, 1.6, z)
        onion(x, 1.8, z, 0.2, M(c, 0.4))
      }
    } else {
      // nordic
      const white = M(0xf4efe4)
      for (const [x, z, w, d, h] of [[-1.4, 0.9, 1.0, 0.8, 0.7], [0.2, 1.2, 0.9, 0.8, 0.6], [1.5, 0.8, 1.0, 0.9, 0.8], [-1.5, -0.9, 0.9, 0.9, 0.7], [1.2, -1.1, 0.9, 0.8, 0.6]]) {
        house(x, z, w, d, h, { rh: 0.55 })
        mesh(box(w + 0.02, 0.06, d + 0.02), white, x, 0.2 + h - 0.03, z)
      }
      mesh(box(1.2, 0.9, 1.0), white, -0.1, 0.65, -0.3)
      pyramid(-0.1, -0.3, 1.2, 1.0, 1.1, 0.6, M(0x2f2f33))
      tower(-0.1, -0.3, 0.5, 1.6, 'pyramid', 1.2, 1.1)
    }
    g.scale.setScalar(0.85)
    g.rotation.y = -0.6
  }
  sc.add(g)
  // ізометрична ортографічна камера; кадр підганяємо під габарити моделі
  const box3 = new T.Box3().setFromObject(g)
  const c = box3.getCenter(new T.Vector3())
  const s = box3.getSize(new T.Vector3())
  const half = Math.max(s.x, s.z, s.y * 1.1) * (kind === 'soldier' ? 0.5 : 0.62)
  const cam = new T.OrthographicCamera(-half, half, half, -half, 0.1, 100)
  cam.position.set(c.x + 10, c.y + 9, c.z + 10)
  cam.lookAt(c)
  r.render(sc, cam)
  return r.domElement.toDataURL('image/png')
}

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
// three.js віддаємо як ES-модулі з локального сервера: file:// не дозволяє імпорт модулів
const server = createServer((req, res) => {
  if (req.url === '/') return void res.setHeader('content-type', 'text/html').end('<body><script type="module">import * as T from "/three.module.js"; window.THREE = T; window.ready = true</script></body>')
  const name = (req.url ?? '').replace(/^\//, '')
  if (!/^three[\w.]*\.js$/.test(name)) return void res.writeHead(404).end()
  res.setHeader('content-type', 'text/javascript').end(readFileSync(join(threeDir, name)))
}).listen(0)
const page = await browser.newPage()
await page.goto(`http://127.0.0.1:${server.address().port}/`)
await page.waitForFunction('window.ready')
for (const kind of ['soldier', 'fleet', ...STYLES.map((x) => `city-${x}`)]) {
  const url = await page.evaluate(`(${scene.toString()})('${kind}', ${SIZE})`)
  writeFileSync(join(out, `${kind}.png`), Buffer.from(url.split(',')[1], 'base64'))
  console.log('ok', kind)
}
await browser.close()
server.close()
