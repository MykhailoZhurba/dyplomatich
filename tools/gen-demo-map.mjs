// Генерує демонстраційну карту maps/demo/map.json (сітка 5x3). Запуск: node tools/gen-demo-map.mjs
import { writeFileSync } from 'node:fs'
import { URL } from 'node:url'

const COLS = 5
const ROWS = 3
const SIZE = 140
const id = (c, r) => `c${c}${r}`
const provinces = []
const geometry = {}
const armyEdges = []
const fleetEdges = []
const type = (r) => (r === 0 ? 'water' : r === 1 ? 'coast' : 'land')
const scs = { c01: 'P', c12: 'P', c21: null, c32: 'Q', c41: 'Q' }

for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const x = c * SIZE
    const y = r * SIZE
    const pid = id(c, r)
    const t = type(r)
    const owner = t === 'water' ? undefined : c <= 1 ? 'P' : c >= 3 ? 'Q' : undefined
    provinces.push({
      id: pid,
      name: t === 'water' ? `Море ${c + 1}` : `Прова ${pid}`,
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
    if (r + 1 < ROWS) {
      const n = id(c, r + 1)
      if (t === 'water') fleetEdges.push([pid, n])
      else armyEdges.push([pid, n])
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
  powers: { P: { name: 'Синя', color: '#4a7bd0' }, Q: { name: 'Червона', color: '#d0584a' } },
  geometry
}
writeFileSync(new URL('../maps/demo/map.json', import.meta.url), JSON.stringify(map, null, 2) + '\n')
writeFileSync(new URL('../maps/demo/view.json', import.meta.url), JSON.stringify(view, null, 2) + '\n')
