import type { GameMap, GameState, Order, PowerId, Unit } from '../../core'
import { buildSlots, formStatus, homeScs, isConvoyMove, neighborProvinces, provOf, validateOrder } from '../../core'
import { buildsFromDraft, moveOptions, type BuildDraft } from '../orderDraft'
import { TUTORIAL_LANDING, tutorialStart } from './start'

/** Усе, що кроки бачать про гру: стан, чернетки, вибір і журнал */
export interface TutorialCtx {
  map: GameMap
  state: GameState
  power: PowerId
  drafts: Record<string, Order>
  selected: string | null
  builds: BuildDraft
  /** Журнал партії, найновіший рядок першим */
  log: string[]
}

export type StepId =
  | 'welcome' | 'select' | 'move' | 'supportMove' | 'supportHold' | 'relocate' | 'convoy' | 'hotkeys'
  | 'submit' | 'result' | 'paint' | 'turn2' | 'build' | 'formSubmit' | 'finish'

export interface TutorialStep {
  id: StepId
  /** Крок лише інформує: переходить кнопкою «Далі» (а `done`, якщо є, лише пропускає його, коли гра пішла далі) */
  manual?: boolean
  /** Крок не можна пропустити кнопкою: пропуск не мав би сенсу (здача ходу, ФОРМ) */
  noSkip?: boolean
  /** Виконано: крок сам переходить далі. Кроки вводу наказів без «Далі» мають лише `done` */
  done?: (c: TutorialCtx) => boolean
  /** Що підсвітити пульсом на карті: id провінцій і юнітів */
  highlight?: (c: TutorialCtx) => string[]
  /** Варіант тексту: ключ `tutorial.<id>.<variant>` замість `tutorial.<id>` */
  variant?: (c: TutorialCtx) => string | undefined
}

const own = (c: TutorialCtx): Unit[] => c.state.units.filter((u) => u.owner === c.power)

/** Конкретні юніти й провінція для підказок: армія, флот у порту, флот у морі біля армії, куди її перевезе конвой */
export interface TutorialTargets {
  army?: Unit
  portFleet?: Unit
  seaFleet?: Unit
  landing?: string
}

export function tutorialTargets(c: TutorialCtx): TutorialTargets {
  const mine = own(c)
  const army = mine.find((u) => u.type === 'army')
  const fleets = mine.filter((u) => u.type === 'fleet')
  const wet = (u: Unit) => c.map.provinces[provOf(u.at)]?.type === 'water'
  const seaFleet = army ? fleets.find((f) => wet(f) && neighborProvinces(c.map, f).includes(provOf(army.at))) : undefined
  const portFleet = fleets.find((f) => f !== seaFleet && !wet(f))
  const reach = army ? moveOptions(c.map, army, c.state.units, {}).filter((n) => !(c.map.armyAdj[army.at] ?? []).includes(n)) : []
  const landing = reach.includes(TUTORIAL_LANDING) ? TUTORIAL_LANDING : reach[0]
  return { ...(army ? { army } : {}), ...(portFleet ? { portFleet } : {}), ...(seaFleet ? { seaFleet } : {}), ...(landing ? { landing } : {}) }
}

/** Провінції без ТЦК, що стали вашими з початку навчання, тобто пофарбовані юнітами */
export function paintedProvinces(c: TutorialCtx): string[] {
  const start = tutorialStart(c.map).owners
  return Object.values(c.map.provinces).filter((p) => p.type !== 'water' && !p.supplyCenter && c.state.owners[p.id] === c.power && start[p.id] !== c.power).map((p) => p.id)
}

/** Перший рядок журналу, що не є службовим («Пофарбування виконано» тощо): підсумок ходу */
export const resultLine = (log: string[], service: string[]): string | undefined => log.find((l) => !service.includes(l))

/** Накази гравця, які рушій справді виконає (невалідні стають Hold) */
function valid(c: TutorialCtx): Order[] {
  const units = new Map(c.state.units.map((u) => [u.id, u]))
  return Object.values(c.drafts).filter((o) => {
    const u = units.get(o.unit)
    return u && u.owner === c.power && !validateOrder(c.map, u, o, units)
  })
}

/** Перший хід уже зданий: усі кроки вводу наказів вважаються пройденими, навіть якщо їх пропустили */
const afterFirstMove = (c: TutorialCtx): boolean => c.state.turn > 1 || c.state.phase !== 'move'
const or = (pred: (c: TutorialCtx) => boolean) => (c: TutorialCtx): boolean => afterFirstMove(c) || pred(c)
const ids = (...xs: (Unit | string | undefined)[]): string[] => xs.flatMap((x) => (x === undefined ? [] : [typeof x === 'string' ? x : x.id]))

export const STEPS: readonly TutorialStep[] = [
  { id: 'welcome', manual: true, highlight: (c) => homeScs(c.map, c.power).map((p) => p.id) },
  { id: 'select', done: or((c) => c.selected !== null), highlight: (c) => own(c).map((u) => u.id) },
  { id: 'move', done: or((c) => valid(c).some((o) => o.type === 'move' && !isConvoyMoveOf(c, o))), highlight: (c) => ids(tutorialTargets(c).portFleet) },
  {
    id: 'supportMove',
    done: or((c) => valid(c).some((o) => o.type === 'supportMove' && c.drafts[o.target]?.type === 'move')),
    highlight: (c) => own(c).filter((u) => c.drafts[u.id]?.type === 'move').map((u) => u.id)
  },
  {
    id: 'supportHold',
    done: or((c) => valid(c).some((o) => o.type === 'supportHold' && (c.drafts[o.target]?.type ?? 'hold') === 'hold')),
    highlight: (c) => ids(tutorialTargets(c).portFleet, tutorialTargets(c).army)
  },
  { id: 'relocate', done: or((c) => valid(c).some((o) => o.type === 'relocate')), highlight: (c) => ids(tutorialTargets(c).army) },
  {
    id: 'convoy',
    done: or((c) => valid(c).some((o) => o.type === 'convoy' || (o.type === 'move' && isConvoyMoveOf(c, o)))),
    highlight: (c) => ids(tutorialTargets(c).army, tutorialTargets(c).seaFleet, tutorialTargets(c).landing)
  },
  { id: 'hotkeys', manual: true, done: afterFirstMove },
  { id: 'submit', noSkip: true, done: afterFirstMove },
  { id: 'result', manual: true },
  { id: 'paint', manual: true, highlight: paintedProvinces, variant: (c) => (paintedProvinces(c).length ? undefined : 'none') },
  { id: 'turn2', noSkip: true, done: (c) => c.state.phase === 'form' || c.state.turn >= 3 },
  {
    id: 'build',
    done: (c) => {
      const { room } = formStatus(c.state, c.power)
      return c.state.turn >= 3 || room === 0 || buildSlots(c.map, c.state, c.power).length === 0 || buildsFromDraft(c.map, c.builds).length > 0
    },
    highlight: (c) => buildSlots(c.map, c.state, c.power),
    variant: (c) => (formStatus(c.state, c.power).room === 0 || buildSlots(c.map, c.state, c.power).length === 0 ? 'none' : undefined)
  },
  { id: 'formSubmit', noSkip: true, done: (c) => c.state.turn >= 3 },
  { id: 'finish', manual: true }
]

function isConvoyMoveOf(c: TutorialCtx, o: Order): boolean {
  const u = c.state.units.find((x) => x.id === o.unit)
  return !!u && (o.type === 'move' || o.type === 'relocate') && isConvoyMove(c.map, u, o)
}

/** Індекс кроку після зміни гри: якщо поточний виконано, наступний. Автопрогрес по одному кроку за раз */
export function nextIndex(index: number, c: TutorialCtx): number {
  const step = STEPS[index]
  return step?.done?.(c) && index < STEPS.length - 1 ? index + 1 : index
}

/** Ключ тексту кроку: `tutorial.<id>` або `tutorial.<id>.<variant>` */
export const stepKey = (step: TutorialStep, c: TutorialCtx): string => {
  const v = step.variant?.(c)
  return v ? `tutorial.${step.id}.${v}` : `tutorial.${step.id}`
}
