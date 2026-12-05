import { useState } from 'react'
import { mapTitle, powerName, t, useLang } from './i18n'
import { MAPS } from './mapData'

interface Props {
  mapId: string
  onMap: (id: string) => void
  onStart: (power: string) => void
}

/** Налаштування одиночної гри: карта, своя держава, сила ботів */
export function SoloSetup({ mapId, onMap, onStart }: Props) {
  useLang()
  const pack = MAPS[mapId]!
  const [power, setPower] = useState<string>(pack.map.powers[0] ?? '')
  const pick = (id: string) => {
    onMap(id)
    setPower(MAPS[id]!.map.powers[0] ?? '')
  }
  return (
    <div className="menu">
      <section className="card form-card">
        <h2>{t('solo.title')}</h2>
        <label>{t('lobby.map')}<select value={mapId} onChange={(e) => pick(e.target.value)}>
          {Object.keys(MAPS).map((id) => <option key={id} value={id}>{mapTitle(id)}</option>)}
        </select></label>
        <h3>{t('solo.pickPower')}</h3>
        <div className="powers">
          {pack.map.powers.map((p) => (
            <button key={p} className={p === power ? 'power mine' : 'power'} onClick={() => setPower(p)} style={{ borderColor: pack.view.powers[p]?.color }}>
              <span className="dot" style={{ background: pack.view.powers[p]?.color }} />
              {powerName(pack.view.powers[p], p)}
            </button>
          ))}
        </div>
        <label>{t('solo.level')}<select value="easy" onChange={() => undefined}>
          <option value="easy">{t('solo.level.easy')}</option>
        </select></label>
        <div className="row">
          <button className="primary" disabled={!power} onClick={() => onStart(power)}>{t('solo.start')}</button>
        </div>
      </section>
    </div>
  )
}
