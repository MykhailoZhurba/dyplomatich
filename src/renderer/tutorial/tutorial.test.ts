import { describe, expect, it } from 'vitest'
import type { GameState, Order } from '../../core'
import { applyFormPhase, applyMovePhase, applyPaintPhase, buildSlots, formStatus, provOf, validateOrder } from '../../core'
import { MAPS } from '../../shared/maps'
import { en } from '../i18n/en'
import { uk } from '../i18n/uk'
import { buildsFromDraft, moveOptions, relocateOptions, withConvoys, type BuildDraft } from '../orderDraft'
import { calmBotOrders, CALM_TURNS, TUTORIAL_LANDING, TUTORIAL_POWER, tutorialFits, tutorialStart } from './start'
import { nextIndex, paintedProvinces, resultLine, STEPS, stepKey, tutorialTargets, type StepId, type TutorialCtx } from './steps'

const map = MAPS['europe']!.map
const army = (s: GameState) => s.units.find((u) => u.owner === TUTORIAL_POWER && u.type === 'army')!
const ctxOf = (state: GameState, extra: Partial<TutorialCtx> = {}): TutorialCtx => ({
  map, state, power: TUTORIAL_POWER, drafts: {}, selected: null, builds: {}, log: [], ...extra
})
const indexOf = (id: StepId): number => STEPS.findIndex((s) => s.id === id)

describe('стартова позиція навчання', () => {
  const start = tutorialStart(map)
  const t = tutorialTargets(ctxOf(start))

  it('карта Європи підходить, демо й чужі карти ні', () => {
    expect(tutorialFits(map)).toBe(true)
    expect(tutorialFits(MAPS['demo']!.map)).toBe(false)
  })

  it('Британія має армію й два флоти, інші держави стартують як завжди', () => {
    const mine = start.units.filter((u) => u.owner === TUTORIAL_POWER)
    expect(mine.map((u) => u.type).sort()).toEqual(['army', 'fleet', 'fleet'])
    for (const p of map.powers.filter((x) => x !== TUTORIAL_POWER)) {
      expect(start.units.filter((u) => u.owner === p)).toHaveLength(map.startUnits.filter((u) => u.owner === p).length)
    }
    expect(new Set(start.units.map((u) => u.id)).size).toBe(start.units.length)
  })

  it('конвой готовий: флот у морі біля армії, посадка на порожню нейтральну Ірландію', () => {
    expect(map.provinces[provOf(t.seaFleet!.at)]?.type).toBe('water')
    expect(t.landing).toBe(TUTORIAL_LANDING)
    expect(moveOptions(map, t.army!, start.units)).toContain(TUTORIAL_LANDING)
    expect(start.owners[TUTORIAL_LANDING]).toBeNull()
  })

  it('у першому ФОРМІ є що будувати: ліміт 4, юнітів 3, вільні рідні ТЦК є', () => {
    expect(formStatus(start, TUTORIAL_POWER)).toMatchObject({ limit: 4, units: 3, room: 1 })
    expect(buildSlots(map, start, TUTORIAL_POWER).length).toBeGreaterThan(0)
  })

  it('кроки мають на чому відбутися: сапхолд, переміщення й мув для порту', () => {
    expect(validateOrder(map, t.portFleet!, { type: 'supportHold', unit: t.portFleet!.id, target: t.army!.id }, new Map(start.units.map((u) => [u.id, u])))).toBeNull()
    expect(relocateOptions(map, t.army!, start.units).length).toBeGreaterThan(0)
    expect(moveOptions(map, t.portFleet!, start.units).length).toBeGreaterThan(0)
  })
})

describe('спокійні боти', () => {
  const start = tutorialStart(map)
  const ger = start.units.find((u) => u.owner === 'GER')!
  const brit = (to: string): Order => ({ type: 'move', unit: ger.id, to })

  it('у перші ходи напад на британську провінцію чи посадочну стає «стоїть»', () => {
    for (const to of ['london', 'liverpool', TUTORIAL_LANDING, 'wales']) {
      expect(calmBotOrders(start, TUTORIAL_POWER, [brit(to)])).toEqual([{ type: 'hold', unit: ger.id }])
    }
  })

  it('інші накази ботів і накази людини лишаються', () => {
    const mine = army(start)
    const orders: Order[] = [brit('hamburg'), { type: 'move', unit: mine.id, to: 'london' }]
    expect(calmBotOrders(start, TUTORIAL_POWER, orders)).toEqual(orders)
  })

  it('після навчальних ходів боти вільні', () => {
    const later = { ...start, turn: CALM_TURNS + 1 }
    expect(calmBotOrders(later, TUTORIAL_POWER, [brit('london')])).toEqual([brit('london')])
  })
})

describe('машина кроків', () => {
  const start = tutorialStart(map)
  const x = tutorialTargets(ctxOf(start))
  const port = x.portFleet!
  const sea = x.seaFleet!
  const arm = x.army!
  const fresh = (drafts: Record<string, Order> = {}, selected: string | null = null) => ctxOf(start, { drafts, selected })
  const to = (id: StepId) => indexOf(id)

  it('кожен крок має текст у двох мовах, а його варіанти теж', () => {
    for (const s of STEPS) {
      for (const k of [`tutorial.${s.id}`, ...(s.id === 'paint' ? ['tutorial.paint.none'] : []), ...(s.id === 'build' ? ['tutorial.build.none'] : [])]) {
        expect(uk[k as keyof typeof uk], k).toBeTruthy()
        expect(en[k as keyof typeof en], k).toBeTruthy()
      }
    }
  })

  it('крок «вибрати юніт» чекає вибору', () => {
    expect(nextIndex(to('select'), fresh())).toBe(to('select'))
    expect(nextIndex(to('select'), fresh({}, port.id))).toBe(to('select') + 1)
  })

  it('мув, сапмув, сапхолд, переміщення й конвой зараховуються лише коли наказ справді можливий', () => {
    const move: Order = { type: 'move', unit: port.id, to: 'atlantic_n' }
    expect(nextIndex(to('move'), fresh())).toBe(to('move'))
    expect(nextIndex(to('move'), fresh({ [port.id]: move }))).toBe(to('move') + 1)
    // мув у не сусідню провінцію не рахується
    expect(nextIndex(to('move'), fresh({ [port.id]: { type: 'move', unit: port.id, to: 'moscow' } }))).toBe(to('move'))

    const sup: Order = { type: 'supportMove', unit: sea.id, target: port.id }
    expect(nextIndex(to('supportMove'), fresh({ [sea.id]: sup }))).toBe(to('supportMove'))
    expect(nextIndex(to('supportMove'), fresh({ [port.id]: move, [sea.id]: sup }))).toBe(to('supportMove') + 1)

    const hold: Order = { type: 'supportHold', unit: port.id, target: arm.id }
    expect(nextIndex(to('supportHold'), fresh({ [port.id]: hold }))).toBe(to('supportHold') + 1)
    expect(nextIndex(to('supportHold'), fresh({ [port.id]: hold, [arm.id]: { type: 'move', unit: arm.id, to: 'wales' } }))).toBe(to('supportHold'))

    expect(nextIndex(to('relocate'), fresh({ [arm.id]: { type: 'relocate', unit: arm.id, to: 'yorkshire' } }))).toBe(to('relocate') + 1)
    expect(nextIndex(to('convoy'), fresh({ [arm.id]: { type: 'move', unit: arm.id, to: 'yorkshire' } }))).toBe(to('convoy'))
    expect(nextIndex(to('convoy'), fresh({ [arm.id]: { type: 'move', unit: arm.id, to: TUTORIAL_LANDING } }))).toBe(to('convoy') + 1)
  })

  it('інформаційні кроки самі не рухаються, поки хід не зданий', () => {
    for (const id of ['welcome', 'hotkeys', 'result', 'paint', 'finish'] as const) expect(nextIndex(to(id), fresh())).toBe(to(id))
  })

  it('здача ходу без проходження кроків не зациклює навчання: усе до «результату» зараховується', () => {
    const after = { ...start, turn: 2 }
    let i = to('select')
    for (let n = 0; n < STEPS.length; n++) i = nextIndex(i, ctxOf(after))
    expect(i).toBe(to('result'))
  })

  it('повний прохід: накази, пофарбування Ірландії, ФОРМ з будівництвом', () => {
    const orders: Order[] = [
      { type: 'move', unit: arm.id, to: TUTORIAL_LANDING },
      { type: 'supportHold', unit: port.id, target: arm.id }
    ]
    let state: GameState = start
    let i = 0
    const go = (ctx: TutorialCtx) => { i = nextIndex(i, ctx) }
    const log: string[] = ['Пофарбування виконано', 'Хід 1: рухнулось 1, вибито 0']
    go(ctxOf(state)) // welcome: чекає «Далі»
    expect(i).toBe(0)
    i = to('submit')
    const res = applyMovePhase(map, state, withConvoys(map, state.units, orders))
    expect(res.state.units.find((u) => u.id === arm.id)?.at).toBe(TUTORIAL_LANDING)
    state = applyPaintPhase(map, res.state)
    expect(state.turn).toBe(2)
    expect(paintedProvinces(ctxOf(state))).toEqual([TUTORIAL_LANDING])
    go(ctxOf(state, { log }))
    expect(i).toBe(to('result'))
    expect(resultLine(log, ['Пофарбування виконано'])).toBe('Хід 1: рухнулось 1, вибито 0')
    expect(stepKey(STEPS[to('paint')]!, ctxOf(state))).toBe('tutorial.paint')

    i = to('turn2')
    state = applyMovePhase(map, state, []).state
    expect(state.phase).toBe('form')
    go(ctxOf(state))
    expect(i).toBe(to('build'))
    expect(stepKey(STEPS[to('build')]!, ctxOf(state))).toBe('tutorial.build')
    const slot = buildSlots(map, state, TUTORIAL_POWER)[0]!
    const builds: BuildDraft = { [`${TUTORIAL_POWER}:${slot}`]: 'army' }
    go(ctxOf(state, { builds }))
    expect(i).toBe(to('formSubmit'))
    state = applyFormPhase(map, state, { builds: buildsFromDraft(map, builds), disbands: [] })
    go(ctxOf(state))
    expect(state.turn).toBe(3)
    expect(i).toBe(to('finish'))
    expect(state.units.filter((u) => u.owner === TUTORIAL_POWER)).toHaveLength(4)
  })

  it('без пофарбованого й без місця для будівництва підставляються варіанти «нічого»', () => {
    expect(stepKey(STEPS[to('paint')]!, fresh())).toBe('tutorial.paint.none')
    const full = { ...start, phase: 'form' as const, units: [...start.units, { id: 'x', owner: TUTORIAL_POWER, type: 'army' as const, at: 'london', name: 'x' }] }
    expect(stepKey(STEPS[to('build')]!, ctxOf(full))).toBe('tutorial.build.none')
    expect(nextIndex(to('build'), ctxOf(full))).toBe(to('build') + 1)
  })
})
