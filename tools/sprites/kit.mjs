// Спільні цеглинки low-poly моделей. Виконується в браузері (див. ../render-sprites.mjs).
//
// Правило кольорів для юнітів: нейтрально-сірі деталі гра тонує кольором держави, а «теплі» (червоного більше, ніж
// синього: шкіра, дерево, золото, хакі, червоні штани) лишаються як є. Тому синіх чи зелених деталей на юнітах немає.
import * as T from '/three.module.js'

export { T }

const cache = new Map()
/** Матовий гранований матеріал; однакові кольори ділять один матеріал */
export function mat(color, opacity = 1) {
  const key = `${color}-${opacity}`
  if (!cache.has(key)) cache.set(key, new T.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, transparent: opacity < 1, opacity }))
  return cache.get(key)
}

/** Група з короткими методами: кожен додає деталь із центром (чи низом, де сказано) у (x, y, z) і повертає її */
export class Kit extends T.Group {
  put(geo, color, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(geo, typeof color === 'number' ? mat(color) : color)
    m.position.set(x, y, z)
    this.add(m)
    return m
  }
  box(w, h, d, color, x, y, z) { return this.put(new T.BoxGeometry(w, h, d), color, x, y, z) }
  cyl(top, bottom, h, color, x, y, z, n = 10) { return this.put(new T.CylinderGeometry(top, bottom, h, n), color, x, y, z) }
  ball(r, color, x, y, z) { return this.put(new T.SphereGeometry(r, 10, 8), color, x, y, z) }
  /** Півкуля з низом у y */
  dome(r, color, x, y, z) { return this.put(new T.SphereGeometry(r, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), color, x, y, z) }
  cone(r, h, color, x, y, z, n = 10) { return this.put(new T.ConeGeometry(r, h, n), color, x, y + h / 2, z) }
  /** Чотирисхилий дах w × d з низом у y */
  hip(w, d, h, color, x, y, z) {
    const geo = new T.ConeGeometry(Math.SQRT1_2, 1, 4)
    geo.rotateY(Math.PI / 4)
    const m = this.put(geo, color, x, y + h / 2, z)
    m.scale.set(w * 1.12, h, d * 1.12)
    return m
  }
  /** Двосхилий дах: гребінь уздовж x (або вздовж z) */
  gable(w, d, h, color, x, y, z, alongZ = false) {
    const [len, span] = alongZ ? [d, w] : [w, d]
    const s = new T.Shape([new T.Vector2(-span / 2 - 0.06, 0), new T.Vector2(span / 2 + 0.06, 0), new T.Vector2(0, h)])
    const geo = new T.ExtrudeGeometry(s, { depth: len + 0.08, bevelEnabled: false })
    geo.translate(0, 0, -(len + 0.08) / 2)
    if (!alongZ) geo.rotateY(Math.PI / 2)
    return this.put(geo, color, x, y, z)
  }
  /** Цибулина з низом у y */
  onion(r, color, x, y, z) {
    const pts = [[0.55, 0], [0.95, 0.35], [1, 0.65], [0.75, 1.1], [0.25, 1.6], [0.02, 2.2]].map(([a, b]) => new T.Vector2(a * r, b * r))
    return this.put(new T.LatheGeometry(pts, 10), color, x, y, z)
  }
  kit(x = 0, y = 0, z = 0) {
    const k = new Kit()
    k.position.set(x, y, z)
    this.add(k)
    return k
  }
}
