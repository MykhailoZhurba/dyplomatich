import { describe, expect, it } from 'vitest'
import { buildMap } from './map'
import { findLimitResult, findWinner, scCount } from './resolve/victory'
import type { Alliance, GameState, PowerId } from './types'

const POWERS = Array.from({ length: 16 }, (_, i) => `P${String(i).padStart(2, '0')}`)
/** Карта з 24 ЦС і стількома державами, скільки треба: для перемоги важливі лише власники */
const mapOf = (n: number) => buildMap({
  id: 'v', powers: POWERS.slice(0, n), armyEdges: [], fleetEdges: [], startUnits: [],
  provinces: Array.from({ length: 24 }, (_, i) => ({ id: `c${i}`, name: `c${i}`, type: 'land' as const, supplyCenter: true }))
})
const allied = (pairs: [PowerId, PowerId][]): Alliance[] => pairs.map(([a, b]) => ({ a, b, announced: false }))
const pairsOf = (xs: PowerId[]) => xs.flatMap((a, i) => xs.slice(i + 1).map((b): [PowerId, PowerId] => [a, b]))

/** Правило 2.8 «в лоб»: усі підмножини держав, де кожна в союзі з кожною. Годиться лише для кількох держав */
function bruteForce(powers: PowerId[], pairs: [PowerId, PowerId][], sc: (p: PowerId) => number) {
  const has = (x: PowerId, y: PowerId) => pairs.some(([a, b]) => (a === x && b === y) || (a === y && b === x))
  const sets = Array.from({ length: (1 << powers.length) - 1 }, (_, m) => powers.filter((_, i) => (m + 1) & (1 << i)))
    .filter((s) => pairsOf(s).every(([a, b]) => has(a, b)))
  const sum = (g: PowerId[]) => g.reduce((n, p) => n + sc(p), 0)
  const best = Math.max(...sets.map(sum))
  const top = sets.filter((g) => sum(g) === best)
  const widest = top.reduce((a, b) => (b.length > a.length ? b : a))
  return { best, widest, clear: top.every((g) => g.every((p) => widest.includes(p))), shared: powers.filter((p) => top.some((g) => g.includes(p))) }
}

describe('набори прямих союзників', () => {
  it('переможець і підсумок за лімітом ті самі, що й за повним перебором', () => {
    const map = mapOf(6)
    let seed = 7
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    let wins = 0
    let draws = 0
    for (let k = 0; k < 400; k++) {
      const density = rnd()
      const pairs = pairsOf(map.powers).filter(() => rnd() < density)
      const owners: GameState['owners'] = Object.fromEntries(Object.keys(map.provinces).map((id) => [id, rnd() < 0.15 ? null : map.powers[Math.floor(rnd() ** 2 * 6)]!]))
      const eliminated = map.powers.filter(() => rnd() < 0.1)
      const alive = map.powers.filter((p) => !eliminated.includes(p))
      if (!alive.length) continue
      const state = { owners, eliminated, alliances: allied(pairs), turn: 4, options: { turnLimit: 4 } }
      const ref = bruteForce(alive, pairs, (p) => scCount(map, owners, p))
      const winner = findWinner(map, { ...state, victoryMode: 'majority' })
      expect(winner).toEqual(ref.best * 2 > 24 && ref.clear ? ref.widest : [])
      expect(findLimitResult(map, state)).toEqual(ref.clear ? { winners: ref.widest, drawn: false } : { winners: ref.shared, drawn: true })
      expect(findWinner(map, { ...state, victoryMode: 'last' })).toEqual(pairsOf(alive).every(([a, b]) => pairs.some(([x, y]) => x === a && y === b)) ? alive : [])
      if (winner.length) wins++
      if (!ref.clear) draws++
    }
    // приклади справді різні, а не самі порожні
    expect(wins).toBeGreaterThan(50)
    expect(draws).toBeGreaterThan(20)
  })

  it('16 держав у спільному союзі рахуються миттєво, хоч підмножин у них 65 тисяч', () => {
    const map = mapOf(16)
    const owners = Object.fromEntries(Object.keys(map.provinces).map((id, i) => [id, map.powers[i % 16]!]))
    const t = performance.now()
    expect(findWinner(map, { owners, eliminated: [], victoryMode: 'majority', alliances: allied(pairsOf(map.powers)) })).toEqual(map.powers)
    expect(performance.now() - t).toBeLessThan(500)
  })
})
