// Рендерить low-poly 3D моделі (three.js) у прозорі PNG-спрайти: армія, флот, місто на ТЦК.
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

  if (kind === 'army') {
    // польова гармата зі щитом і двома колесами
    for (const s of [-1, 1]) {
      const w = mesh(cyl(0.55, 0.55, 0.14, 14), dark, 0, 0.55, s * 0.75)
      w.rotation.x = Math.PI / 2
    }
    mesh(box(1.1, 0.35, 1.0), body, 0, 0.7, 0)
    mesh(box(0.15, 0.9, 1.5), body, 0.45, 1.15, 0) // щит
    const barrel = mesh(cyl(0.14, 0.2, 2.1, 10), dark, -0.55, 1.05, 0)
    barrel.rotation.z = Math.PI / 2 - 0.25
    mesh(box(1.6, 0.12, 0.2), body, -1.2, 0.35, 0) // станина
    mesh(cyl(0.18, 0.18, 0.35, 10), dark, 0.7, 0.4, 0.45) // снаряд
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
    // місто: ратуша з вежею, будинки, дахи
    const house = (x, z, w, d, h, rot = 0) => {
      const hg2 = new T.Group()
      const a = new T.Mesh(box(w, h, d), wall); a.position.y = h / 2
      const rf = new T.Mesh(new T.ConeGeometry(Math.max(w, d) * 0.78, h * 0.55, 4), roof); rf.position.y = h + h * 0.27; rf.rotation.y = Math.PI / 4
      rf.scale.set(w > d ? 1 : w / d, 1, w > d ? d / w : 1)
      hg2.add(a, rf); hg2.position.set(x, 0, z); hg2.rotation.y = rot; g.add(hg2)
    }
    mesh(box(4.2, 0.2, 3.6), new T.MeshStandardMaterial({ color: 0x8f8668, flatShading: true }), 0, 0.1, 0)
    g.children[0].position.y = 0.1
    house(-1.3, 0.9, 1.1, 1.0, 1.0)
    house(1.3, 0.9, 1.1, 1.0, 0.9)
    house(1.4, -0.9, 1.0, 1.1, 1.2)
    house(-1.5, -0.8, 0.9, 1.0, 0.8)
    // ратуша з вежею
    mesh(box(1.5, 1.4, 1.2), wall, 0, 0.9, -0.1)
    mesh(box(0.7, 2.1, 0.7), wall, 0, 1.75, -0.1)
    const spire = mesh(new T.ConeGeometry(0.62, 1.1, 4), roof, 0, 3.35, -0.1); spire.rotation.y = Math.PI / 4
    mesh(new T.CylinderGeometry(0.2, 0.2, 0.08, 16), dark, 0.0, 2.2, 0.27).rotation.x = Math.PI / 2 // годинник
    g.scale.setScalar(0.85)
    g.rotation.y = -0.6
  }
  sc.add(g)
  // ізометрична ортографічна камера; кадр підганяємо під габарити моделі
  const box3 = new T.Box3().setFromObject(g)
  const c = box3.getCenter(new T.Vector3())
  const s = box3.getSize(new T.Vector3())
  const half = Math.max(s.x, s.z, s.y * 1.1) * 0.62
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
for (const kind of ['army', 'fleet', 'city']) {
  const url = await page.evaluate(`(${scene.toString()})('${kind}', ${SIZE})`)
  writeFileSync(join(out, `${kind}.png`), Buffer.from(url.split(',')[1], 'base64'))
  console.log('ok', kind)
}
await browser.close()
server.close()
