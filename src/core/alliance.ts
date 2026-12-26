import type { GameState, PowerId } from './types'

const pair = (x: PowerId, y: PowerId): [PowerId, PowerId] => (x < y ? [x, y] : [y, x])

const find = (state: GameState, x: PowerId, y: PowerId) => {
  const [a, b] = pair(x, y)
  return state.alliances.find((s) => s.a === a && s.b === b)
}

export const areAllied = (state: GameState, x: PowerId, y: PowerId): boolean => x !== y && find(state, x, y) !== undefined

/** Свій юніт чи союзник: йому можна дати сапмув, а до його провінції зайти без атаки */
export const areFriends = (state: GameState, x: PowerId, y: PowerId): boolean => x === y || areAllied(state, x, y)

const alive = (state: GameState, p: PowerId) => !state.eliminated.includes(p)

/** Одна держава пропонує союз, інша має прийняти */
export function proposeAlliance(state: GameState, from: PowerId, to: PowerId): GameState {
  if (from === to) throw new Error('Не можна укласти союз із собою')
  if (!alive(state, from) || !alive(state, to)) throw new Error('Держава вибула')
  if (areAllied(state, from, to)) throw new Error('Союз уже є')
  if (state.proposals.some((p) => p.from === from && p.to === to)) return state
  return { ...state, proposals: [...state.proposals, { from, to }] }
}

/** Адресат приймає пропозицію: союз стає чинним і таємним */
export function acceptAlliance(state: GameState, to: PowerId, from: PowerId): GameState {
  if (!state.proposals.some((p) => p.from === from && p.to === to)) throw new Error('Такої пропозиції немає')
  const [a, b] = pair(from, to)
  return {
    ...state,
    proposals: state.proposals.filter((p) => !(pair(p.from, p.to)[0] === a && pair(p.from, p.to)[1] === b)),
    alliances: [...state.alliances, { a, b, announced: false }]
  }
}

export function declineAlliance(state: GameState, to: PowerId, from: PowerId): GameState {
  return { ...state, proposals: state.proposals.filter((p) => !(p.from === from && p.to === to)) }
}

/** Розірвати союз може будь-яка сторона в будь-який момент */
export function breakAlliance(state: GameState, x: PowerId, y: PowerId): GameState {
  const [a, b] = pair(x, y)
  return { ...state, alliances: state.alliances.filter((s) => !(s.a === a && s.b === b)) }
}

/** Оголосити союз усім може будь-яка зі сторін */
export function announceAlliance(state: GameState, x: PowerId, y: PowerId): GameState {
  const [a, b] = pair(x, y)
  return { ...state, alliances: state.alliances.map((s) => (s.a === a && s.b === b ? { ...s, announced: true } : s)) }
}

/** Які союзи бачить гравець: свої та оголошені */
export function visibleAlliances(state: GameState, viewer: PowerId | 'admin') {
  return state.alliances.filter((s) => viewer === 'admin' || s.announced || s.a === viewer || s.b === viewer)
}
