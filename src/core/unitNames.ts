import type { GameState, PowerId, Unit, UnitType } from './types'

export const MAX_UNIT_NAME = 30

/** Порядкові числівники: жіночий рід (армія) і чоловічий (флот), номери 1..30 */
const FEMININE = [
  'Перша', 'Друга', 'Третя', 'Четверта', "П'ята", 'Шоста', 'Сьома', 'Восьма', "Дев'ята", 'Десята',
  'Одинадцята', 'Дванадцята', 'Тринадцята', 'Чотирнадцята', "П'ятнадцята", 'Шістнадцята', 'Сімнадцята', 'Вісімнадцята', "Дев'ятнадцята", 'Двадцята',
  'Двадцять перша', 'Двадцять друга', 'Двадцять третя', 'Двадцять четверта', "Двадцять п'ята", 'Двадцять шоста', 'Двадцять сьома', 'Двадцять восьма', "Двадцять дев'ята", 'Тридцята'
]
const MASCULINE = [
  'Перший', 'Другий', 'Третій', 'Четвертий', "П'ятий", 'Шостий', 'Сьомий', 'Восьмий', "Дев'ятий", 'Десятий',
  'Одинадцятий', 'Дванадцятий', 'Тринадцятий', 'Чотирнадцятий', "П'ятнадцятий", 'Шістнадцятий', 'Сімнадцятий', 'Вісімнадцятий', "Дев'ятнадцятий", 'Двадцятий',
  'Двадцять перший', 'Двадцять другий', 'Двадцять третій', 'Двадцять четвертий', "Двадцять п'ятий", 'Двадцять шостий', 'Двадцять сьомий', 'Двадцять восьмий', "Двадцять дев'ятий", 'Тридцятий'
]

/** Типове ім'я юніта: «Перша армія», «Другий флот», а після 30: «31-ша армія», «31-й флот» */
export function defaultUnitName(type: UnitType, n: number): string {
  const word = type === 'army' ? 'армія' : 'флот'
  const table = type === 'army' ? FEMININE : MASCULINE
  const ord = table[n - 1]
  if (ord) return `${ord} ${word}`
  return `${n}-${type === 'army' ? 'ша' : 'й'} ${word}`
}

const DEFAULT_NAME_LIMIT = 200

/** Розпізнає типове ім'я («Друга армія», «31-ша армія»): тип і номер, або null для власного імені */
export function parseDefaultUnitName(name: string): { type: UnitType; n: number } | null {
  for (const type of ['army', 'fleet'] as const)
    for (let n = 1; n <= DEFAULT_NAME_LIMIT; n++) if (defaultUnitName(type, n) === name) return { type, n }
  return null
}

/** Найменший додатний номер, який не займає жоден юніт цієї держави й типу з типовим ім'ям */
export function nextDefaultName(units: readonly Unit[], owner: PowerId, type: UnitType): string {
  const used = new Set<string>(units.filter((u) => u.owner === owner && u.type === type && u.name).map((u) => u.name))
  let n = 1
  while (used.has(defaultUnitName(type, n))) n++
  return defaultUnitName(type, n)
}

/** Ім'я для показу; старі стани без імені не ламають інтерфейс */
export const unitLabel = (u: Pick<Unit, 'name' | 'type' | 'id'>): string => u.name || `${u.type === 'army' ? 'Армія' : 'Флот'} ${u.id}`

/** Перейменування власного юніта. Порожнє ім'я повертає типове. Чужий юніт або завелике ім'я: помилка. */
export function renameUnit(state: GameState, power: PowerId, unitId: string, name: string): GameState {
  const unit = state.units.find((u) => u.id === unitId)
  if (!unit || unit.owner !== power) throw new Error('Це не ваш юніт')
  const trimmed = name.trim()
  if (trimmed.length > MAX_UNIT_NAME) throw new Error(`Ім'я довше за ${MAX_UNIT_NAME} символів`)
  const others = state.units.filter((u) => u.id !== unitId)
  const next = trimmed || nextDefaultName(others, power, unit.type)
  return { ...state, units: state.units.map((u) => (u.id === unitId ? { ...u, name: next } : u)) }
}
