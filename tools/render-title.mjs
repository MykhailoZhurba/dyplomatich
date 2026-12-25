// Рендерить титульну сцену меню (three.js): мапа гри на дубовому столі, загони, дредноути, циркуль, лист із сургучною печаткою.
// Мапа береться з компонента MapView, тож титул завжди збігається з грою.
// Запуск: node tools/render-title.mjs [ширина=2560] [проб=40] [вихідний.webp]   (потрібні devDependency three, vite і Chromium Playwright)
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import react from '@vitejs/plugin-react'
import { createServer as createVite } from 'vite'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const threeDir = join(root, 'node_modules/three/build')
const WIDTH = Number(process.argv[2] ?? 2560)
const HEIGHT = Math.round((WIDTH * 9) / 16)
const SAMPLES = Number(process.argv[3] ?? 40)
const OUT = process.argv[4] ?? join(root, 'src/renderer/assets/title.webp')
const TEXTURE_SCALE = 2.4

const map = JSON.parse(readFileSync(join(root, 'maps/europe/map.json'), 'utf8'))
const view = JSON.parse(readFileSync(join(root, 'maps/europe/view.json'), 'utf8'))

/** Знімок мапи без юнітів: сторінка з одним MapView */
async function mapTexture(browser) {
  const page = '/__title-map.html'
  const vite = await createVite({
    configFile: false, root: join(root, 'src/renderer'), logLevel: 'error', server: { port: 0, host: '127.0.0.1', fs: { allow: [root] } },
    plugins: [react(), {
      name: 'title-map',
      configureServer: (s) => void s.middlewares.use(page, async (req, res) => {
        const html = `<!doctype html><body style="margin:0"><div id="root"></div><script type="module">
          import { createElement } from 'react'
          import { createRoot } from 'react-dom/client'
          import '@fontsource/forum/latin-400.css'
          import '@fontsource/forum/cyrillic-400.css'
          import { createGame } from '/@fs${root}/src/core/index.ts'
          import { MapView } from '/MapView.tsx'
          import { MAPS } from '/mapData.ts'
          const { map, view } = MAPS.europe
          createRoot(document.getElementById('root')).render(createElement(MapView, { map, view, state: { ...createGame(map), units: [] } }))
        </script></body>`
        res.setHeader('content-type', 'text/html').end(await s.transformIndexHtml(page, html))
      })
    }]
  })
  await vite.listen()
  const tab = await browser.newPage({ viewport: { width: view.width, height: view.height }, deviceScaleFactor: TEXTURE_SCALE })
  await tab.goto(`http://127.0.0.1:${vite.httpServer.address().port}${page}`)
  await tab.addStyleTag({ content: '.map-zoom{display:none} svg{display:block;width:100vw;height:100vh}' })
  await tab.waitForSelector('svg text')
  await tab.evaluate(() => document.fonts.ready)
  await tab.waitForTimeout(400)
  const png = await tab.screenshot()
  await tab.close()
  await vite.close()
  return png
}

/** Код у браузері: будує сцену, усереднює проби (глибина різкості, м'які тіні) і повертає webp */
async function scene({ W, H, samples, squads, fleets, mapW, mapH }) {
  const T = window.THREE
  const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  r.setSize(W, H)
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFShadowMap
  r.toneMapping = T.ACESFilmicToneMapping
  r.toneMappingExposure = 1.12
  const sc = new T.Scene()
  sc.background = new T.Color(0x0a0705)
  sc.fog = new T.Fog(0x0a0705, 15, 30)

  const seeded = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647) })()
  // ---------- матеріали й текстури ----------
  const noise = (() => {
    const g = Array.from({ length: 65536 }, () => seeded())
    const at = (x, y) => g[((y & 255) << 8) | (x & 255)]
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
      return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v
    }
  })()
  const canvasTexture = (w, h, paint, srgb = true) => {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const x = c.getContext('2d')
    const img = x.createImageData(w, h)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [a, b, d] = paint(i, j)
      const k = (j * w + i) * 4
      img.data[k] = a; img.data[k + 1] = b; img.data[k + 2] = d; img.data[k + 3] = 255
    }
    x.putImageData(img, 0, 0)
    const t = new T.CanvasTexture(c)
    t.anisotropy = 16
    if (srgb) t.colorSpace = T.SRGBColorSpace
    t.wrapS = t.wrapT = T.RepeatWrapping
    return t
  }
  const grain = (i, j) => {
    const plank = Math.floor(j / 256)
    const x = i / 1024 * 6 + plank * 31, y = (j % 256) / 256
    const warp = noise(x * 0.7, y * 3 + plank * 9) * 5
    const ring = Math.abs(Math.sin((y * 9 + warp) * 2.1))
    const fine = noise(x * 5, j * 0.55) * 0.6 + noise(x * 22, j * 1.3) * 0.4
    const gap = j % 256 < 3 ? 0.18 : 1
    return { v: (0.45 + 0.28 * ring + 0.35 * fine) * (0.85 + 0.25 * noise(plank * 7.3, 3)), gap }
  }
  const wood = canvasTexture(2048, 1024, (i, j) => { const { v, gap } = grain(i, j); return [104 * v * gap, 62 * v * gap, 34 * v * gap] })
  const woodRough = canvasTexture(1024, 512, (i, j) => { const { v } = grain(i * 2, j * 2); const k = 235 - v * 95; return [k, k, k] }, false)

  // Відбиття: темна кімната з теплим вікном лампи
  const room = new T.Scene()
  room.background = new T.Color(0x120d08)
  const panel = (color, intensity, w, h, p) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(intensity), side: T.DoubleSide }))
    m.position.set(...p); m.lookAt(0, 0, 0); room.add(m)
  }
  panel(0xffd9a0, 9, 5, 4, [7, 8, -5])
  panel(0x8fb0c8, 1.6, 4, 6, [-9, 5, 3])
  panel(0xffc890, 1.2, 12, 1.5, [0, 6, 9])
  sc.environment = new T.PMREMGenerator(r).fromScene(room, 0.03).texture
  sc.environmentIntensity = 0.5

  const std = (color, roughness = 0.7, metalness = 0, more = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more })
  const brass = std(0xf0c268, 0.36, 0.85, { envMapIntensity: 4 })
  const steel = std(0xc4c4c0, 0.3, 1, { envMapIntensity: 2.6 })

  // ---------- світло ----------
  const lamp = new T.SpotLight(0xffd3a0, 900, 60, 0.62, 0.85, 2)
  lamp.position.set(8.5, 13, -5)
  lamp.target.position.set(-1.6, 0, 1.0)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(2048, 2048)
  lamp.shadow.bias = -0.0004
  lamp.shadow.normalBias = 0.02
  lamp.shadow.camera.near = 4
  lamp.shadow.camera.far = 32
  const rim = new T.DirectionalLight(0x9ab8d0, 0.34)
  rim.position.set(-8, 6, 4)
  sc.add(lamp, lamp.target, rim, new T.AmbientLight(0xffe7c8, 0.16))

  const add = (geo, mat, parent = sc, p = [0, 0, 0], rot = [0, 0, 0]) => {
    const m = new T.Mesh(geo, mat)
    m.position.set(...p); m.rotation.set(...rot)
    m.castShadow = m.receiveShadow = true
    parent.add(m)
    return m
  }

  // ---------- стіл і мапа ----------
  wood.repeat.set(1.6, 2.6); woodRough.repeat.set(1.6, 2.6)
  const table = add(new T.PlaneGeometry(60, 48), new T.MeshStandardMaterial({ map: wood, roughnessMap: woodRough, roughness: 0.9, bumpMap: woodRough, bumpScale: 0.6 }), sc, [0, -0.04, 0], [-Math.PI / 2, 0, 0])
  table.castShadow = false
  const MW = mapW / 100, MH = mapH / 100
  /** Висота паперу: згини складеної мапи й трохи піднятий кут */
  const crease = (t, n) => { const k = (t * n) % 1; return Math.min(k, 1 - k) * 2 }
  const paperY = (x, z) => {
    const u = x / MW + 0.5, v = z / MH + 0.5
    const fold = 0.075 * (1 - Math.pow(1 - crease(u, 4), 3)) * (Math.floor(u * 4) % 2 ? 1 : 0.55) + 0.05 * (1 - Math.pow(1 - crease(v, 3), 3))
    const curl = Math.max(0, 0.12 - Math.hypot(u, 1 - v)) * 6
    return 0.012 + fold + curl * curl * 1.5
  }
  const sheet = new T.PlaneGeometry(MW + 0.5, MH + 0.5, 240, 180)
  sheet.rotateX(-Math.PI / 2)
  const pos = sheet.attributes.position
  for (let i = 0; i < pos.count; i++) pos.setY(i, paperY(Math.max(-MW / 2, Math.min(MW / 2, pos.getX(i))), Math.max(-MH / 2, Math.min(MH / 2, pos.getZ(i)))))
  sheet.computeVertexNormals()
  const img = await new Promise((ok) => new T.TextureLoader().load('/map.png', ok))
  const c = document.createElement('canvas')
  const m = 0.25 / (MW + 0.5)
  c.width = 4096; c.height = Math.round(4096 * (MH + 0.5) / (MW + 0.5))
  const cx = c.getContext('2d')
  cx.fillStyle = '#e4d6ae'; cx.fillRect(0, 0, c.width, c.height)
  cx.drawImage(img.image, c.width * m, c.width * m, c.width * (1 - 2 * m), c.height - 2 * c.width * m)
  const stain = cx.createRadialGradient(c.width / 2, c.height / 2, c.width * 0.3, c.width / 2, c.height / 2, c.width * 0.66)
  stain.addColorStop(0, 'rgba(90,60,20,0)'); stain.addColorStop(1, 'rgba(90,60,20,0.32)')
  cx.fillStyle = stain; cx.fillRect(0, 0, c.width, c.height)
  const mapTex = new T.CanvasTexture(c)
  mapTex.colorSpace = T.SRGBColorSpace; mapTex.anisotropy = 16
  add(sheet, new T.MeshStandardMaterial({ map: mapTex, roughness: 0.86, side: T.DoubleSide, envMapIntensity: 0.5 }))

  // ---------- фігури ----------
  const at = ([px, py]) => { const x = px / 100 - MW / 2, z = py / 100 - MH / 2; return [x, paperY(x, z), z] }
  const cyl = (rt, rb, h, n = 20) => new T.CylinderGeometry(rt, rb, h, n)
  const box = (w, h, d) => new T.BoxGeometry(w, h, d)
  const soldier = (parent, coat, p, turn) => {
    const g = new T.Group()
    const dark = std(0x2a2723, 0.55)
    add(cyl(0.42, 0.46, 0.1, 24), std(0x3a3028, 0.6), g, [0, 0.05, 0])
    for (const x of [-0.14, 0.14]) add(box(0.2, 0.55, 0.24), std(0x4a443c, 0.7), g, [x, 0.36, 0])
    add(cyl(0.27, 0.38, 0.86, 16), coat, g, [0, 1.0, 0])
    add(cyl(0.3, 0.3, 0.08, 16), dark, g, [0, 0.9, 0])
    for (const x of [-0.34, 0.34]) add(new T.CapsuleGeometry(0.085, 0.46, 4, 10), coat, g, [x, 1.08, 0.06], [0.15, 0, x > 0 ? 0.12 : -0.12])
    add(box(0.34, 0.4, 0.16), std(0x6a5334, 0.8), g, [0, 1.12, -0.3])
    add(new T.SphereGeometry(0.2, 18, 14), std(0xd3a27c, 0.6), g, [0, 1.62, 0])
    add(new T.SphereGeometry(0.245, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), coat, g, [0, 1.66, 0])
    add(cyl(0.29, 0.31, 0.04, 20), dark, g, [0, 1.66, 0.02])
    add(cyl(0.032, 0.032, 1.5, 8), std(0x6b4522, 0.6), g, [0.42, 1.12, 0.16], [0.1, 0, -0.1])
    add(cyl(0.012, 0.018, 0.5, 6), steel, g, [0.49, 2.05, 0.25], [0.1, 0, -0.1])
    g.position.set(...p); g.rotation.y = turn; g.scale.setScalar(0.38)
    parent.add(g)
  }
  for (const s of squads) {
    const [x, , z] = at(s.at)
    const coat = std(s.color, 0.5)
    const f = s.turn
    for (const [a, b] of [[0, 0.62], [-0.34, 0.05], [0.34, 0.05], [-0.68, -0.52], [0, -0.52], [0.68, -0.52]]) {
      const sx = x + (a * Math.cos(f) + b * Math.sin(f)) * 0.58, sz = z + (-a * Math.sin(f) + b * Math.cos(f)) * 0.58
      soldier(sc, coat, [sx, paperY(sx, sz), sz], f + (seeded() - 0.5) * 0.25)
    }
  }
  const dreadnought = (color, p, turn) => {
    const g = new T.Group()
    const paint = std(color, 0.42, 0.15), deck = std(0x7a5a34, 0.7), dark = std(0x24221f, 0.5)
    const s = new T.Shape()
    s.moveTo(-2.3, 0); s.quadraticCurveTo(-2.45, 0.42, -1.9, 0.46); s.lineTo(1.0, 0.46); s.quadraticCurveTo(2.0, 0.42, 2.75, 0)
    s.quadraticCurveTo(2.0, -0.42, 1.0, -0.46); s.lineTo(-1.9, -0.46); s.quadraticCurveTo(-2.45, -0.42, -2.3, 0)
    const hull = new T.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 })
    hull.rotateX(-Math.PI / 2)
    add(hull, paint, g, [0, 0.06, 0])
    const top = new T.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false })
    top.rotateX(-Math.PI / 2); top.scale(0.97, 1, 0.92)
    add(top, deck, g, [0, 0.61, 0])
    add(box(1.7, 0.3, 0.5), paint, g, [-0.1, 0.78, 0])
    add(box(0.6, 0.42, 0.42), paint, g, [0.5, 1.08, 0])
    for (const x of [-0.55, 0.0]) { add(cyl(0.15, 0.17, 0.95, 18), paint, g, [x, 1.3, 0]); add(cyl(0.16, 0.16, 0.14, 18), dark, g, [x, 1.78, 0]) }
    add(cyl(0.022, 0.035, 1.7, 8), dark, g, [0.55, 1.9, 0]); add(cyl(0.02, 0.03, 1.3, 8), dark, g, [-1.0, 1.4, 0])
    add(box(0.05, 0.04, 0.6), dark, g, [0.55, 2.2, 0])
    for (const [x, d, y] of [[1.55, 1, 0.76], [-1.75, -1, 0.76], [1.05, 1, 0.94], [-1.25, -1, 0.94]]) {
      add(cyl(0.24, 0.27, 0.2, 20), paint, g, [x, y, 0])
      for (const z of [-0.08, 0.08]) add(cyl(0.028, 0.034, 0.72, 10), dark, g, [x + d * 0.5, y + 0.05, z], [0, 0, Math.PI / 2 - d * 0.08])
    }
    g.position.set(...p); g.rotation.y = turn; g.scale.setScalar(0.31)
    sc.add(g)
  }
  for (const f of fleets) dreadnought(f.color, at(f.at), f.turn)

  // ---------- латунний циркуль ----------
  {
    const g = new T.Group()
    const leg = (spread) => {
      const l = new T.Group()
      add(box(0.11, 1.7, 0.07), brass, l, [0, -0.85, 0]); add(cyl(0.03, 0.004, 1.0, 10), steel, l, [0, -2.2, 0])
      add(cyl(0.06, 0.05, 0.14, 14), brass, l, [0, -1.72, 0])
      l.rotation.z = spread; g.add(l)
    }
    leg(0.3); leg(-0.3)
    add(cyl(0.17, 0.17, 0.16, 28), brass, g, [0, 0, 0], [Math.PI / 2, 0, 0]); add(cyl(0.05, 0.06, 0.4, 16), brass, g, [0, 0.33, 0])
    g.position.set(-5.3, 0.2, 5.0); g.rotation.set(-Math.PI / 2 + 0.03, 0, 1.75); g.scale.setScalar(1.15)
    sc.add(g)
  }
  // ---------- лист із сургучною печаткою ----------
  {
    const g = new T.Group()
    const paper = std(0xe9dbb6, 0.85), under = std(0xd8c69a, 0.9)
    add(box(3.3, 0.025, 2.15), under, g, [0.25, 0.012, -0.2], [0, 0.16, 0])
    add(box(3.2, 0.03, 2.05), paper, g, [0, 0.045, 0])
    const flap = new T.Shape(); flap.moveTo(-1.6, 0); flap.lineTo(1.6, 0); flap.lineTo(0, 1.25)
    const fg = new T.ExtrudeGeometry(flap, { depth: 0.012, bevelEnabled: false }); fg.rotateX(Math.PI / 2)
    add(fg, std(0xefe2c0, 0.85), g, [0, 0.08, -1.02])
    const pts = [[0, 0], [0.4, 0], [0.43, 0.03], [0.42, 0.08], [0.36, 0.1], [0.3, 0.1], [0.28, 0.065], [0, 0.06]].map(([a, b]) => new T.Vector2(a, b))
    const wax = new T.LatheGeometry(pts, 64)
    const wp = wax.attributes.position
    for (let i = 0; i < wp.count; i++) {
      const x = wp.getX(i), z = wp.getZ(i), d = Math.hypot(x, z)
      if (d > 0.33) { const a = Math.atan2(z, x), k = 1 + 0.09 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7) + 0.03 * Math.sin(a * 11); wp.setX(i, x * k); wp.setZ(i, z * k) }
    }
    wax.computeVertexNormals()
    const red = new T.MeshPhysicalMaterial({ color: 0x8c1a12, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.45 })
    add(wax, red, g, [0, 0.085, 0.2])
    const star = new T.Shape()
    for (let i = 0; i < 10; i++) { const a = Math.PI / 5 * i - Math.PI / 2, q = i % 2 ? 0.085 : 0.2; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q) }
    const sg = new T.ExtrudeGeometry(star, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }); sg.rotateX(-Math.PI / 2)
    add(sg, red, g, [0, 0.145, 0.2])
    g.position.set(-0.75, 0.1, 6.3); g.rotation.y = 0.24; g.scale.setScalar(0.84)
    sc.add(g)
  }
  // ---------- олівець ----------
  {
    const g = new T.Group()
    add(cyl(0.085, 0.085, 3.2, 6), std(0x7e1f17, 0.35), g); add(cyl(0.004, 0.085, 0.36, 6), std(0xd8b483, 0.8), g, [0, 1.78, 0])
    add(cyl(0.004, 0.024, 0.1, 6), std(0x222222, 0.5), g, [0, 1.93, 0]); add(cyl(0.09, 0.09, 0.3, 14), brass, g, [0, -1.72, 0])
    const at0 = [-3.9, 0.2, 6.6]
    g.position.set(...at0); g.rotation.set(Math.PI / 2, 0, 1.15)
    sc.add(g)
  }

  // ---------- камера: усереднення проб дає глибину різкості й м'які тіні ----------
  const cam = new T.PerspectiveCamera(31, W / H, 0.1, 100)
  const eye = new T.Vector3(-7.3, 7.4, 15.0), look = new T.Vector3(-4.9, 0, 0.75), focus = 15.2
  const sum = new Float32Array(W * H * 3)
  const gl = r.getContext()
  const buf = new Uint8Array(W * H * 4)
  const dir = look.clone().sub(eye).normalize()
  const right = new T.Vector3().crossVectors(dir, new T.Vector3(0, 1, 0)).normalize()
  const up = new T.Vector3().crossVectors(right, dir)
  const target = eye.clone().addScaledVector(dir, focus)
  const lamp0 = lamp.position.clone()
  for (let s = 0; s < samples; s++) {
    const a = s * 2.399963, q = Math.sqrt((s + 0.5) / samples)
    cam.position.copy(eye).addScaledVector(right, Math.cos(a) * q * 0.105).addScaledVector(up, Math.sin(a) * q * 0.105)
    cam.lookAt(target)
    lamp.position.copy(lamp0).add(new T.Vector3(Math.cos(a * 1.7) * q * 0.75, 0, Math.sin(a * 1.7) * q * 0.75))
    r.render(sc, cam)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf)
    for (let i = 0, k = 0; i < buf.length; i += 4, k += 3) { sum[k] += buf[i]; sum[k + 1] += buf[i + 1]; sum[k + 2] += buf[i + 2] }
    await new Promise((ok) => setTimeout(ok))
  }
  const o = document.createElement('canvas')
  o.width = W; o.height = H
  const ox = o.getContext('2d')
  const outImg = ox.createImageData(W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = ((H - 1 - y) * W + x) * 3, i = (y * W + x) * 4
    for (let ch = 0; ch < 3; ch++) outImg.data[i + ch] = sum[k + ch] / samples + (seeded() - 0.5)
    outImg.data[i + 3] = 255
  }
  ox.putImageData(outImg, 0, 0)
  return o.toDataURL('image/webp', 0.86)
}

/** Колір держави, трохи освітлений: під теплою лампою чистий колір надто темний */
const color = (p) => `#${[1, 3, 5].map((i) => Math.round(parseInt(view.powers[p].color.slice(i, i + 2), 16) * 0.86 + 34).toString(16).padStart(2, '0')).join('')}`
const unitAt = (id) => view.geometry[id].unit
const squads = [['paris', 'FRA', 1.3], ['munich', 'GER', -1.9], ['berlin', 'GER', 1.9], ['vienna', 'AUH', 1.7], ['budapest', 'AUH', 2.2], ['warsaw', 'RUS', -1.2], ['moscow', 'RUS', -1.4], ['rome', 'ITA', 2.6], ['london', 'GBR', 1.0], ['ankara', 'OTT', -2.2]]
  .filter(([id]) => view.geometry[id]).map(([id, p, turn]) => ({ at: unitAt(id), color: color(p), turn }))
const fleets = [[[262, 770], 'FRA', 0.5], [[520, 560], 'GBR', -0.3], [[476, 1009], 'FRA', 0.15], [[795, 1170], 'ITA', 0.5], [[1272, 850], 'RUS', 2.9], [[205, 560], 'GBR', -0.6], [[865, 520], 'RUS', 2.6]]
  .map(([at, p, turn]) => ({ at, color: color(p), turn }))

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const png = await mapTexture(browser)
const server = createServer((req, res) => {
  if (req.url === '/') return void res.setHeader('content-type', 'text/html').end('<body><script type="module">import * as T from "/three.module.js"; window.THREE = T; window.ready = true</script></body>')
  if (req.url === '/map.png') return void res.setHeader('content-type', 'image/png').end(png)
  const name = (req.url ?? '').replace(/^\//, '')
  if (!/^three[\w.]*\.js$/.test(name)) return void res.writeHead(404).end()
  res.setHeader('content-type', 'text/javascript').end(readFileSync(join(threeDir, name)))
}).listen(0)
const page = await browser.newPage()
page.on('pageerror', (e) => console.error(e.message))
page.on('console', (m) => m.type() === 'error' && console.error(m.text()))
await page.goto(`http://127.0.0.1:${server.address().port}/`)
await page.waitForFunction('window.ready')
const args = { W: WIDTH, H: HEIGHT, samples: SAMPLES, squads, fleets, mapW: view.width, mapH: view.height }
const url = await page.evaluate(`(${scene.toString()})(${JSON.stringify(args)})`)
writeFileSync(OUT, Buffer.from(url.split(',')[1], 'base64'))
console.log('ok', OUT)
await browser.close()
server.close()
process.exit(0)
