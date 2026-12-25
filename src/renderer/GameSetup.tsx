import { scenariosFor, START_WEEK_MAX, START_WEEK_MIN, TURN_LIMIT_MAX, TURN_LIMIT_MIN, type GameMap, type PowerId, type VictoryMode } from '../core'
import { applyScenario, draftScenario, type SetupDraft } from './setupDraft'
import { powerName, t, useLang, type Key } from './i18n'
import { weekRange } from './i18n/calendar'
import type { MapView } from './mapData'
import { PowerIcon } from './PowerIcon'

interface Props {
  map: GameMap
  view: MapView
  draft: SetupDraft
  onChange: (draft: SetupDraft) => void
  /** Мережева гра: держави, яких ніхто не зайняв. Для кожної можна вибрати «нейтральна» чи «прибрати з карти» */
  unclaimed?: readonly PowerId[]
  /** Держави, які сценарій не може прибрати (своя держава в одиночній грі) */
  keep?: readonly PowerId[]
}

const toInt = (v: string): number | null => (v.trim() === '' ? null : Math.round(Number(v)))

/**
 * Налаштування партії: режим перемоги, сценарій, ліміт ходів, тиждень старту і (для хоста) доля незайнятих держав.
 * Керована панель: чернетка живе у батька, перевірка й старт теж там (`draftToSetup`).
 */
export function GameSetupPanel({ map, view, draft, onChange, unclaimed, keep = [] }: Props) {
  useLang()
  const scenarios = scenariosFor(map)
  const current = draftScenario(map, draft)
  const set = (patch: Partial<SetupDraft>) => onChange({ ...draft, ...patch })
  const toggleRemoved = (p: PowerId, removed: boolean) => set({ removed: removed ? [...new Set([...draft.removed, p])] : draft.removed.filter((x) => x !== p) })
  return (
    <fieldset className="game-setup">
      <legend>{t('setup.title')}</legend>
      <label>{t('setup.victory')}
        <select value={draft.victoryMode} onChange={(e) => set({ victoryMode: e.target.value as VictoryMode })}>
          <option value="majority">{t('setup.victory.majority')}</option>
          <option value="last">{t('setup.victory.last')}</option>
        </select>
      </label>
      <label>{t('setup.scenario')}
        <select
          value={current?.id ?? 'custom'}
          onChange={(e) => {
            const s = scenarios.find((x) => x.id === e.target.value)
            if (s) onChange(applyScenario(draft, s))
          }}
        >
          {scenarios.map((s) => <option key={s.id} value={s.id} disabled={(s.options.removed ?? []).some((p) => keep.includes(p))}>{t(`setup.scenario.${s.id}` as Key)}</option>)}
          {!current && <option value="custom" disabled>{t('setup.scenario.custom')}</option>}
        </select>
      </label>
      <label>{t('setup.turnLimit')}
        <input type="number" min={TURN_LIMIT_MIN} max={TURN_LIMIT_MAX} step={2} value={draft.turnLimit ?? ''} placeholder={t('setup.turnLimit.none')}
          onChange={(e) => set({ turnLimit: toInt(e.target.value) })} />
      </label>
      <p className="hint">{t('setup.turnLimit.note')}</p>
      <label>{t('setup.startWeek')}
        <input type="number" min={START_WEEK_MIN} max={START_WEEK_MAX} step={1} value={draft.startWeek}
          onChange={(e) => set({ startWeek: toInt(e.target.value) ?? 1 })} />
      </label>
      <p className="hint">{t('setup.startWeek.note', { range: weekRange(1, Math.min(START_WEEK_MAX, Math.max(START_WEEK_MIN, draft.startWeek))) })}</p>
      <label className="setup-check">
        <input type="checkbox" checked={!!draft.fog} onChange={(e) => set({ fog: e.target.checked })} />
        <span>{t('setup.fog')}</span>
      </label>
      <p className="hint">{t('setup.fog.note')}</p>
      {unclaimed && (
        <>
          <h4>{t('setup.unclaimed')}</h4>
          <p className="hint">{t('setup.unclaimed.note')}</p>
          {unclaimed.length === 0
            ? <p className="hint">{t('setup.unclaimed.none')}</p>
            : unclaimed.map((p) => (
              <label className="setup-power" key={p}>
                <span><PowerIcon look={view.powers[p]} id={p} size={16} powers={view.powers} /> {powerName(view.powers[p], p)}</span>
                <select value={draft.removed.includes(p) ? 'removed' : 'neutral'} onChange={(e) => toggleRemoved(p, e.target.value === 'removed')}>
                  <option value="neutral">{t('setup.neutral')}</option>
                  <option value="removed">{t('setup.removed')}</option>
                </select>
              </label>
            ))}
        </>
      )}
    </fieldset>
  )
}
