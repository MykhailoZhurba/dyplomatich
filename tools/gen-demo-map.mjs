// Генерує демонстраційну карту maps/demo/map.json (сітка 7x7). Запуск: node tools/gen-demo-map.mjs
import { writeFileSync } from 'node:fs'
import { URL } from 'node:url'

const COLS = 7
// Номери рядків лишаються старими (0 море, 1 узбережжя, 2 суходіл), нові 3 (море) і 4 (узбережжя) малюємо зверху.
// Зверху вниз: 4, 3, 0, 1, 2.
// Ряди 5 і 6 (суходіл) додано знизу.
const ORDER = [4, 3, 0, 1, 2, 5, 6]
const ROWS = ORDER.length
const SIZE = 140
const id = (c, r) => `c${c}${r}`
const provinces = []
const geometry = {}
const armyEdges = []
const fleetEdges = []
const type = (r) => (r === 0 || r === 3 ? 'water' : r === 4 || r === 1 ? 'coast' : 'land')
const scs = { c01: 'P', c12: 'P', c21: null, c32: 'Q', c41: 'Q', c24: null, c25: null, c26: null, c05: null, c65: null }

for (const r of ORDER) {
  for (let c = 0; c < COLS; c++) {
    const x = c * SIZE
    const y = ORDER.indexOf(r) * SIZE
    const pid = id(c, r)
    const t = type(r)
    const owner = t === 'water' || scs[pid] === null ? undefined : c <= 1 ? 'P' : c >= 3 ? 'Q' : undefined
    provinces.push({
      id: pid,
      name: t === 'water' ? `Море ${c + 1 + (r === 3 ? COLS : 0)}` : `Прова ${pid}`,
      nameEn: t === 'water' ? `Sea ${c + 1 + (r === 3 ? COLS : 0)}` : `Prov ${pid}`,
      type: t,
      supplyCenter: pid in scs,
      ...(owner ? { initialOwner: owner } : {})
    })
    geometry[pid] = {
      path: `M${x} ${y}H${x + SIZE}V${y + SIZE}H${x}Z`,
      label: [x + SIZE / 2, y + 22],
      unit: [x + SIZE / 2, y + SIZE / 2 + 12],
      sc: [x + SIZE - 22, y + SIZE - 22]
    }
    if (c + 1 < COLS) {
      const n = id(c + 1, r)
      if (t === 'water') fleetEdges.push([pid, n])
      else armyEdges.push([pid, n])
      if (t === 'coast') fleetEdges.push([pid, n])
    }
    const below = ORDER[ORDER.indexOf(r) + 1]
    if (below !== undefined) {
      const n = id(c, below)
      const b = type(below)
      if (t !== 'water' && b !== 'water') armyEdges.push([pid, n])
      if ((t === 'water' && b !== 'land') || (b === 'water' && t !== 'land')) fleetEdges.push([pid, n])
    }
  }
}

const map = {
  id: 'demo',
  powers: ['P', 'Q'],
  provinces,
  armyEdges,
  fleetEdges,
  startUnits: [
    { owner: 'P', type: 'army', at: 'c01' },
    { owner: 'P', type: 'army', at: 'c12' },
    { owner: 'Q', type: 'army', at: 'c32' },
    { owner: 'Q', type: 'fleet', at: 'c40' }
  ]
}
const view = {
  width: COLS * SIZE,
  height: ROWS * SIZE,
  powers: { P: { name: 'Синя', nameEn: 'Blue', color: '#4f8fe0' }, Q: { name: 'Червона', nameEn: 'Red', color: '#e0605a' } },
  geometry
}
writeFileSync(new URL('../maps/demo/map.json', import.meta.url), JSON.stringify(map, null, 2) + '\n')
writeFileSync(new URL('../maps/demo/view.json', import.meta.url), JSON.stringify(view, null, 2) + '\n')
