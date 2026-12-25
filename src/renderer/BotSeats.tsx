import { useState } from 'react'
import type { BotLevel } from '../bot'
import type { GameMap } from '../core'
import type { PlayerView } from '../shared/protocol'
import { powerName, t, useLang } from './i18n'
import type { MapView } from './mapData'
import { PowerIcon } from './PowerIcon'

interface Props {
  view: PlayerView
  map: GameMap
  mapView: MapView
}

/** Хост у грі: віддати державу боту, якщо гравець пішов, або забрати її в бота */
export function BotSeats({ view, map, mapView }: Props) {
  useLang()
  const net = window.net
  const [level, setLevel] = useState<BotLevel>('easy')
  const botOf = new Map(view.bots.map((b) => [b.power, b]))
  const away = (power: string) => {
    const holder = view.players.find((p) => p.power === power)
    return !holder || !holder.connected
  }
  const rows = map.powers.filter((p) => !view.state.eliminated.includes(p) && (botOf.has(p) || away(p)))
  return (
    <section className="card">
      <h3>{t('bots.title')}</h3>
      <p className="hint">{t('bots.hint')}</p>
      <label>{t('solo.level')}<select value={level} onChange={(e) => setLevel(e.target.value as BotLevel)}>
        <option value="easy">{t('solo.level.easy')}</option>
        <option value="medium">{t('solo.level.medium')}</option>
        <option value="hard">{t('solo.level.hard')}</option>
        <option value="veteran">{t('solo.level.veteran')}</option>
      </select></label>
      {rows.length === 0 && <p className="empty">{t('bots.none')}</p>}
      {rows.map((p) => (
        <div className="row" key={p}>
          <PowerIcon look={mapView.powers[p]} id={p} size={16} powers={mapView.powers} />
          <span>{powerName(mapView.powers[p], p)}</span>
          {botOf.has(p)
            ? <><span className="tag">{t('bots.tag')}</span><button className="small danger" onClick={() => net?.removeBot(p)}>{t('bots.remove')}</button></>
            : <button className="small" onClick={() => net?.addBot(p, level)}>{t('bots.handover')}</button>}
        </div>
      ))}
    </section>
  )
}
