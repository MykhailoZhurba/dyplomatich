// Лінкори й крейсери 1914 року, по одному на державу. Ніс дивиться вздовж +x, ватерлінія на y = 0.
import { Kit, T, mat } from './kit.mjs'

const HULL = 0xe2e2e2 // тонується кольором держави
const UPPER = 0xffffff
const DARK = 0x4a4a4a
const DECK = 0xb98d58
const RED = 0x9a3a26
const GOLD = 0xe6b43c
const FOAM = 0xfffbe6
const SMOKE = 0x8f8472

/** Корпус: обрис палуби, витягнутий угору. `ram` ніс виступає під водою, інакше форштевень нахилений уперед */
function hull(k, { len, beam, h, ram }) {
  const L = len / 2
  const B = beam / 2
  const layer = (y, height, grow, color) => {
    const s = new T.Shape()
    s.moveTo(-L, -B * 0.55)
    s.lineTo(-L * 0.75, -B)
    s.lineTo(L * 0.45, -B)
    s.lineTo(L * grow, 0)
    s.lineTo(L * 0.45, B)
    s.lineTo(-L * 0.75, B)
    s.lineTo(-L, B * 0.55)
    s.closePath()
    const geo = new T.ExtrudeGeometry(s, { depth: height, bevelEnabled: false })
    geo.rotateX(-Math.PI / 2)
    return k.put(geo, color, 0, y, 0)
  }
  layer(-0.12, 0.2, ram ? 1.12 : 0.93, RED)
  layer(0.08, h * 0.5, ram ? 1.05 : 0.96, HULL)
  layer(0.08 + h * 0.5, h * 0.5, 1, HULL)
  layer(0.08 + h, 0.05, 0.96, DECK)
  return 0.13 + h
}

/** Вежа з `guns` стволами; `dir` 1 дивиться вперед, -1 назад */
function turret(k, x, y, guns, dir, r = 0.3) {
  k.cyl(r * 0.92, r, 0.24, UPPER, x, y + 0.12, 0, 8)
  for (let i = 0; i < guns; i++) {
    const z = (i - (guns - 1) / 2) * 0.17
    k.cyl(0.045, 0.055, 0.7, DARK, x + dir * (r + 0.25), y + 0.17, z, 6).rotation.z = Math.PI / 2
  }
}

function funnel(k, x, y, r, h, band) {
  k.cyl(r, r * 1.08, h, UPPER, x, y + h / 2, 0)
  k.cyl(r * 1.06, r * 1.06, h * 0.18, DARK, x, y + h * 0.93, 0)
  if (band) k.cyl(r * 1.1, r * 1.1, h * 0.16, band, x, y + h * 0.62, 0)
  return [x, y + h]
}

function mast(k, x, y, h, { tripod, top } = {}) {
  k.cyl(0.045, 0.06, h, DARK, x, y + h / 2, 0, 5)
  if (tripod) for (const z of [-0.2, 0.2]) k.cyl(0.035, 0.035, h * 0.8, DARK, x - 0.2, y + h * 0.38, z, 5).rotation.set(z * 1.1, 0, -0.32)
  if (top) k.cyl(0.18, 0.13, 0.16, UPPER, x, y + h * (tripod ? 0.78 : 0.62), 0, 8)
  k.box(0.04, 0.04, 0.8, DARK, x, y + h * 0.88, 0)
}

const SHIPS = {
  // «Дредноут»: дві труби різної товщини, тринога, вежі в ряд
  GBR(k) {
    const y = hull(k, { len: 5.2, beam: 1, h: 0.42 })
    k.box(1.0, 0.3, 0.6, UPPER, 0.75, y + 0.15, 0)
    turret(k, 1.65, y, 2, 1); turret(k, -1.25, y, 2, -1); turret(k, -2.0, y, 2, -1, 0.26)
    mast(k, 0.55, y + 0.3, 1.75, { tripod: true, top: true })
    return [funnel(k, 0.95, y + 0.3, 0.16, 0.95, 0xc23a28), funnel(k, -0.25, y, 0.26, 1.2, 0xc23a28)]
  },
  // «Дантон»: п'ять тонких труб двома групами й таранний ніс
  FRA(k) {
    const y = hull(k, { len: 5, beam: 1.05, h: 0.5, ram: true })
    k.box(0.6, 0.34, 0.66, UPPER, 1.05, y + 0.17, 0)
    turret(k, 1.65, y, 2, 1); turret(k, -1.85, y, 2, -1)
    mast(k, 1.05, y + 0.3, 1.35, { top: true }); mast(k, -1.25, y, 1.6, { top: true })
    return [0.62, 0.3, -0.25, -0.57, -0.89].map((x) => funnel(k, x, y, 0.13, 1.05))
  },
  // «Кеніг»: приземкуватий, дві товсті труби далеко одна від одної, ступінчасті вежі
  GER(k) {
    const y = hull(k, { len: 5.1, beam: 1.2, h: 0.4 })
    k.box(0.85, 0.42, 0.72, UPPER, 0.62, y + 0.21, 0); k.box(0.6, 0.34, 0.66, UPPER, -0.95, y + 0.17, 0)
    turret(k, 1.95, y, 2, 1, 0.28); k.cyl(0.28, 0.28, 0.26, UPPER, 1.32, y + 0.13, 0, 8); turret(k, 1.32, y + 0.26, 2, 1, 0.28)
    turret(k, -2.0, y, 2, -1, 0.28)
    mast(k, 0.95, y + 0.4, 1.3, { top: true }); mast(k, -1.3, y + 0.3, 1.3)
    return [funnel(k, 0.45, y + 0.4, 0.27, 0.75), funnel(k, -0.75, y + 0.3, 0.27, 0.85)]
  },
  // «Вірібус Унітіс»: тригарматні вежі одна над одною спереду й ззаду
  AUH(k) {
    const y = hull(k, { len: 4.7, beam: 1.15, h: 0.46, ram: true })
    k.box(1.5, 0.32, 0.7, UPPER, 0, y + 0.16, 0)
    for (const d of [1, -1]) {
      turret(k, d * 1.75, y, 3, d, 0.32)
      k.cyl(0.32, 0.32, 0.3, UPPER, d * 1.08, y + 0.15, 0, 8)
      turret(k, d * 1.08, y + 0.3, 3, d, 0.32)
    }
    mast(k, 0.62, y + 0.3, 1.6, { top: true }); mast(k, -0.68, y + 0.3, 1.4)
    k.ball(0.09, GOLD, 2.2, y + 0.06, 0)
    return [funnel(k, 0.28, y + 0.3, 0.2, 0.9, GOLD), funnel(k, -0.3, y + 0.3, 0.2, 0.9, GOLD)]
  },
  // «Данте Аліґ'єрі»: довгий і стрункий, чотири труби парами, вежі між ними
  ITA(k) {
    const y = hull(k, { len: 5.6, beam: 0.95, h: 0.36 })
    k.box(0.5, 0.4, 0.55, UPPER, 1.35, y + 0.2, 0)
    turret(k, 1.95, y, 3, 1, 0.28); turret(k, 0.05, y, 3, 1, 0.28); turret(k, -2.0, y, 3, -1, 0.28)
    mast(k, 1.3, y + 0.35, 1.4, { tripod: true, top: true }); mast(k, -1.45, y, 1.5)
    return [1.0, 0.62, -0.68, -1.06].map((x) => funnel(k, x, y, 0.15, 0.95, 0xc23a28))
  },
  // Старий броненосець: таран, високі щогли з косими вітрилами, одна труба, червоний прапор
  OTT(k) {
    const y = hull(k, { len: 4.3, beam: 1.15, h: 0.56, ram: true })
    k.box(1.5, 0.36, 0.8, UPPER, -0.05, y + 0.18, 0)
    turret(k, 1.4, y, 1, 1, 0.3); turret(k, -1.5, y, 1, -1, 0.3)
    for (const x of [0.75, -0.85]) {
      mast(k, x, y + 0.3, 2.1, { top: true })
      const s = new T.Shape([new T.Vector2(0, 0), new T.Vector2(-0.62, 0.1), new T.Vector2(0, 1.05)])
      const sail = new T.MeshStandardMaterial({ color: 0xeadab0, side: T.DoubleSide, flatShading: true })
      k.put(new T.ShapeGeometry(s), sail, x - 0.06, y + 0.62, 0.02)
    }
    return [funnel(k, 0.12, y + 0.3, 0.24, 1.0, 0xc62f22)]
  },
  // «Аврора»: три високі тонкі труби, високий борт, легкі гармати
  RUS(k) {
    const y = hull(k, { len: 5.1, beam: 0.95, h: 0.56, ram: true })
    k.box(0.5, 0.36, 0.55, UPPER, 1.2, y + 0.18, 0)
    turret(k, 1.75, y, 1, 1, 0.2); turret(k, -1.95, y, 1, -1, 0.2)
    for (const x of [-1.3, 0.05]) for (const z of [0.42]) k.box(0.4, 0.1, 0.1, DARK, x, y + 0.06, z)
    mast(k, 1.15, y + 0.3, 1.75); mast(k, -1.45, y, 1.95)
    return [0.7, 0.02, -0.66].map((x) => funnel(k, x, y, 0.17, 1.35, GOLD))
  }
}

/** Пози: 0–3 гойдається на якорі, 4–7 іде з хвилею біля носа й густим димом */
export function ship(power, frame) {
  const g = new Kit()
  const moving = frame >= 4
  const t = (frame % 4) / 4
  const wave = Math.sin(t * Math.PI * 2)
  const k = g.kit(0, wave * (moving ? 0.05 : 0.04), 0)
  const funnels = SHIPS[power](k)
  const len = new T.Box3().setFromObject(k).max.x
  // Кормовий прапор тріпоче
  k.cyl(0.03, 0.03, 0.7, DARK, -len + 0.3, 0.9, 0, 5)
  k.box(0.46, 0.28, 0.03, power === 'OTT' ? 0xc62f22 : UPPER, -len + 0.06, 1.1, 0).rotation.y = wave * 0.5
  k.rotation.x = wave * (moving ? 0.03 : 0.05)
  k.rotation.z = moving ? 0.03 + Math.cos(t * Math.PI * 2) * 0.025 : Math.cos(t * Math.PI * 2) * 0.012
  // Дим: клуби пливуть назад і тануть
  const puffs = moving ? 4 : 2
  funnels.forEach(([x, y], f) => {
    if (funnels.length > 3 && f % 2) return
    for (let i = 0; i < puffs; i++) {
      const p = i + t
      g.ball(0.1 + p * (moving ? 0.075 : 0.06), mat(SMOKE, Math.max(0.08, 0.62 - (p / puffs) * 0.55)), x - p * (moving ? 0.38 : 0.12), y + 0.08 + p * (moving ? 0.13 : 0.2), 0)
    }
  })
  if (moving) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const p = i + t
        g.ball(0.17 - p * 0.02, FOAM, len - 0.25 - p * 0.55, 0.02, s * (0.12 + Math.min(p, 2.4) * 0.2)).scale.set(2.2, 0.9 - i * 0.1, 0.7)
      }
    }
    for (let i = 0; i < 3; i++) g.ball(0.2 - i * 0.03, FOAM, -len + 0.1 - (i + t) * 0.2, 0, (i % 2 ? 1 : -1) * 0.12).scale.set(1.8, 0.4, 1)
  }
  g.rotation.y = -0.38
  return g
}
