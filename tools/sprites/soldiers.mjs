// Піхота 1914 року, по одній моделі на державу. Модель дивиться вздовж +x, ноги на y = 0, зріст близько 2.5.
import { Kit } from './kit.mjs'

const COAT = 0xf2f2f2 // тонується кольором держави
const SHADE = 0xb9b9b9
const DARK = 0x3c3c3c
const SKIN = 0xe3b48c
const WOOD = 0x8a5628
const LEATHER = 0x7a4a26
const GOLD = 0xe6b43c
const KHAKI = 0x9c8650

/** Головні убори: h це вузол голови, його початок у центрі голови (радіус 0.3) */
const HATS = {
  // Кашкет із широким верхом
  cap(h) {
    h.cyl(0.33, 0.31, 0.14, 0x7d6a3c, 0, 0.2, 0)
    h.cyl(0.46, 0.34, 0.16, KHAKI, 0, 0.34, 0)
    h.box(0.26, 0.05, 0.44, 0x5a3a1e, 0.36, 0.14, 0)
    h.ball(0.06, GOLD, 0.36, 0.28, 0)
  },
  // Червоне кепі
  kepi(h) {
    h.cyl(0.33, 0.33, 0.12, DARK, 0, 0.18, 0)
    h.cyl(0.28, 0.33, 0.3, 0xd23a28, 0, 0.38, 0).rotation.z = -0.12
    h.box(0.24, 0.05, 0.4, DARK, 0.36, 0.14, 0)
  },
  // Пікельгаубе з вістрям
  pickelhaube(h) {
    h.dome(0.37, DARK, 0, 0.1, 0)
    h.cyl(0.42, 0.42, 0.05, DARK, 0.03, 0.1, 0)
    h.cyl(0.09, 0.12, 0.08, GOLD, 0, 0.49, 0)
    h.cone(0.07, 0.36, GOLD, 0, 0.5, 0, 6)
    h.box(0.05, 0.2, 0.26, GOLD, 0.35, 0.28, 0)
  },
  // Високий ківер із золотим орлом і султаном
  shako(h) {
    h.cyl(0.29, 0.35, 0.52, DARK, 0, 0.38, 0)
    h.cyl(0.3, 0.3, 0.05, GOLD, 0, 0.61, 0)
    h.cyl(0.32, 0.32, 0.05, DARK, 0, 0.66, 0)
    h.box(0.24, 0.05, 0.4, DARK, 0.36, 0.14, 0)
    h.box(0.05, 0.24, 0.24, GOLD, 0.33, 0.4, 0)
    h.cyl(0.09, 0.05, 0.26, 0xf0c030, 0.24, 0.8, 0, 6)
  },
  // Крислатий капелюх берсальєра з пір'ям збоку
  bersagliere(h) {
    h.cyl(0.5, 0.5, 0.05, DARK, 0, 0.2, 0, 12).rotation.x = 0.14
    h.dome(0.31, DARK, 0, 0.2, 0)
    for (const [x, y, r] of [[0.08, 0.42, 0.15], [-0.08, 0.34, 0.19], [-0.24, 0.18, 0.18], [-0.34, -0.02, 0.14]]) h.ball(r, 0x5a5a5a, x, y, 0.46)
    h.ball(0.09, 0xd23a28, 0.24, 0.34, 0.3)
  },
  // Феска з китицею
  fez(h) {
    h.cyl(0.25, 0.33, 0.46, 0xc62f22, 0, 0.36, 0)
    h.box(0.04, 0.34, 0.06, 0x2e2e2e, -0.24, 0.46, 0.16)
    h.ball(0.07, 0x2e2e2e, -0.26, 0.26, 0.18)
  },
  // Папаха
  papakha(h) {
    h.cyl(0.43, 0.38, 0.42, 0xa08a66, 0, 0.32, 0, 9)
    h.cyl(0.36, 0.42, 0.07, 0x8c7753, 0, 0.55, 0, 9)
    h.ball(0.07, GOLD, 0.4, 0.34, 0)
  }
}

/** Вигляд піхотинця: убір, штани, довжина шинелі, жест у спокої (кут правої руки) і деталі */
const LOOKS = {
  GBR: { hat: 'cap', trousers: KHAKI, coat: 0.5, arm: 2.5, extra: (b) => { b.box(0.2, 0.36, 0.5, KHAKI, -0.36, 1.12, 0); b.box(0.1, 0.12, 0.8, 0xb09a62, 0.05, 0.78, 0); moustache(b, 0x9a5a2a) } },
  FRA: { hat: 'kepi', trousers: 0xd23a28, coat: 0.72, arm: 2.9, extra: (b) => { b.box(0.22, 0.4, 0.5, DARK, -0.38, 1.12, 0); b.cyl(0.1, 0.1, 0.56, 0xb08c50, -0.38, 1.4, 0).rotation.x = Math.PI / 2; moustache(b, 0x4a2c14) } },
  GER: { hat: 'pickelhaube', trousers: SHADE, coat: 0.56, arm: 1.5, extra: (b) => { b.box(0.24, 0.42, 0.52, 0x8a5c30, -0.38, 1.1, 0); for (const y of [0.92, 1.1, 1.28]) b.ball(0.045, GOLD, 0.33, y, 0) } },
  AUH: { hat: 'shako', trousers: SHADE, coat: 0.5, arm: 2.2, extra: (b) => { for (const y of [0.95, 1.1, 1.25]) b.box(0.06, 0.05, 0.42, GOLD, 0.31, y, 0); b.box(0.2, 0.36, 0.46, LEATHER, -0.36, 1.12, 0); moustache(b, 0x3a2412) } },
  ITA: { hat: 'bersagliere', trousers: SHADE, coat: 0.46, arm: 2.7, extra: (b) => { b.box(0.62, 0.12, 0.72, 0xd23a28, 0, 1.36, 0); b.cyl(0.42, 0.5, 0.42, SHADE, -0.12, 1.12, 0, 7) } },
  OTT: { hat: 'fez', trousers: 0xa08458, coat: 0.5, arm: 2.4, extra: (b) => { b.cyl(0.37, 0.38, 0.2, 0xc62f22, 0, 0.76, 0, 8); moustache(b, 0x2e1c10); b.box(0.06, 0.08, 0.74, LEATHER, 0.3, 1.1, 0).rotation.x = 0.7 } },
  RUS: { hat: 'papakha', trousers: DARK, coat: 0.95, arm: 1.9, extra: (b) => { b.cyl(0.1, 0.1, 1.25, 0xa89470, 0, 1.12, 0, 7).rotation.x = 0.75; b.ball(0.2, 0x7a4c26, 0.2, 1.46, 0) } }
}

function moustache(b, color) { b.box(0.08, 0.07, 0.3, color, 0.3, 1.6, 0) }

/** Гвинтівка вздовж y з центром у (0,0): приклад унизу, багнет угорі */
function rifle(parent, x, y, z) {
  const r = parent.kit(x, y, z)
  r.box(0.1, 1.15, 0.09, WOOD, 0, -0.1, 0)
  r.box(0.18, 0.34, 0.1, WOOD, -0.05, -0.62, 0)
  r.cyl(0.035, 0.035, 0.5, DARK, 0, 0.7, 0, 5)
  r.cone(0.035, 0.4, 0xd8d8d8, 0, 0.9, 0, 4)
  return r
}

/** Пози: 0–3 спокій (стоїть, перевів подих, озирнувся, жест), 4–7 крок маршу */
export function soldier(power, frame) {
  const look = LOOKS[power]
  const g = new Kit()
  const walk = frame >= 4
  const swing = walk ? [1, 0, -1, 0][frame - 4] : 0
  const passing = walk && swing === 0
  const body = g.kit(0, passing ? 0.09 : frame === 1 ? 0.04 : 0, 0)
  for (const side of [-1, 1]) {
    const leg = g.kit(0, 0.72, side * 0.17)
    leg.box(0.25, 0.6, 0.23, look.trousers, 0, -0.32, 0)
    leg.box(0.36, 0.2, 0.25, LEATHER, 0.05, -0.62, 0)
    leg.rotation.z = side * swing * 0.75
    // Нога, що проходить повз опорну, піднята й зігнута вперед
    if (passing && side === (frame === 5 ? 1 : -1)) { leg.position.y += 0.2; leg.rotation.z = 0.35 }
  }
  body.cyl(0.3, 0.34, 0.76, COAT, 0, 1.04, 0, 8)
  body.cyl(0.34, 0.4, look.coat * 0.55, COAT, 0, 0.72 - look.coat * 0.14, 0, 8)
  body.cyl(0.355, 0.355, 0.09, LEATHER, 0, 0.78, 0, 8)
  look.extra(body)
  const head = body.kit(0, 1.7, 0)
  head.ball(0.3, SKIN, 0, 0, 0)
  HATS[look.hat](head)
  if (frame === 2) head.rotation.y = -0.9
  if (frame === 3) head.rotation.y = 0.35
  const arm = (side) => {
    const a = body.kit(0, 1.34, side * 0.39)
    a.box(0.2, 0.52, 0.19, COAT, 0, -0.22, 0)
    a.ball(0.11, SKIN, 0, -0.52, 0)
    return a
  }
  // Ліва рука (від глядача) махає в кроці, а в спокої робить жест держави
  const left = arm(-1)
  left.rotation.z = walk ? swing * 0.7 : frame === 3 ? look.arm : 0.05
  const right = arm(1)
  if (walk) {
    right.rotation.z = 1.1
    rifle(body, -0.12, 1.45, 0.44).rotation.z = 0.42 // на плечі
  } else {
    right.rotation.z = 0.35
    rifle(body, 0.2, frame === 1 ? 0.86 : 0.88, 0.62)
  }
  if (walk) body.rotation.z = -0.07
  g.rotation.y = walk ? -0.6 : -1.0 // у спокої обличчям до гравця, у марші вздовж дороги
  return g
}
