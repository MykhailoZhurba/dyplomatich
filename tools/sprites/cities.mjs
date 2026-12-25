// Міста на ТЦК: у кожної держави свій стиль, у столиць і нейтральних міст власні пам'ятки.
// Пам'ятка стоїть позаду посередині, будинки по краях; спереду +z і +x.
import { Kit, T } from './kit.mjs'

const DARK = 0x3a3a3a
const GOLD = 0xe3b341
const WHITE = 0xf4efe4
const WATER = 0x4a83b0
const STONE = 0xdccfae
const TREE = 0x4f7a43

/** Типові місця будинків довкола пам'ятки: [x, z, ширина, глибина, висота] */
const CORNERS = [[-1.55, 1.05, 1.0, 0.85, 0.75], [0.1, 1.4, 1.0, 0.75, 0.6], [1.55, 1.0, 1.0, 0.9, 0.8], [1.65, -0.75, 0.85, 1.0, 0.85], [-1.7, -0.7, 0.8, 1.0, 0.8]]
const SIDES = CORNERS.filter((_, i) => i !== 1)

function plate(k, color) { k.box(4.6, 0.2, 4, color, 0, 0, 0) }

function houses(k, list, { wall, roof, rh = 0.45, shape = 'gable', chimney, timber }) {
  list.forEach(([x, z, w, d, h], i) => {
    const wallColor = Array.isArray(wall) ? wall[i % wall.length] : wall
    k.box(w, h, d, wallColor, x, 0.1 + h / 2, z)
    const y = 0.1 + h
    if (shape === 'flat') k.box(w + 0.1, 0.09, d + 0.1, roof, x, y + 0.04, z)
    else if (shape === 'hip') k.hip(w, d, rh, roof, x, y, z)
    else k.gable(w, d, rh, roof, x, y, z, i % 2 === 1)
    if (chimney) k.box(0.14, 0.5, 0.14, wallColor, x + w * 0.28, y + rh * 0.6, z - d * 0.2)
    if (timber) {
      for (const dx of [-0.5, -0.17, 0.17, 0.5]) k.box(0.07, h, 0.05, timber, x + dx * (w - 0.06), 0.1 + h / 2, z + d / 2)
      for (const dz of [-0.5, 0, 0.5]) k.box(0.05, h, 0.07, timber, x + w / 2, 0.1 + h / 2, z + dz * (d - 0.06))
      k.box(w + 0.05, 0.07, d + 0.05, timber, x, 0.1 + h * 0.55, z)
    }
    // Темні вікна на двох видимих боках
    for (const dx of [-0.25, 0.25]) k.box(0.14, 0.2, 0.03, 0x4a4238, x + dx * w, 0.1 + h * 0.5, z + d / 2 + 0.01)
    k.box(0.03, 0.2, 0.14, 0x4a4238, x + w / 2 + 0.01, 0.1 + h * 0.5, z)
  })
}

function minaret(k, x, z, h, cap = 0x7d95a8) {
  k.cyl(0.1, 0.13, h, WHITE, x, 0.1 + h / 2, z, 8)
  k.cyl(0.19, 0.12, 0.12, WHITE, x, 0.1 + h * 0.72, z, 8)
  k.cone(0.14, 0.55, cap, x, 0.1 + h, z, 8)
}
/** Ряд колон уздовж x */
function columns(k, n, width, h, x, y, z, color = STONE, r = 0.08) {
  for (let i = 0; i < n; i++) k.cyl(r, r, h, color, x + (i / (n - 1) - 0.5) * width, y + h / 2, z, 7)
}
function tree(k, x, z, s = 1) { k.cyl(0.05, 0.05, 0.25 * s, 0x6a4a2c, x, 0.2, z, 5); k.ball(0.24 * s, TREE, x, 0.1 + 0.42 * s, z) }
function canal(k, z = 0.35) { k.box(4.6, 0.03, 0.75, WATER, 0, 0.11, z) }
/** Східчастий фронтон голландського будинку */
function stepped(k, x, z, w, h, color) {
  k.box(w, h, 0.85, color, x, 0.1 + h / 2, z)
  k.box(w * 0.68, 0.2, 0.85, color, x, 0.2 + h, z)
  k.box(w * 0.36, 0.2, 0.85, color, x, 0.4 + h, z)
  for (const dx of [-0.2, 0.2]) for (const y of [0.35, 0.7]) if (y < h) k.box(0.13, 0.2, 0.03, WHITE, x + dx * w * 1.1, 0.1 + y, z + 0.44)
}

const british = { wall: [0x9c4a36, 0xb05a40], roof: 0x4d535e, chimney: true, rh: 0.4 }
const french = { wall: 0xefe2c4, roof: 0x587089, shape: 'hip', rh: 0.5 }
const german = { wall: 0xf3e8cc, roof: 0xb04a2e, rh: 0.8, timber: 0x4a3222 }
const austrian = { wall: [0xf0d070, 0xf4e2a4], roof: 0x9c4a34, shape: 'hip', rh: 0.4 }
const italian = { wall: [0xf0cf98, 0xe8b27c], roof: 0xcc6a3c, shape: 'hip', rh: 0.28 }
const ottoman = { wall: [0xf4ead4, 0xe6cfa6], roof: 0xb86a48, shape: 'hip', rh: 0.22 }
const russian = { wall: 0xa9743f, roof: 0x5f3d24, rh: 0.6 }

export const CITIES = {
  // ── Велика Британія ──
  london(k) {
    plate(k, 0x76866a)
    houses(k, SIDES, british)
    k.box(2.2, 0.95, 0.8, 0xcaa566, -0.35, 0.57, -0.5)
    for (let i = 0; i < 6; i++) k.cone(0.09, 0.4, 0xb08c50, -1.35 + i * 0.4, 1.0, -0.12, 4)
    k.box(0.62, 2.9, 0.62, 0xcaa566, 0.75, 1.55, -0.2)
    k.box(0.76, 0.66, 0.76, 0xd8b878, 0.75, 3.1, -0.2)
    k.cyl(0.25, 0.25, 0.04, WHITE, 0.75, 3.1, 0.2, 14).rotation.x = Math.PI / 2
    k.cyl(0.25, 0.25, 0.04, WHITE, 1.15, 3.1, -0.2, 14).rotation.z = Math.PI / 2
    k.hip(0.7, 0.7, 0.85, 0x4d535e, 0.75, 3.43, -0.2)
  },
  british(k) {
    plate(k, 0x76866a)
    houses(k, CORNERS, british)
    k.box(1.7, 0.95, 1.0, 0x8c4030, -0.1, 0.57, -0.55) // фабрика
    for (const x of [-0.65, -0.1, 0.45]) k.gable(0.5, 1.0, 0.32, 0x4d535e, x, 1.04, -0.55, true)
    for (const [x, h] of [[-0.75, 2.6], [0.6, 3.1]]) { k.cyl(0.15, 0.22, h, 0x9c4a36, x, h / 2, -1.2, 8); k.cyl(0.18, 0.18, 0.12, DARK, x, h, -1.2, 8) }
  },
  // ── Франція ──
  paris(k) {
    plate(k, 0x8d9a74)
    houses(k, SIDES, french)
    const iron = 0x7a5a3c
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = k.box(0.2, 1.45, 0.2, iron, x * 0.52, 0.75, z * 0.52 - 0.3)
      leg.rotation.set(-z * 0.3, 0, x * 0.3)
    }
    k.box(1.0, 0.12, 1.0, iron, 0, 0.95, -0.3)
    k.box(0.66, 0.1, 0.66, iron, 0, 1.55, -0.3)
    k.cyl(0.07, 0.42, 2.1, iron, 0, 2.6, -0.3, 4).rotation.y = Math.PI / 4
    k.box(0.24, 0.12, 0.24, iron, 0, 3.6, -0.3)
    k.cone(0.05, 0.5, iron, 0, 3.65, -0.3, 4)
  },
  french(k) {
    plate(k, 0x8d9a74)
    houses(k, CORNERS, french)
    k.box(0.9, 1.05, 1.9, 0xe4d6b4, 0, 0.62, -0.7) // катедра з двома вежами й розетою
    k.gable(0.9, 1.9, 0.5, 0x587089, 0, 1.15, -0.7, true)
    for (const x of [-0.45, 0.45]) { k.box(0.46, 2.3, 0.46, 0xe4d6b4, x, 1.25, 0.25); k.box(0.54, 0.1, 0.54, 0xcbbc98, x, 2.4, 0.25) }
    k.cyl(0.2, 0.2, 0.04, 0x6a86b8, 0, 1.35, 0.27, 12).rotation.x = Math.PI / 2
    k.cone(0.13, 1.2, 0x587089, 0, 1.5, -0.9, 6)
  },
  // ── Німеччина ──
  berlin(k) {
    plate(k, 0x7f8a5e)
    houses(k, SIDES, german)
    k.box(2.5, 0.12, 0.8, 0xc9b88e, 0, 0.16, -0.2) // Бранденбурзька брама
    columns(k, 6, 2.2, 1.25, 0, 0.2, 0.08, 0xd9c79c, 0.12)
    columns(k, 6, 2.2, 1.25, 0, 0.2, -0.45, 0xd9c79c, 0.12)
    k.box(2.6, 0.32, 0.9, 0xd9c79c, 0, 1.6, -0.2)
    k.box(1.5, 0.3, 0.7, 0xd9c79c, 0, 1.9, -0.2)
    for (const x of [-0.3, -0.1, 0.1, 0.3]) k.box(0.1, 0.34, 0.4, 0x4f9a80, x, 2.22, 0) // квадрига
    k.cone(0.13, 0.65, 0x4f9a80, 0, 2.1, -0.35, 6)
  },
  german(k) {
    plate(k, 0x7f8a5e)
    houses(k, CORNERS, german)
    k.box(0.95, 1.1, 1.5, 0xb8694a, 0, 0.65, -0.75)
    k.gable(0.95, 1.5, 0.75, 0x8a3a26, 0, 1.2, -0.75, true)
    k.box(0.7, 2.2, 0.7, 0xb8694a, 0, 1.2, 0.1)
    k.hip(0.7, 0.7, 1.75, 0x5f7f6a, 0, 2.3, 0.1)
  },
  // ── Австро-Угорщина ──
  vienna(k) {
    plate(k, 0x8f9a72)
    houses(k, SIDES, austrian)
    // Оглядове колесо Пратера
    const wheel = k.kit(0.1, 2.05, -0.4)
    const red = 0xb23a2c
    wheel.put(new T.TorusGeometry(1.45, 0.06, 5, 20), DARK)
    for (let i = 0; i < 6; i++) wheel.box(2.9, 0.035, 0.035, DARK, 0, 0, 0).rotation.z = (i * Math.PI) / 6
    for (let i = 0; i < 12; i++) wheel.box(0.3, 0.24, 0.3, red, Math.cos((i * Math.PI) / 6) * 1.5, Math.sin((i * Math.PI) / 6) * 1.5, 0)
    for (const s of [-1, 1]) k.box(0.1, 2.2, 0.1, DARK, 0.1 + s * 0.45, 1.05, -0.4 + 0.2).rotation.z = s * 0.42
  },
  austrian(k) {
    plate(k, 0x8f9a72)
    houses(k, CORNERS, austrian)
    k.box(2.0, 1.0, 1.1, 0xf0d070, 0, 0.6, -0.55) // барокова церква із зеленою банею
    columns(k, 4, 1.0, 0.9, 0, 0.1, 0.08, WHITE, 0.08)
    k.gable(1.2, 0.3, 0.35, WHITE, 0, 1.05, 0.05, true)
    k.cyl(0.6, 0.6, 0.5, 0xf4e2a4, 0, 1.35, -0.55, 12)
    k.dome(0.68, 0x4a9a7a, 0, 1.6, -0.55)
    k.cyl(0.13, 0.13, 0.25, WHITE, 0, 2.35, -0.55, 8); k.cone(0.12, 0.35, GOLD, 0, 2.45, -0.55, 6)
    for (const x of [-0.95, 0.95]) { k.box(0.42, 1.65, 0.42, 0xf0d070, x, 0.92, -0.15); k.onion(0.26, 0x4a9a7a, x, 1.74, -0.15) }
  },
  // ── Італія ──
  rome(k) {
    plate(k, 0xb6a672)
    houses(k, SIDES, italian)
    // Колізей: три яруси арок, один бік зруйнований
    const stone = 0xe0c08c
    for (let ring = 0; ring < 3; ring++) {
      const n = 22
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        if (ring === 2 && a > 0.1 && a < 2.4) continue
        const p = k.box(0.17, 0.5, 0.28, stone, Math.cos(a) * 1.35, 0.36 + ring * 0.54, -0.35 + Math.sin(a) * 1.05)
        p.rotation.y = -a
      }
      const rim = k.put(new T.TorusGeometry(1.2, 0.1, 4, 26, ring === 2 ? Math.PI * 1.25 : Math.PI * 2), 0xcfab74, 0, 0.62 + ring * 0.54, -0.35)
      rim.rotation.set(-Math.PI / 2, 0, ring === 2 ? -0.1 : 0)
      rim.scale.set(1.12, 0.87, 1)
    }
    k.cyl(1.0, 1.0, 0.1, 0xc9a868, 0, 0.16, -0.35, 18)
  },
  italian(k) {
    plate(k, 0xb6a672)
    houses(k, CORNERS, italian)
    k.box(1.2, 0.95, 1.3, 0xf6e6c8, -0.3, 0.57, -0.6) // собор і кампаніла
    k.cyl(0.52, 0.52, 0.35, 0xf6e6c8, -0.3, 1.2, -0.6, 8)
    k.dome(0.6, 0xc4582e, -0.3, 1.36, -0.6); k.cyl(0.09, 0.09, 0.3, WHITE, -0.3, 2.05, -0.6, 6)
    k.box(0.5, 2.7, 0.5, 0xc87a50, 0.8, 1.4, -0.45); k.box(0.58, 0.45, 0.58, WHITE, 0.8, 2.75, -0.45); k.hip(0.55, 0.55, 0.75, 0x5f8f78, 0.8, 2.97, -0.45)
    for (const [x, z] of [[-1.0, 0.45], [1.05, 0.4]]) k.cone(0.14, 0.95, 0x3f6a3c, x, 0.1, z, 6) // кипариси
  },
  // ── Османи ──
  istanbul(k) {
    plate(k, 0xb6a672)
    houses(k, [[-1.65, 1.3, 0.85, 0.7, 0.55], [0, 1.5, 0.9, 0.6, 0.45], [1.65, 1.3, 0.85, 0.7, 0.55]], ottoman)
    k.box(2.0, 0.95, 1.7, 0xd98f6a, 0, 0.57, -0.3) // Ая-Софія
    k.box(1.5, 0.35, 1.3, 0xe6a680, 0, 1.2, -0.3)
    k.dome(0.8, 0x8ba2b4, 0, 1.36, -0.3); k.cone(0.06, 0.4, GOLD, 0, 2.12, -0.3, 6)
    for (const [x, z] of [[0, 0.5], [0, -1.1]]) k.dome(0.48, 0x8ba2b4, x, 1.0, z)
    for (const x of [-0.8, 0.8]) for (const z of [0.3, -0.9]) k.dome(0.25, 0x8ba2b4, x, 1.04, z)
    for (const [x, z] of [[-1.4, 0.55], [1.4, 0.55], [-1.4, -1.3], [1.4, -1.3]]) minaret(k, x, z, 2.7)
  },
  ottoman(k) {
    plate(k, 0xb6a672)
    houses(k, CORNERS, ottoman)
    k.box(1.4, 0.9, 1.2, 0xf2e8d2, -0.15, 0.55, -0.55)
    k.cyl(0.62, 0.66, 0.2, 0xe2d4b4, -0.15, 1.08, -0.55, 12); k.dome(0.64, 0x4a9aa0, -0.15, 1.16, -0.55); k.cone(0.05, 0.35, GOLD, -0.15, 1.78, -0.55, 6)
    for (const x of [-0.55, -0.15, 0.25]) k.dome(0.2, 0x4a9aa0, x, 0.98, 0.0)
    minaret(k, 0.85, -0.2, 2.5, 0x4a9aa0)
  },
  // ── Росія ──
  moscow(k) {
    plate(k, 0x86987a)
    houses(k, SIDES, russian)
    k.box(2.0, 0.5, 1.6, 0xb8492f, 0, 0.35, -0.35) // собор Василія Блаженного
    k.cyl(0.36, 0.5, 1.5, 0xb8492f, 0, 1.3, -0.35, 8); k.cone(0.42, 1.0, 0xf0e2c0, 0, 2.0, -0.35, 8); k.onion(0.2, GOLD, 0, 2.85, -0.35)
    for (const [x, z, h, c] of [[-0.75, 0.15, 0.8, 0x3a7fc0], [0.75, 0.15, 0.9, 0x3f9a5a], [-0.75, -0.9, 1.15, 0xe0a030], [0.75, -0.9, 1.1, 0xc83c30], [0, 0.4, 0.55, 0x3f9a5a]]) {
      k.cyl(0.24, 0.26, h, 0xb8492f, x, 0.55 + h / 2, z, 8); k.cyl(0.27, 0.27, 0.1, WHITE, x, 0.5 + h, z, 8); k.onion(0.31, c, x, 0.55 + h, z)
    }
  },
  petersburg(k) {
    plate(k, 0x86987a)
    k.box(4.6, 0.03, 0.8, WATER, 0, 0.11, 1.6)
    k.box(3.9, 0.85, 0.75, 0xf0cf62, 0, 0.52, -0.3); k.box(4.0, 0.12, 0.85, WHITE, 0, 0.98, -0.3) // Адміралтейство
    for (let i = 0; i < 9; i++) if (i !== 4) k.box(0.1, 0.75, 0.05, WHITE, -1.76 + i * 0.44, 0.5, 0.1)
    k.box(0.95, 1.35, 0.95, 0xf0cf62, 0, 0.77, -0.25); k.box(1.05, 0.12, 1.05, WHITE, 0, 1.48, -0.25)
    columns(k, 5, 0.7, 0.55, 0, 1.52, 0.12, WHITE, 0.05); k.box(0.62, 0.6, 0.62, 0xf0cf62, 0, 1.82, -0.25)
    k.dome(0.42, GOLD, 0, 2.1, -0.25); k.cone(0.13, 1.7, GOLD, 0, 2.4, -0.25, 6)
    for (const [x, z] of [[-1.6, 0.75], [-0.9, 0.75], [0.9, 0.75], [1.6, 0.75]]) tree(k, x, z)
  },
  russian(k) {
    plate(k, 0x86987a)
    houses(k, CORNERS, russian)
    k.box(1.25, 1.05, 1.2, WHITE, 0, 0.62, -0.5); k.box(1.35, 0.12, 1.3, 0x3f8a5c, 0, 1.18, -0.5)
    k.cyl(0.25, 0.25, 0.55, WHITE, 0, 1.5, -0.5, 8); k.onion(0.42, GOLD, 0, 1.75, -0.5)
    for (const x of [-0.45, 0.45]) for (const z of [-0.1, -0.9]) { k.cyl(0.12, 0.12, 0.35, WHITE, x, 1.4, z, 8); k.onion(0.2, 0x3a7fc0, x, 1.55, z) }
  },
  // ── Нейтральні держави ──
  amsterdam(k) {
    plate(k, 0x7f9a62); canal(k, 0.45)
    ;[0xa8553a, 0x7f3e2c, 0xc27a4a, 0x8f4a34].forEach((c, i) => stepped(k, -1.85 + i * 0.72, -0.8, 0.66, 1.0 + (i % 2) * 0.35, c))
    for (const [x, c] of [[-1.5, 0xd8452e], [-0.7, 0xf0c040], [0.1, 0xd05a90]]) k.box(0.6, 0.12, 0.7, c, x, 0.16, 1.45) // тюльпани
    k.cyl(0.36, 0.6, 1.7, 0x9c6a44, 1.4, 0.95, 0.0, 8); k.dome(0.4, 0x4a3828, 1.4, 1.8, 0.0) // вітряк
    const sails = k.kit(1.4, 1.85, 0.5)
    for (let i = 0; i < 4; i++) { const s = sails.kit(); s.rotation.z = (i * Math.PI) / 2 + 0.4; s.box(0.28, 1.15, 0.04, WHITE, 0.1, 0.72, 0); s.box(0.05, 1.35, 0.05, 0x5a3a22, 0, 0.67, 0) }
  },
  brussels(k) {
    plate(k, 0x9a9478)
    ;[0xd8b468, 0xc99a50, 0xe2c684].forEach((c, i) => stepped(k, -1.8 + i * 0.68, 0.95, 0.62, 0.8 + (i % 2) * 0.25, c))
    houses(k, [[1.6, 0.95, 0.95, 0.85, 0.8]], { wall: 0xd8b468, roof: 0x4d535e, rh: 0.6 })
    k.box(3.0, 1.05, 0.8, 0xd9c9a2, 0, 0.62, -0.75); k.gable(3.0, 0.8, 0.6, 0x4d535e, 0, 1.15, -0.75) // ратуша
    k.box(0.55, 2.2, 0.55, 0xd9c9a2, 0.1, 1.2, -0.35); k.cone(0.34, 1.6, 0xcbb98c, 0.1, 2.3, -0.35, 8); k.ball(0.08, GOLD, 0.1, 3.95, -0.35)
  },
  copenhagen(k) {
    plate(k, 0x8a9a80); canal(k, 0.55)
    houses(k, [[-1.8, -0.55, 0.62, 0.8, 1.1], [-1.15, -0.55, 0.62, 0.8, 0.95], [-0.5, -0.55, 0.62, 0.8, 1.2], [1.75, -0.55, 0.7, 0.8, 1.0]], { wall: [0xe0a030, 0xc8503a, 0x5a8ab0, 0xe8d8a0], roof: 0xa84a30, rh: 0.4, shape: 'hip' })
    k.box(1.3, 0.8, 0.9, 0xa04a34, 0.75, 0.5, -0.9); k.gable(1.3, 0.9, 0.5, 0x5fa08a, 0.75, 0.9, -0.9) // біржа з витим шпилем
    k.box(0.45, 1.6, 0.45, 0xa04a34, 0.75, 1.0, -0.6)
    for (let i = 0; i < 5; i++) k.cyl(0.24 - i * 0.045, 0.28 - i * 0.045, 0.34, 0x5fa08a, 0.75, 1.95 + i * 0.32, -0.6, 4).rotation.y = i * 0.45
    k.cone(0.05, 0.4, GOLD, 0.75, 3.4, -0.6, 5)
    for (const x of [-1.2, 0.5]) { k.box(0.8, 0.14, 0.26, 0x6a4428, x, 0.2, 0.55); k.cyl(0.03, 0.03, 1.0, 0x6a4428, x, 0.7, 0.55, 5); k.box(0.36, 0.5, 0.03, WHITE, x + 0.2, 0.75, 0.55) }
    houses(k, [[-1.4, 1.5, 0.9, 0.6, 0.5], [1.2, 1.5, 0.9, 0.6, 0.5]], { wall: 0xe8d8a0, roof: 0xa84a30, rh: 0.35 })
  },
  norway(k) {
    plate(k, 0x6c8a62)
    houses(k, SIDES, { wall: [0xb5483a, 0xe0b050], roof: 0x4a5a40, rh: 0.5 })
    const wood = 0x6a4022
    const tar = 0x3c2a1e
    k.box(1.6, 0.6, 1.5, wood, 0, 0.4, -0.35); k.gable(1.8, 1.7, 0.65, tar, 0, 0.7, -0.35, true) // ставкірка
    k.box(0.95, 0.6, 1.0, wood, 0, 1.4, -0.35); k.gable(1.15, 1.2, 0.75, tar, 0, 1.65, -0.35, true)
    k.box(0.45, 0.5, 0.45, wood, 0, 2.4, -0.35); k.hip(0.6, 0.6, 0.95, tar, 0, 2.6, -0.35)
    for (const z of [0.35, -1.05]) k.box(0.06, 0.4, 0.2, 0x8a5a30, 0, 2.45, z).rotation.x = z > 0 ? 0.6 : -0.6
    for (const [x, z] of [[-0.75, 1.4], [0.6, 1.5]]) k.cone(0.26, 0.9, 0x3a5f3c, x, 0.1, z, 6)
  },
  sweden(k) {
    plate(k, 0x7a8f74)
    k.box(4.6, 0.03, 0.7, WATER, 0, 0.11, 1.65)
    houses(k, [[-1.6, 0.8, 1.0, 0.75, 0.7], [1.6, 0.7, 1.0, 0.8, 0.7], [-1.7, -0.7, 0.8, 1.0, 0.75]], { wall: 0xa83a2c, roof: DARK, rh: 0.45 })
    k.box(2.2, 0.95, 1.0, 0xa04a30, 0.2, 0.57, -0.7); k.hip(2.2, 1.0, 0.35, 0x5fa08a, 0.2, 1.05, -0.7) // ратуша з трьома коронами
    k.cyl(0.33, 0.42, 2.6, 0xa04a30, 1.1, 1.4, -0.3, 4).rotation.y = Math.PI / 4
    k.box(0.4, 0.4, 0.4, 0x5fa08a, 1.1, 2.9, -0.3); k.hip(0.4, 0.4, 0.4, 0x5fa08a, 1.1, 3.1, -0.3)
    k.cyl(0.14, 0.07, 0.16, GOLD, 1.1, 3.6, -0.3, 6)
  },
  lisbon(k) {
    plate(k, 0xb6a672); k.box(4.6, 0.03, 1.1, WATER, 0, 0.11, 1.45)
    houses(k, [[-1.7, -0.9, 0.9, 0.9, 1.1], [-0.75, -1.1, 0.8, 0.8, 1.35], [0.15, -1.2, 0.8, 0.7, 1.05], [-1.55, 0.25, 0.9, 0.7, 0.65]], { wall: [0xf4efe4, 0xf0c8a0, 0x9ab8c8, 0xf4dc90], roof: 0xd0622f, rh: 0.3, shape: 'hip' })
    k.box(1.6, 0.4, 1.3, 0xe8dcbc, 1.0, 0.3, 0.5); k.box(0.95, 1.9, 0.9, 0xe8dcbc, 1.05, 1.2, 0.15) // Беленська вежа
    k.box(1.08, 0.14, 1.03, 0xcfc09a, 1.05, 1.5, 0.15); k.box(0.65, 0.5, 0.65, 0xe8dcbc, 1.05, 2.35, 0.15)
    for (const x of [0.62, 1.48]) for (const z of [-0.25, 0.55]) { k.cyl(0.11, 0.11, 0.3, 0xe8dcbc, x, 2.25, z, 6); k.dome(0.13, 0xcfc09a, x, 2.4, z) }
  },
  madrid(k) {
    plate(k, 0xc2a868)
    houses(k, SIDES, { wall: [0xf4ead4, 0xe8b27c], roof: 0xc45a30, rh: 0.28, shape: 'hip' })
    k.cyl(1.25, 1.3, 0.75, 0xc4623c, 0, 0.47, -0.3, 20) // арена
    k.put(new T.TorusGeometry(1.18, 0.12, 4, 20), 0xa84a2c, 0, 0.86, -0.3).rotation.x = Math.PI / 2
    k.cyl(0.98, 0.98, 0.04, 0xe8c880, 0, 0.87, -0.3, 20)
    for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; k.box(0.12, 0.36, 0.12, 0x5a2c1c, Math.cos(a) * 1.24, 0.42, -0.3 + Math.sin(a) * 1.24).rotation.y = -a }
    for (const x of [-0.34, 0.34]) { k.box(0.32, 1.5, 0.32, 0xc4623c, x, 0.85, 0.95); k.hip(0.32, 0.32, 0.35, 0x7d8a9a, x, 1.6, 0.95) }
    k.box(0.5, 1.1, 0.3, 0xd8845c, 0, 0.65, 0.95)
  },
  belgrade(k) {
    plate(k, 0x7f8a5e)
    houses(k, SIDES, { wall: 0xf0e6cc, roof: 0xa84a30, rh: 0.35, shape: 'hip' })
    k.box(2.4, 0.75, 1.5, 0xb8a888, 0, 0.45, -0.4) // фортеця
    for (let i = 0; i < 6; i++) k.box(0.22, 0.2, 0.2, 0xb8a888, -1.05 + i * 0.42, 0.92, 0.27)
    for (const x of [-1.2, 1.2]) { k.cyl(0.36, 0.42, 1.3, 0xc8b898, x, 0.75, 0.35, 9); k.cone(0.46, 0.55, 0x9c4a34, x, 1.4, 0.35, 9) }
    k.box(0.7, 2.0, 0.7, 0xd0c2a2, 0.1, 1.3, -0.6); k.box(0.85, 0.2, 0.85, 0x8a5a38, 0.1, 2.3, -0.6); k.hip(0.75, 0.75, 0.6, 0x9c4a34, 0.1, 2.4, -0.6)
  },
  sofia(k) {
    plate(k, 0x86987a)
    houses(k, SIDES, { wall: 0xf0dca8, roof: 0x9c4a34, rh: 0.35, shape: 'hip' })
    k.box(2.0, 0.8, 1.6, WHITE, 0, 0.5, -0.4); k.box(1.3, 0.5, 1.1, WHITE, 0, 1.1, -0.5) // собор Олександра Невського
    k.cyl(0.55, 0.55, 0.35, WHITE, 0, 1.5, -0.5, 12); k.dome(0.62, GOLD, 0, 1.66, -0.5); k.cone(0.05, 0.4, GOLD, 0, 2.25, -0.5, 5)
    for (const x of [-0.7, 0.7]) k.dome(0.42, 0x5fa08a, x, 0.9, -0.1)
    k.box(0.55, 1.6, 0.55, WHITE, 0, 0.9, 0.45); k.dome(0.34, GOLD, 0, 1.7, 0.45); k.cone(0.04, 0.3, GOLD, 0, 2.02, 0.45, 5)
  },
  bucharest(k) {
    plate(k, 0x8a9a6a)
    houses(k, SIDES, { wall: 0xf0e0b8, roof: 0x587089, rh: 0.45, shape: 'hip' })
    k.cyl(1.05, 1.1, 0.95, 0xf0e4c8, 0, 0.57, -0.45, 16); k.cyl(1.15, 1.15, 0.1, 0xd8c69c, 0, 1.07, -0.45, 16) // Атенеум
    k.dome(1.0, 0x7d8fa0, 0, 1.1, -0.45); k.cyl(0.2, 0.26, 0.35, 0xf0e4c8, 0, 2.2, -0.45, 8); k.cone(0.24, 0.5, 0x7d8fa0, 0, 2.35, -0.45, 8)
    columns(k, 6, 1.5, 0.9, 0, 0.1, 0.85, WHITE, 0.08); k.box(1.75, 0.14, 0.6, 0xf0e4c8, 0, 1.07, 0.7); k.gable(1.7, 0.55, 0.42, 0xf0e4c8, 0, 1.14, 0.7, true)
  },
  athens(k) {
    plate(k, 0xb6a672)
    houses(k, [[-1.6, 1.4, 0.8, 0.7, 0.5], [0, 1.5, 0.8, 0.6, 0.42], [1.65, 1.35, 0.8, 0.7, 0.5]], { wall: WHITE, roof: 0xcc6a3c, rh: 0.25, shape: 'hip' })
    k.cyl(1.75, 2.1, 0.85, 0xa8946a, 0, 0.5, -0.45, 9) // скеля Акрополя з Парфеноном
    k.box(2.5, 0.12, 1.5, WHITE, 0, 0.98, -0.45)
    columns(k, 8, 2.2, 0.95, 0, 1.04, 0.15, WHITE, 0.085); columns(k, 8, 2.2, 0.95, 0, 1.04, -1.05, WHITE, 0.085)
    for (const x of [-1.1, 1.1]) for (const z of [-0.65, -0.25]) k.cyl(0.085, 0.085, 0.95, WHITE, x, 1.5, z, 7)
    k.box(1.7, 0.85, 0.7, 0xd8c8a0, 0, 1.45, -0.45)
    k.box(2.5, 0.16, 1.5, WHITE, 0, 2.07, -0.45); k.gable(2.5, 1.5, 0.5, 0xe8dcc0, 0, 2.15, -0.45)
  },
  tunis(k) {
    plate(k, 0xd0b070)
    houses(k, CORNERS, { wall: WHITE, roof: 0xe8dcc0, shape: 'flat' })
    for (const [x, z] of [[-1.55, 1.05], [1.65, -0.75]]) k.dome(0.3, WHITE, x, 0.9, z)
    k.box(1.5, 0.8, 1.2, 0xf0e2c0, -0.25, 0.5, -0.5); k.dome(0.42, 0x3f8a5c, -0.4, 0.9, -0.5)
    k.box(0.6, 2.2, 0.6, 0xe0c088, 0.7, 1.2, -0.4); k.box(0.7, 0.12, 0.7, 0x3f8a5c, 0.7, 2.3, -0.4); k.box(0.3, 0.45, 0.3, 0xe0c088, 0.7, 2.55, -0.4); k.hip(0.3, 0.3, 0.3, 0x3f8a5c, 0.7, 2.78, -0.4)
    for (const [x, z, h] of [[-0.75, 0.55, 1.2], [1.0, 1.7, 1.0]]) { // пальми
      k.cyl(0.05, 0.08, h, 0x8a6238, x, 0.1 + h / 2, z, 5)
      for (let i = 0; i < 6; i++) { const f = k.kit(x, 0.1 + h, z); f.rotation.y = (i * Math.PI) / 3; f.box(0.5, 0.05, 0.14, TREE, 0.24, 0, 0).rotation.z = -0.35 }
    }
  }
}

export function city(style) {
  const k = new Kit()
  CITIES[style](k)
  k.rotation.y = -0.6
  return k
}
