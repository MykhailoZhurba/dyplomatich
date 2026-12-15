import type { GameMap, GameState, PowerId } from '../core'
import { buildChoices, buildSlots, formStatus } from '../core'
import { coastName, provinceName, t, unitName, useLang } from './i18n'
import { buildDraftKey, FLEET_PREFIX, type BuildDraft } from './orderDraft'

interface Props {
  map: GameMap
  state: GameState
  power: PowerId
  disbands: string[]
  builds: BuildDraft
  onDisbands: (ids: string[]) => void
  onBuilds: (builds: BuildDraft) => void
  /** Текст, коли ні прибирати, ні будувати нічого */
  emptyText: string
}

/** Тіло ФОРМУ однієї держави: вибір юнітів на розпуск і будівництво на вільних рідних ТЦК (лише допустимі типи й береги) */
export function FormPanel({ map, state, power, disbands, builds, onDisbands, onBuilds, emptyText }: Props) {
  useLang()
  const st = formStatus(state, power)
  const slots = st.room > 0 ? buildSlots(map, state, power) : []
  return (
    <>
      {st.excess > 0 && (
        <div>{t('game.remove', { n: st.excess })}{' '}
          {state.units.filter((u) => u.owner === power).map((u) => (
            <label key={u.id}><input type="checkbox" checked={disbands.includes(u.id)}
              onChange={(e) => onDisbands(e.target.checked ? [...disbands, u.id] : disbands.filter((d) => d !== u.id))} />{unitName(u)}</label>
          ))}
        </div>
      )}
      {slots.map((slot) => {
        const key = buildDraftKey(power, slot)
        const choices = buildChoices(map, slot)
        const province = map.provinces[slot]
        return (
          <label key={slot}>
            {t('game.buildIn', { name: province ? provinceName(province) : slot })}{' '}
            <select value={builds[key] ?? ''} onChange={(e) => onBuilds({ ...builds, [key]: e.target.value })}>
              <option value="">{t('game.buildNothing')}</option>
              {choices.army && <option value="army">{t('game.buildArmy')}</option>}
              {choices.fleet.map((n) => (
                <option key={n} value={`${FLEET_PREFIX}${n}`}>
                  {choices.fleet.length > 1 ? t('game.buildFleetAt', { coast: coastName(map, n) }) : t('game.buildFleet')}
                </option>
              ))}
            </select>
          </label>
        )
      })}
      {st.excess <= 0 && slots.length === 0 && <span className="empty">{emptyText}</span>}
    </>
  )
}
