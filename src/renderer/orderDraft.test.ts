import { describe, expect, it } from 'vitest'
import { buildMap, createGame, type MapDef } from '../core'
import europeDef from '../../maps/europe/map.json'
import { buildSlots, formStatus } from '../core'
import { applyMovePhase } from '../core'
import { moveIntoOwn, ownNeighbors, pickOwnProvince, convoyChain, buildDraftKey, buildsFromDraft, convoyDestinations, defaultOrder, draftFromBuilds, moveOptions, orderKinds, relocateOptions, supportableUnits, withConvoys } from './orderDraft'
import { demoMap } from './mapData'

describe('чернетка наказів', () => {
  const state = createGame(demoMap)
  const unit = (id: string) => state.units.find((u) => u.id === id)!

  it('армія на узбережжі може іти в сусідів і конвоєм в інші прибережні провінції', () => {
    const opts = moveOptions(demoMap, unit('u1'), state.units) // армія P у c01
    expect(opts).toContain('c11')
    expect(opts).not.toContain('c00') // море
  })

  it('мув не пропонує провінцію зі своїм юнітом', () => {
    const army = unit('u1')
    const blocker = { ...army, id: 'x1', at: 'c11' }
    expect(moveOptions(demoMap, army, [army, blocker])).not.toContain('c11')
  })

  it('переміщення пропонує лише провінції, куди можна зайти без атаки', () => {
    const army = unit('u1') // армія P у c01
    const own = { ...army, id: 'x1', at: 'c11' }
    const enemy = { ...army, id: 'x2', owner: 'other', at: 'c11' }
    expect(relocateOptions(demoMap, army, [army])).toContain('c11')
    expect(relocateOptions(demoMap, army, [army, own])).not.toContain('c11') // свій стоїть
    expect(relocateOptions(demoMap, army, [army, own], { x1: { type: 'relocate', unit: 'x1', to: 'c01' } })).toContain('c11') // свій іде геть: ланцюг
    expect(relocateOptions(demoMap, army, [army, enemy])).not.toContain('c11')
    expect(relocateOptions(demoMap, army, [army, enemy], {}, () => true)).toContain('c11') // союзник
  })

  it('мув у свою провінцію: переміщення, якщо сусід іде геть, інакше підказка', () => {
    const army = unit('u1') // у c01, сусід c11
    const own = { ...army, id: 'x1', at: 'c11' }
    const units = [army, own]
    expect(moveIntoOwn(demoMap, army, 'c11', units)).toBe('blocked')
    expect(moveIntoOwn(demoMap, army, 'c11', units, { x1: { type: 'move', unit: 'x1', to: 'c01' } })).toBe('relocate')
    expect(moveIntoOwn(demoMap, army, 'c11', [army])).toBeNull() // там нікого
    expect(ownNeighbors(demoMap, army, units)).toEqual(['c11'])
    expect(ownNeighbors(demoMap, army, [army])).toEqual([])
  })

  it('клік по своїй провінції ніколи не дає мув', () => {
    const army = unit('u1')
    const own = { ...army, id: 'x1', at: 'c11' }
    const blocked = pickOwnProvince(demoMap, army, 'c11', [army, own], {})
    expect(blocked).toEqual({ order: null, notice: 'order.ownBlocked' })
    const ok = pickOwnProvince(demoMap, army, 'c11', [army, own], { x1: { type: 'relocate', unit: 'x1', to: 'c01' } })
    expect(ok).toEqual({ order: { type: 'relocate', unit: 'u1', to: 'c11' }, notice: 'order.ownReplaced' })
  })

  it('флот ходить лише в сусідні вузли', () => {
    expect(moveOptions(demoMap, unit('u4'), state.units).sort()).toEqual(['c30', 'c41', 'c43', 'c50'])
  })

  it('сапмув можна дати лише своїм і союзним юнітам', () => {
    const u1 = unit('u1')
    const other = state.units.find((u) => u.owner !== u1.owner)!
    const own = state.units.filter((u) => u.owner === u1.owner && u.id !== u1.id).map((u) => u.id)
    expect(supportableUnits(state.units, u1, (a, b) => a === b).map((u) => u.id)).toEqual(own)
    expect(supportableUnits(state.units, u1, () => true).map((u) => u.id)).toContain(other.id)
    expect(supportableUnits(state.units, u1, () => true).map((u) => u.id)).not.toContain('u1')
  })

  it('місця для висадки конвоєм це прибережні провінції', () => {
    expect(convoyDestinations(demoMap)).toHaveLength(14)
  })

  describe('чернетка будівництва', () => {
    const europe = buildMap(europeDef as MapDef)
    const key = (p: string) => buildDraftKey('RUS', p)

    it('армія й флот на берегу, який вибрав гравець', () => {
      const list = buildsFromDraft(europe, { [key('petersburg')]: 'fleet:petersburg/w2c', [key('moscow')]: 'army' })
      expect(list).toEqual(expect.arrayContaining([
        { owner: 'RUS', type: 'fleet', at: 'petersburg/w2c' },
        { owner: 'RUS', type: 'army', at: 'moscow' }
      ]))
      expect(list).toHaveLength(2)
    })

    it('відкидає флот на суходолі, чужий берег і порожній вибір', () => {
      expect(buildsFromDraft(europe, {
        [key('moscow')]: 'fleet:moscow',
        [key('petersburg')]: 'fleet:petersburg/nc',
        [key('warsaw')]: ''
      })).toEqual([])
    })

    it('чернетка з уже здано́го ФОРМУ відновлюється без втрат', () => {
      const builds = [{ owner: 'RUS', type: 'fleet' as const, at: 'petersburg/wc' }, { owner: 'RUS', type: 'army' as const, at: 'moscow' }]
      expect(buildsFromDraft(europe, draftFromBuilds(builds))).toEqual(builds)
    })
  })

  it('на старті будувати нікуди: ЦС зайняті або чужі, а ліміт повний', () => {
    expect(buildSlots(demoMap, state, 'P')).toEqual([])
    expect(formStatus(state, 'P')).toEqual({ limit: 2, units: 2, room: 0, excess: 0 })
  })

  it('вільний рідний ЦС стає місцем будівництва', () => {
    const s = { ...state, units: state.units.filter((u) => u.id !== 'u1'), scSnapshot: { P: 2, Q: 2 } }
    expect(buildSlots(demoMap, s, 'P')).toEqual(['c01'])
    expect(formStatus(s, 'P').room).toBe(1)
  })

  describe('автоматичний конвой', () => {
    // Армія Q у c41 (узбережжя). Два моря: c40 межує з c41, c43 межує з c40 і з північним берегом c44
    const army = { id: 'a', owner: 'Q', type: 'army' as const, at: 'c41', name: 'x' }
    const fleet = { id: 'f', owner: 'Q', type: 'fleet' as const, at: 'c40', name: 'x' }
    const fleet2 = { id: 'g', owner: 'Q', type: 'fleet' as const, at: 'c43', name: 'x' }
    const units = [army, fleet, fleet2]

    it('без флотів на шляху далекі прибережні провінції не пропонуються', () => {
      const opts = moveOptions(demoMap, army, [army])
      expect(opts).not.toContain('c44')
      expect(opts).toContain('c51')
    })

    it('з флотом у морі між берегами ціль з’являється, і Конвой додається сам', () => {
      expect(moveOptions(demoMap, army, units)).toContain('c44')
      const orders = withConvoys(demoMap, units, [{ type: 'move', unit: 'a', to: 'c44' }])
      expect(orders).toContainEqual({ type: 'convoy', unit: 'f', army: 'a', to: 'c44' })
      expect(orders).toContainEqual({ type: 'convoy', unit: 'g', army: 'a', to: 'c44' })
    })

    it('зайнятий іншим наказом флот не бере участі', () => {
      const busy = { g: { type: 'move' as const, unit: 'g', to: 'c42' } }
      expect(convoyChain(demoMap, army, 'c44', units, busy)).toBeNull()
    })

    it('армія справді перепливає з авто-конвоєм', () => {
      const s = { ...state, units }
      const orders = withConvoys(demoMap, units, [{ type: 'move', unit: 'a', to: 'c44' }])
      const { state: next } = applyMovePhase(demoMap, s, orders)
      expect(next.units.find((u) => u.id === 'a')?.at).toBe('c44')
    })
  })
})

describe('доступні типи наказу', () => {
  const state = createGame(demoMap)

  it('конвой пропонується лише флоту в морі, переміщення лише коли є куди', () => {
    const fleet = state.units.find((u) => u.type === 'fleet')!
    const army = state.units.find((u) => u.type === 'army')!
    expect(orderKinds(demoMap, state.units, army, 'hold')).not.toContain('convoy')
    expect(orderKinds(demoMap, state.units, army, 'hold')).toContain('relocate')
    const atSea = { ...fleet, at: 'c00' }
    expect(orderKinds(demoMap, [atSea, army], atSea, 'hold')).toContain('convoy')
    expect(orderKinds(demoMap, [atSea], atSea, 'hold')).not.toContain('convoy') // армії немає
    // уже обраний тип лишається в списку
    expect(orderKinds(demoMap, state.units, army, 'convoy')).toContain('convoy')
  })

  it('типовий наказ бере першу допустиму ціль', () => {
    const army = state.units.find((u) => u.type === 'army')!
    const order = defaultOrder(demoMap, state.units, army, 'move')
    expect(order).toMatchObject({ type: 'move', unit: army.id })
    expect(moveOptions(demoMap, army, state.units)).toContain((order as { to: string }).to)
    expect(defaultOrder(demoMap, state.units, army, 'supportMove')).toEqual({ type: 'supportMove', unit: army.id, target: '' })
  })
})
