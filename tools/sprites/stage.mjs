// Сцена, світло й камера: малює модель (для юнітів смугу з 8 кадрів) і повертає PNG як data URL
import { T } from './kit.mjs'
import { soldier } from './soldiers.mjs'
import { ship } from './ships.mjs'
import { CITIES, city } from './cities.mjs'

const POWERS = ['GBR', 'FRA', 'GER', 'AUH', 'ITA', 'OTT', 'RUS']
/** Кадри юніта: 4 спокою й 4 руху (той самий порядок знає src/renderer/unitArt.ts) */
const FRAMES = 8
/** Розмір кадру в пікселях, піввисота кадру й центр камери за y у світових одиницях */
const KINDS = {
  units: { size: 112, half: 1.62, y: 1.28 },
  ships: { size: 192, half: 3.15, y: 0.75 },
  cities: { size: 192, half: 3.15, y: 1.0 }
}

export const names = () => [...POWERS.map((p) => `units/${p}`), ...POWERS.map((p) => `ships/${p}`), ...Object.keys(CITIES).map((c) => `cities/${c}`)]

const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setClearColor(0x000000, 0)

export function render(name) {
  const [kind, id] = name.split('/')
  const { size, half, y } = KINDS[kind]
  const frames = kind === 'cities' ? 1 : FRAMES
  renderer.setSize(size, size)
  const cam = new T.OrthographicCamera(-half, half, half, -half, 0.1, 100)
  cam.position.set(0, y + 9, 14)
  cam.lookAt(0, y, 0)
  const sheet = document.createElement('canvas')
  sheet.width = size * frames
  sheet.height = size
  const ctx = sheet.getContext('2d')
  for (let f = 0; f < frames; f++) {
    const scene = new T.Scene()
    const sun = new T.DirectionalLight(0xffffff, 2.3)
    sun.position.set(-5, 8, 7)
    scene.add(sun, new T.AmbientLight(0xffffff, 1.1), kind === 'units' ? soldier(id, f) : kind === 'ships' ? ship(id, f) : city(id))
    renderer.render(scene, cam)
    ctx.drawImage(renderer.domElement, f * size, 0)
  }
  return sheet.toDataURL('image/png')
}
