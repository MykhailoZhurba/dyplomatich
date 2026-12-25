import { useState } from 'react'
import type { BotLevel } from '../bot'
import type { GameSetup } from '../core'
import { GameSetupPanel } from './GameSetup'
import { DEFAULT_DRAFT, draftToSetup, type SetupDraft } from './setupDraft'
import { powerName, t, tr, useLang } from './i18n'
import { MapSelect } from './MapSelect'
import { useMapPack } from './mapRegistry'
import { PowerIcon } from './PowerIcon'

interface Props {
  mapId: string
  onMap: (id: string) => void
  onStart: (power: string, level: BotLevel, setup: GameSetup) => void
}

/** Налаштування одиночної гри: карта, своя держава, сила ботів, налаштування партії */
export function SoloSetup({ mapId, onMap, onStart }: Props) {
  useLang()
  const found = useMapPack(mapId)
  const pack = found && found !== 'loading' ? found : null
  const [level, setLevel] = useState<BotLevel>('easy')
  const [chosen, setPower] = useState('')
  // Держава з іншої карти не підходить: беремо першу
  const power = pack?.map.powers.includes(chosen) ? chosen : (pack?.map.powers[0] ?? '')
  // Налаштування прив'язані до карти: на іншій карті держави й сценарії інші, тож починаємо з типових
  const [stored, setStored] = useState<{ mapId: string; draft: SetupDraft }>({ mapId, draft: DEFAULT_DRAFT })
  const draft = stored.mapId === mapId ? stored.draft : DEFAULT_DRAFT
  const checked = pack ? draftToSetup(pack.map, draft) : null
  const conflict = draft.removed.includes(power)
  const error = checked && !checked.ok ? checked.error : conflict ? t('setup.conflict') : ''
  return (
    <div className="menu">
      <section className="card form-card">
        <h2>{t('solo.title')}</h2>
        <label>{t('lobby.map')}<MapSelect value={mapId} onChange={onMap} /></label>
        {!pack && <p className="hint">{found === 'loading' ? t('maps.loading') : t('maps.missing')}</p>}
        <h3>{t('solo.pickPower')}</h3>
        <div className="powers">
          {pack?.map.powers.map((p) => (
            <button key={p} className={p === power ? 'power mine' : 'power'} aria-pressed={p === power} onClick={() => setPower(p)}>
              <PowerIcon look={pack.view.powers[p]} id={p} size={20} powers={pack.view.powers} />
              {powerName(pack.view.powers[p], p)}
            </button>
          ))}
        </div>
        {pack && <GameSetupPanel map={pack.map} view={pack.view} draft={draft} onChange={(d) => setStored({ mapId, draft: d })} keep={[power]} />}
        {error && <p className="error" role="alert">{tr(error)}</p>}
        <label>{t('solo.level')}<select value={level} onChange={(e) => setLevel(e.target.value as BotLevel)}>
          <option value="easy">{t('solo.level.easy')}</option>
          <option value="medium">{t('solo.level.medium')}</option>
          <option value="hard">{t('solo.level.hard')}</option>
          <option value="veteran">{t('solo.level.veteran')}</option>
        </select></label>
        <div className="row">
          <button className="primary" disabled={!power || !checked?.ok || conflict} onClick={() => checked?.ok && onStart(power, level, checked.setup)}>{t('solo.start')}</button>
        </div>
      </section>
    </div>
  )
}
