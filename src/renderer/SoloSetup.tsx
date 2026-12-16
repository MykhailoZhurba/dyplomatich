import { useState } from 'react'
import type { BotLevel } from '../bot'
import { powerName, t, useLang } from './i18n'
import { MapSelect } from './MapSelect'
import { useMapPack } from './mapRegistry'

interface Props {
  mapId: string
  onMap: (id: string) => void
  onStart: (power: string, level: BotLevel) => void
}

/** Налаштування одиночної гри: карта, своя держава, сила ботів */
export function SoloSetup({ mapId, onMap, onStart }: Props) {
  useLang()
  const found = useMapPack(mapId)
  const pack = found && found !== 'loading' ? found : null
  const [level, setLevel] = useState<BotLevel>('easy')
  const [chosen, setPower] = useState('')
  // Держава з іншої карти не підходить: беремо першу
  const power = pack?.map.powers.includes(chosen) ? chosen : (pack?.map.powers[0] ?? '')
  return (
    <div className="menu">
      <section className="card form-card">
        <h2>{t('solo.title')}</h2>
        <label>{t('lobby.map')}<MapSelect value={mapId} onChange={onMap} /></label>
        {!pack && <p className="hint">{found === 'loading' ? t('maps.loading') : t('maps.missing')}</p>}
        <h3>{t('solo.pickPower')}</h3>
        <div className="powers">
          {pack?.map.powers.map((p) => (
            <button key={p} className={p === power ? 'power mine' : 'power'} onClick={() => setPower(p)} style={{ borderColor: pack.view.powers[p]?.color }}>
              <span className="dot" style={{ background: pack.view.powers[p]?.color }} />
              {powerName(pack.view.powers[p], p)}
            </button>
          ))}
        </div>
        <label>{t('solo.level')}<select value={level} onChange={(e) => setLevel(e.target.value as BotLevel)}>
          <option value="easy">{t('solo.level.easy')}</option>
          <option value="medium">{t('solo.level.medium')}</option>
          <option value="hard">{t('solo.level.hard')}</option>
          <option value="veteran">{t('solo.level.veteran')}</option>
        </select></label>
        <div className="row">
          <button className="primary" disabled={!power} onClick={() => onStart(power, level)}>{t('solo.start')}</button>
        </div>
      </section>
    </div>
  )
}
