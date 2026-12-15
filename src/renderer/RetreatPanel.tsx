import type { GameMap, GameState } from '../core'
import { areFriends, retreatOptions } from '../core'
import { nodeName, t, unitName, useLang } from './i18n'

interface Props {
  map: GameMap
  state: GameState
  retreats: GameState['retreats']
  /** Вибір: id юніта → вузол відступу (порожньо: розпуск) */
  choices: Record<string, string>
  onChange: (choices: Record<string, string>) => void
  /** Назва власника біля юніта (локальна гра, де видно кілька держав) */
  ownerName?: (power: string) => string
}

/** Вибір відступу вибитих юнітів; цілі підписані з назвою берега, якщо це берег */
export function RetreatPanel({ map, state, retreats, choices, onChange, ownerName }: Props) {
  useLang()
  return (
    <>
      {retreats.map((r) => (
        <label key={r.unit.id}>
          {unitName(r.unit)}{ownerName ? ` (${ownerName(r.unit.owner)})` : ''} {t('game.retreats')}{' '}
          <select value={choices[r.unit.id] ?? ''} onChange={(e) => onChange({ ...choices, [r.unit.id]: e.target.value })}>
            <option value="">{t('game.disband')}</option>
            {retreatOptions(map, state.units, r, (a, b) => areFriends(state, a, b)).map((n) => <option key={n} value={n}>{nodeName(map, n)}</option>)}
          </select>
        </label>
      ))}
    </>
  )
}
