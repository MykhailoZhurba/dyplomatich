import type { GameMap, GameOptions, GameState, Order, VictoryMode } from './types'
import { compactOptions } from './options'
import { homeScs } from './map'
import { resolveMoves, type MoveResult } from './resolve/move'
import { areFriends, breakAlliance } from './alliance'
import { resolveRetreats, type RetreatChoice, type Rng } from './resolve/retreat'
import { paint } from './resolve/paint'
import { nextDefaultName } from './unitNames'
import { form, type FormInput } from './resolve/form'
import { dropEliminatedTreaties, expireTreaties } from './treaty'

/**
 * Нова гра. `options.removed`: ці держави вибувають на старті (без юнітів, їхні провінції нейтральні),
 * тож їхніх наказів ніхто не чекає. Параметри мають пройти `parseGameOptions`.
 */
export function createGame(map: GameMap, victoryMode: VictoryMode = 'majority', options?: GameOptions): GameState {
  const kept = options ? compactOptions({ ...options, removed: options.removed?.filter((p) => map.powers.includes(p)) }) : undefined
  const removed = kept?.removed ?? []
  const owners: GameState['owners'] = {}
  for (const p of Object.values(map.provinces)) {
    const owner = p.type === 'water' ? null : (p.initialOwner ?? null)
    owners[p.id] = owner && removed.includes(owner) ? null : owner
  }
  const units = map.startUnits
    .filter((s) => !removed.includes(s.owner))
    .reduce<GameState['units']>((acc, s, i) => [...acc, { id: `u${i + 1}`, ...s, name: nextDefaultName(acc, s.owner, s.type) }], [])
  return {
    turn: 1,
    phase: 'move',
    afterMove: 'paint',
    units,
    owners,
    scSnapshot: Object.fromEntries(map.powers.map((p) => [p, removed.includes(p) ? 0 : homeScs(map, p).length])),
    eliminated: [...removed],
    retreats: [],
    alliances: [],
    proposals: [],
    nextUnitId: units.length + 1,
    victoryMode,
    winners: [],
    ...(kept ? { options: kept } : {})
  }
}

function assertPhase(state: GameState, phase: GameState['phase']): void {
  if (state.winners.length) throw new Error('Гру завершено')
  if (state.phase !== phase) throw new Error(`Зараз фаза ${state.phase}, а не ${phase}`)
}

/** Після ПОФАРБУВАННЯ або ФОРМУ: новий хід, і наступною буде інша з двох фаз */
const nextTurn = (s: GameState): GameState =>
  expireTreaties({
    ...s,
    turn: s.turn + 1,
    phase: 'move',
    afterMove: s.afterMove === 'paint' ? 'form' : 'paint'
  })

/**
 * Після якого ходу найближче ПОФАРБУВАННЯ (фази чергуються: після ходу 1 фарбування, після 2 форм).
 * Для самої фази ПОФАРБУВАННЯ це поточний хід.
 */
export const nextPaintTurn = (state: Pick<GameState, 'turn' | 'afterMove'>): number => (state.afterMove === 'paint' ? state.turn : state.turn + 1)

/**
 * `betrayals`: пари держав, що розривають союз саме в цей хід. Усі зради діють одночасно з наказами,
 * ще до розрахунку: мув до колишнього союзника стає атакою, переміщення за ним не відбувається, і союзник не встигає зреагувати.
 */
export function applyMovePhase(
  map: GameMap,
  base: GameState,
  orders: Order[],
  betrayals: [string, string][] = []
): { state: GameState; result: MoveResult } {
  assertPhase(base, 'move')
  const state = betrayals.reduce((s, [a, b]) => breakAlliance(s, a, b), base)
  const result = resolveMoves(map, state.units, orders, (a, b) => areFriends(state, a, b))
  const retreats = result.dislodged.map((d) => ({ unit: d.unit, attackFrom: d.attackFrom }))
  return {
    result,
    state: { ...state, units: result.units, retreats, phase: retreats.length ? 'retreat' : state.afterMove }
  }
}

export function applyRetreatPhase(map: GameMap, state: GameState, choices: RetreatChoice[], rng?: Rng): GameState {
  assertPhase(state, 'retreat')
  const units = resolveRetreats(map, state.units, state.retreats, choices, rng, (a, b) => areFriends(state, a, b))
  return { ...state, units, retreats: [], phase: state.afterMove }
}

export function applyPaintPhase(map: GameMap, state: GameState): GameState {
  assertPhase(state, 'paint')
  return nextTurn({ ...state, owners: paint(map, state) })
}

export function applyFormPhase(map: GameMap, state: GameState, input: FormInput, rng?: Rng): GameState {
  assertPhase(state, 'form')
  return nextTurn(dropEliminatedTreaties(form(map, state, input, rng)))
}
